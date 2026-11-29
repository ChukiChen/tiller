import { access, readdir } from 'node:fs/promises';
import path from 'node:path';
import { branchDescriptionForTask, currentBranch, normalizeBranchSlug, suggestedBranchNameFor } from './branch-conventions.js';
import { commitSubjectIssue, commitTypeForTaskType, taskCommits, type CommitType, type TaskCommit } from './commit-conventions.js';
import { readProjectMetadata } from './core.js';
import { fail } from './errors.js';
import { closeFlow, readTask } from './flow.js';
import { evaluateFlow, taskStageForTask } from './flow-check.js';
import type { FlowTask } from './flow.js';
import { runGit } from './git.js';
import { isInitBaselineId, markInitBaselineMerged } from './init-baseline.js';
import {
  createMergeRequest, createPullRequest, findOpenIntegration, mergeMergeRequest, mergePullRequest, platformToken, pushBranch,
  resolvePlatformRepository, tokenGuidance,
} from './platform-api.js';
import type { MergeRequestResult, OpenIntegration, PlatformRepository, PullRequestResult, PushResult } from './platform-api.js';
import { resolveTaskCheckout } from './project-root.js';
import { taskBranchName } from './task-worktrees.js';

const TASK_HEADINGS = ['关联任务', '变更内容', '验收条件', '验证结果', '影响与风险'] as const;
const IMPACT_PLACEHOLDER = '待补充：任务设计未单列“影响与风险”，请人工补充。';

export interface PullRequestDraft {
  id: string;
  title: string;
  body: string;
  type: CommitType;
  module: string | null;
  branch: string;
  commits: TaskCommit[];
  warnings: string[];
}

interface PullRequestOptions { slug?: string; summary?: string; module?: string }

export interface PullRequestCreated extends PullRequestDraft {
  platform: 'github' | 'gitlab';
  url: string;
  number: number;
  base: string;
  pushed: PushResult;
  draftOnly: false;
  markdown: string;
  next: string;
}

export interface PullRequestPreview extends PullRequestDraft {
  platform: 'github' | 'gitlab' | 'both';
  draftOnly: true;
  markdown: string;
  next: string;
}

export interface MergeResult {
  id: string;
  platform: 'github' | 'gitlab';
  branch: string;
  merged: true;
  command: string;
  close: Awaited<ReturnType<typeof closeFlow>>;
  warnings?: string[];
  next: string;
}

async function mergeTarget(taskRoot: string, id: string): Promise<{ branch: string; init: boolean }> {
  const metadata = await readProjectMetadata(taskRoot);
  if (isInitBaselineId(id)) {
    const baseline = metadata.initBaseline;
    if (!baseline || baseline.id !== id) fail('INIT_BASELINE_NOT_FOUND', `工程元信息中没有初始化基线 ${id}。`);
    return { branch: baseline.branch, init: true };
  }
  const task = await readTask(taskRoot, id);
  const stage = await taskStageForTask(taskRoot, id, task);
  if (stage.stage !== '已验收') {
    fail('MERGE_NOT_ACCEPTED', `任务当前阶段为${stage.stage}；先完成验收并提交任务记录，再运行 tiller merge ${id}。`);
  }
  return { branch: taskBranchName(task.meta), init: false };
}

function sectionBody(content: string, title: string, level: 2 | 3): string {
  const marker = level === 2 ? '##' : '###';
  const match = new RegExp(`^${marker} ${title}\\s*$`, 'mu').exec(content);
  if (!match) return '';
  const rest = content.slice(match.index + match[0].length);
  const next = new RegExp(`^#{1,${level}}\\s+`, 'mu').exec(rest);
  return rest.slice(0, next?.index ?? rest.length).trim();
}

async function specModules(root: string): Promise<string[]> {
  try {
    const entries = await readdir(path.join(root, '.tiller/specs/modules'), { withFileTypes: true });
    return entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  } catch {
    return [];
  }
}

function specsOnlyScope(scope: string[]): boolean {
  let specs = false;
  for (const raw of scope) {
    const value = raw.replace(/\/+$/u, '');
    if (value === '.tiller/specs' || value.startsWith('.tiller/specs/')
      || value === '.tiller/cases' || value.startsWith('.tiller/cases/')) {
      specs = true;
      continue;
    }
    if (value === 'test' || value.startsWith('test/') || value === 'tests' || value.startsWith('tests/')
      || value === 'docs' || value.startsWith('docs/') || value === 'resources' || value.startsWith('resources/')
      || value === 'scripts' || value.startsWith('scripts/')) continue;
    return false;
  }
  return specs;
}

function referencedModules(task: FlowTask, available: string[]): string[] {
  const found: string[] = [];
  const add = (value: string): void => {
    if (available.includes(value) && !found.includes(value)) found.push(value);
  };
  const globalSpecRoots = new Set([
    '.tiller/specs', '.tiller/specs/requirements.md', '.tiller/specs/design.md', '.tiller/specs/decisions.md',
  ]);
  if (specsOnlyScope(task.meta.scope)) return ['specs'];
  let globalSpecs = false;
  for (const scope of task.meta.scope) {
    if (globalSpecRoots.has(scope.replace(/\/+$/u, ''))) globalSpecs = true;
    for (const match of scope.matchAll(/\.tiller\/(?:specs|cases)\/modules\/([a-z][a-z0-9_-]*)/gu)) add(match[1]!);
  }
  // A task scoped to the stable specs root is a global specs change; body references to
  // module documents do not turn the PR title into that module's implementation title.
  if (globalSpecs) return ['specs'];
  if (found.length) return found;
  if (task.meta.requirementFile) {
    const match = /^\.tiller\/specs\/modules\/([a-z][a-z0-9_-]*)\//u.exec(task.meta.requirementFile);
    if (match) add(match[1]!);
  }
  if (found.length) return found;
  for (const line of task.requirement.split(/\r?\n/u)) {
    if (!/涉及模块/u.test(line)) continue;
    for (const match of line.matchAll(/[a-z][a-z0-9_-]*/gu)) add(match[0]);
  }
  if (found.length) return found;
  const text = `${task.requirement}\n${task.design}`;
  for (const match of text.matchAll(/\.tiller\/(?:specs|cases)\/modules\/([a-z][a-z0-9_-]*)/gu)) add(match[1]!);
  return found;
}

function scopeCovers(scope: string[], relative: string): boolean {
  return scope.some(value => value === '.' || relative === value || relative.startsWith(`${value}/`));
}

function taskRecordPath(relative: string, task: FlowTask): boolean {
  const directory = `.tiller/task/${task.meta.id}`;
  if (relative === directory || relative.startsWith(`${directory}/`)) return true;
  if (!scopeCovers(task.meta.scope, relative)) return false;
  return ['.tiller/cases', '.tiller/specs'].some(shared => relative === shared || relative.startsWith(`${shared}/`));
}

async function pathExists(target: string): Promise<boolean> {
  try { await access(target); return true; }
  catch { return false; }
}

async function uncommittedTaskRecords(
  root: string,
  task: FlowTask,
  onlyTaskDir = false,
): Promise<{ paths: string[]; warning?: string }> {
  if (task.meta.base === 'no-git') return { paths: [] };
  const taskDir = `.tiller/task/${task.meta.id}`;
  if (onlyTaskDir && !(await pathExists(path.join(root, taskDir)))) {
    return { paths: [] };
  }
  const recordPaths = onlyTaskDir ? [taskDir] : [taskDir, '.tiller/cases', '.tiller/specs'];
  const status = await runGit(root, ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '-uall', '--', ...recordPaths]);
  if (!status.ok) {
    return { paths: [], warning: '无法读取任务记录的未提交改动，已跳过 pr 任务记录门禁。' };
  }
  const paths = new Set<string>();
  const worktreeOnlyModified: string[] = [];
  const tokens = status.stdout.split('\0');
  for (let index = 0; index < tokens.length; index += 1) {
    const record = tokens[index];
    if (!record || record.length < 4) continue;
    const x = record[0]!;
    const y = record[1]!;
    const relative = record.slice(3);
    if (x === 'R' || x === 'C') index += 1;
    if (!relative || !taskRecordPath(relative, task)) continue;
    if (x === ' ' && y === 'M') worktreeOnlyModified.push(relative);
    else paths.add(relative);
  }
  if (worktreeOnlyModified.length) {
    // Verify against HEAD to ignore CRLF-only stat dirtiness under core.autocrlf=true.
    const verified = await runGit(root, ['diff', '--name-only', '-z', 'HEAD', '--', ...worktreeOnlyModified]);
    if (!verified.ok) {
      return { paths: [], warning: '无法读取任务记录的未提交改动，已跳过 pr 任务记录门禁。' };
    }
    for (const relative of verified.stdout.split('\0').filter(Boolean)) {
      if (taskRecordPath(relative, task)) paths.add(relative);
    }
  }
  return { paths: [...paths].sort() };
}

function dirtyTaskRecordsMessage(locations: Array<{ label: string; paths: string[] }>): string {
  const detail = locations.map(item => `${item.label}：${item.paths.join('、')}`).join('；');
  return `任务记录尚未提交（${detail}）。请先在 worktree 当前任务检出提交这些记录；若 primary 主检出仍有残留副本，请手动提交或清理，tiller 不会自动删除用户文件。`;
}

function impactText(task: FlowTask): string {
  if (!task.design.trim()) return '无';
  const impact = sectionBody(task.design, '影响与风险', 3) || sectionBody(task.design, '影响与风险', 2);
  return impact || IMPACT_PLACEHOLDER;
}

function oneLine(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

function explicitSummary(value: string): string {
  const summary = value.trim();
  if (!summary || summary.length > 200 || /[\x00-\x1f]/u.test(summary)) {
    throw Object.assign(new Error('--summary 必须是非空单行文本，且不超过 200 字符。'), { code: 'INVALID_SUMMARY' });
  }
  return summary;
}

function commitSummary(commit: TaskCommit, available: string[]): string | null {
  const match = /^(?:feat|fix)(?:\(([a-z][a-z0-9_-]*)\))?: (.+)$/u.exec(commit.subject);
  if (!match || commitSubjectIssue(commit.subject, available)) return null;
  return match[2]!.trim();
}

function earliestCommitSummary(commits: TaskCommit[], available: string[]): string | null {
  for (const commit of commits) {
    const summary = commitSummary(commit, available);
    if (summary) return summary;
  }
  return null;
}

function bodyMarkdown(task: FlowTask, commits: TaskCommit[], covered: Map<string, boolean>): string {
  const sections = new Map<string, string[]>();
  sections.set('关联任务', [`任务 ${task.meta.id}，记录见 \`.tiller/task/${task.meta.id}/task.md\``]);
  sections.set('变更内容', commits.length ? commits.map(commit => `- ${commit.subject}`) : ['- （待补充：任务基线后尚无提交）']);
  sections.set('验收条件', task.criteria.map(criterion => `- [${covered.get(criterion.id) ? 'x' : ' '}] ${criterion.id}: ${criterion.text}`));
  sections.set('验证结果', task.criteria.map(criterion => {
    const current = covered.get(criterion.id) === true;
    const run = current
      ? [...task.verifications].reverse().find(item => item.criterion === criterion.id && !item.expectFail)
      : undefined;
    const heading = `- ${criterion.id}：${oneLine(criterion.text)}（${current ? '当前有效' : '当前未覆盖或已过期'}）`;
    if (!run) return heading;
    return [
      heading,
      `  - 测试：\`${run.test}\`；命令：\`${run.command}\`；结果：${run.result}${run.source === 'reported'
        ? `；未执行（外部报告）${run.reason ? `：${run.reason}` : ''}`
        : run.evidence === 'verified' ? '' : '；未核实'}；提交：\`${run.commit}\`${run.cases.length ? `；用例：${run.cases.join(', ')}` : ''}`,
    ].join('\n');
  }));
  sections.set('影响与风险', [impactText(task)]);
  return TASK_HEADINGS.flatMap(heading => [`## ${heading}`, '', ...sections.get(heading)!, '']).join('\n').trimEnd();
}

async function draftPullRequestForCheckout(
  primary: string,
  taskRoot: string,
  id: string,
  options: PullRequestOptions = {},
): Promise<PullRequestDraft & { markdown: string }> {
  const sourceRoot = taskRoot;
  const task = await readTask(taskRoot, id);
  const type = commitTypeForTaskType(task.meta.type);
  if (!type) throw Object.assign(new Error(`无法从任务类型 ${task.meta.type} 推导提交类型。`), { code: 'PR_TYPE_UNKNOWN' });
  // Acceptance may explicitly allow reported evidence; the PR must then show that
  // accepted evidence with its "not executed" caveat instead of dropping it.
  const checked = await evaluateFlow(taskRoot, id, task, { allowReported: true });
  if (!checked.acceptance.confirmed) {
    throw Object.assign(new Error(`任务尚未通过交付验收；先运行 tiller accept ${id}，提交任务记录后再运行 pr。`), {
      code: 'PR_NOT_ACCEPTED',
    });
  }
  const dirty: Array<{ label: string; paths: string[] }> = [];
  const records = await uncommittedTaskRecords(taskRoot, task);
  if (records.paths.length) {
    dirty.push({
      label: path.resolve(taskRoot) === path.resolve(primary) ? '当前任务检出（primary）' : '当前任务检出（worktree）',
      paths: records.paths,
    });
  }
  if (path.resolve(taskRoot) !== path.resolve(primary)) {
    // Only the task record seed is a primary residual; cases/specs dirty on primary
    // are unrelated to the start-seed problem and must not block pr.
    const primaryRecords = await uncommittedTaskRecords(primary, task, true);
    const residual = primaryRecords.paths.filter(relative =>
      relative === `.tiller/task/${id}/task.md` || relative.startsWith(`.tiller/task/${id}/`));
    if (residual.length) {
      dirty.push({ label: 'primary 主检出（残留副本）', paths: residual });
    }
  }
  if (dirty.length) {
    throw Object.assign(new Error(dirtyTaskRecordsMessage(dirty)), {
      code: 'PR_TASK_RECORDS_DIRTY',
    });
  }
  const available = await specModules(taskRoot);
  const explicitModule = options.module?.trim();
  if (options.module !== undefined && (!explicitModule || !/^[a-z][a-z0-9_-]*$/u.test(explicitModule))) {
    throw Object.assign(new Error('--module 必须是小写字母开头的模块名，只含小写字母、数字、下划线或连字符。'), { code: 'INVALID_MODULE' });
  }
  const resolvedModules = explicitModule ? [explicitModule] : referencedModules(task, available);
  const branchDescription = options.slug === undefined
    ? task.meta.slug ?? branchDescriptionForTask((await currentBranch(sourceRoot)) ?? '', task.meta.id)
    : normalizeBranchSlug(options.slug);
  if (options.slug !== undefined && !branchDescription) {
    throw Object.assign(new Error('--slug 必须是 1-64 位英文、数字或连字符组成的简短描述。'), { code: 'INVALID_SLUG' });
  }
  const module = resolvedModules[0] ?? null;
  const branch = suggestedBranchNameFor(type, task.meta.id, branchDescription);
  const commits = await taskCommits(sourceRoot, task.meta.base);
  const summary = options.summary !== undefined
    ? explicitSummary(options.summary)
    : task.meta.summary ?? earliestCommitSummary(commits.commits, available) ?? task.title;
  const warnings: string[] = records.warning ? [records.warning] : [];
  if (resolvedModules.length > 1) warnings.push(`任务涉及多个模块（${resolvedModules.join(', ')}），PR/MR 标题使用首个主模块 ${module}，请人工确认。`);
  const title = `${type}${module ? `(${module})` : ''}: ${summary} [${task.meta.id}]`;
  if (commits.warning) warnings.push(commits.warning);
  const covered = new Map(checked.criteria.map(item => [item.id, item.covered]));
  const body = bodyMarkdown(task, commits.commits, covered);
  return {
    id: task.meta.id, title, body, type, module, branch,
    commits: commits.commits, warnings, markdown: `${title}\n\n建议分支：\`${branch}\`\n\n${body}\n`,
  };
}

export async function draftPullRequest(
  rootInput: string,
  id: string,
  options: PullRequestOptions = {},
): Promise<PullRequestDraft & { markdown: string }> {
  const { primary, taskRoot } = await resolveTaskCheckout(rootInput, id);
  return draftPullRequestForCheckout(primary, taskRoot, id, options);
}

export async function pullRequestFlow(
  rootInput: string,
  id: string,
  options: PullRequestOptions & { draftOnly?: boolean } = {},
): Promise<PullRequestCreated | PullRequestPreview> {
  const { primary: root, taskRoot } = await resolveTaskCheckout(rootInput, id);
  const draft = await draftPullRequestForCheckout(root, taskRoot, id, options);
  if (options.draftOnly) {
    const metadata = await readProjectMetadata(taskRoot);
    return {
      ...draft,
      platform: metadata.platform ?? 'github',
      draftOnly: true,
      next: `草稿已生成；确认后运行 tiller pr ${id} 推送分支并创建真实 PR/MR。`,
    };
  }

  const metadata = await readProjectMetadata(taskRoot);
  let repository: PlatformRepository;
  try {
    repository = await resolvePlatformRepository(root, metadata.platform ?? 'github');
  } catch (error) {
    fail('PR_PLATFORM_UNKNOWN', (error as Error).message);
  }
  const platform = repository.platform;
  const token = platformToken(platform);
  if (!token) fail('PR_TOKEN_MISSING', tokenGuidance(platform, repository.apiBase));

  let pushed: PushResult;
  try {
    pushed = await pushBranch(root, repository, token, draft.branch);
  } catch (error) {
    fail('PR_PUSH_FAILED', `推送任务分支 ${draft.branch} 失败：${(error as Error).message}`);
  }

  const headResult = await runGit(root, ['rev-parse', '--verify', `refs/heads/${draft.branch}^{commit}`]);
  const head = headResult.ok ? headResult.stdout.trim() : '';
  if (!/^[a-f0-9]{40,64}$/u.test(head)) {
    fail('PR_HEAD_UNKNOWN', `无法读取任务分支 ${draft.branch} 的 head SHA，不能安全创建 PR/MR。`);
  }
  const lookup = async (): Promise<OpenIntegration | null> =>
    await findOpenIntegration(repository, token, draft.branch, head);
  let existing: OpenIntegration | null;
  try { existing = await lookup(); }
  catch (error) {
    const label = platform === 'github' ? 'PR' : 'MR';
    fail('PR_LOOKUP_FAILED', `创建前无法查询 ${label} 是否已存在：${(error as Error).message}`);
  }

  const asResult = (item: OpenIntegration): PullRequestResult | MergeRequestResult => ({
    url: item.url, number: item.number, base: item.base, command: item.command,
    ...(platform === 'gitlab' ? { iid: item.number } : {}),
  });
  let reused = existing !== null;
  let created: PullRequestResult | MergeRequestResult;
  if (existing) {
    created = asResult(existing);
  } else {
    try {
      created = platform === 'github'
        ? await createPullRequest(repository, token, { branch: draft.branch, title: draft.title, body: draft.body })
        : await createMergeRequest(repository, token, { branch: draft.branch, title: draft.title, body: draft.body });
    } catch (error) {
      let recovered: OpenIntegration | null = null;
      let recoveryError: Error | null = null;
      try { recovered = await lookup(); }
      catch (lookupError) { recoveryError = lookupError as Error; }
      if (recovered) {
        existing = recovered;
        reused = true;
        created = asResult(recovered);
      } else {
        const item = error as { status?: number; message?: string };
        const label = platform === 'github' ? 'PR' : 'MR';
        const recovery = recoveryError ? `；查重也失败：${recoveryError.message}` : '；未找到同 head 的开放记录';
        if (item.status === 422 || /already exists|已存在/iu.test(item.message ?? '')) {
          fail('PR_ALREADY_EXISTS', `${label} 已存在但无法按 head branch+SHA 复用：${item.message ?? '平台返回 422'}${recovery}。请打开分支 ${draft.branch} 的 PR/MR 核对；合入使用 tiller merge ${id}。`);
        }
        fail('PR_CREATE_FAILED', `${label} 创建失败：${item.message ?? String(error)}${recovery}`);
      }
    }
  }

  const label = platform === 'github' ? 'PR' : 'MR';
  const warnings = [...draft.warnings, ...pushed.warnings,
    ...(reused ? [`检测到同一 head branch+SHA 的开放 ${label} #${created.number}，已复用未重复创建。`] : [])];
  const markdown = `${draft.title}\n\n${label} #${created.number}：${created.url}\n分支：\`${draft.branch}\`\n\n${draft.body}\n`;
  return {
    ...draft,
    platform,
    url: created.url,
    number: created.number,
    base: created.base,
    pushed,
    warnings,
    draftOnly: false,
    markdown,
    next: reused
      ? `已复用 ${label} #${created.number}：${created.url}；审阅后用 tiller merge ${id} 合入。`
      : `已创建 ${label} #${created.number}：${created.url}；审阅后用 tiller merge ${id} 合入。`,
  };
}

export async function mergeFlow(rootInput: string, id: string, options: { keepBranch?: boolean } = {}): Promise<MergeResult> {
  const { primary: root, taskRoot } = await resolveTaskCheckout(rootInput, id);
  const metadata = await readProjectMetadata(taskRoot);
  let repository;
  try {
    repository = await resolvePlatformRepository(root, metadata.platform ?? 'github');
  } catch (error) {
    fail('MERGE_PLATFORM_UNKNOWN', (error as Error).message);
  }
  const platform = repository.platform;
  const token = platformToken(platform);
  if (!token) fail('MERGE_TOKEN_MISSING', tokenGuidance(platform, repository.apiBase));
  const target = await mergeTarget(taskRoot, id);
  let merged;
  try {
    merged = platform === 'github'
      ? await mergePullRequest(repository, token, target.branch)
      : await mergeMergeRequest(repository, token, target.branch);
  } catch (error) {
    const label = platform === 'github' ? 'GitHub' : 'GitLab';
    fail('MERGE_FAILED', `${label} REST API squash 合入失败：${(error as Error).message}`);
  }

  let metadataError: Error | null = null;
  if (target.init) {
    try { await markInitBaselineMerged(root, id); }
    catch (error) { metadataError = error as Error; }
  }

  let closed: Awaited<ReturnType<typeof closeFlow>>;
  try {
    closed = await closeFlow(rootInput, id, '合入后自动清理', false, {
      keepBranch: options.keepBranch === true, merged: true,
    });
  } catch (error) {
    const metadataNote = metadataError ? `；初始化状态也未更新：${metadataError.message}` : '';
    fail('MERGE_CLOSE_FAILED', `远端已合入，但本机清理失败：${(error as Error).message}${metadataNote}；请手动运行 tiller close ${id} --reason "已合入"。`);
  }
  if (metadataError) {
    fail('MERGE_METADATA_FAILED', `远端已合入且本机已清理，但初始化 merged 本地标记写入失败：${metadataError.message}；请检查 .tiller/local/init-baseline-merged.json。`);
  }
  return {
    id, platform, branch: target.branch, merged: true,
    command: merged.command, close: closed,
    ...(closed.warnings?.length ? { warnings: closed.warnings } : {}),
    next: `已通过 ${platform === 'github' ? 'GitHub' : 'GitLab'} REST API squash 合入并清理本机；如从网页合入，仍需手动运行 tiller close。`,
  };
}
