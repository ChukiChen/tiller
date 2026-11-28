import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, readdir, readlink } from 'node:fs/promises';
import path from 'node:path';
import { parseCaseMarkdown, testBlocks, type GlobalCase } from './cases.js';
import { fail } from './errors.js';
import { assertSafePath } from './files.js';
import { runGit, runGitBytes } from './git.js';
import { excludedPath, inScope, sha, taskRecordPath, validCommit } from './flow-doc.js';
import { HISTORICAL_TASK_DIRECTORY, TASK_DIRECTORY } from './flow-types.js';

export async function head(root: string): Promise<string | null> {
  const result = await runGit(root, ['rev-parse', 'HEAD']);
  return result.ok && /^[a-f0-9]{40,64}$/u.test(result.stdout.trim()) ? result.stdout.trim() : null;
}

export async function currentCommit(root: string, requested?: string): Promise<string> {
  if (requested !== undefined) {
    if (!validCommit(requested)) fail('INVALID_COMMIT', '提交必须为 7-64 位 Git OID，非 Git 工程使用 no-git。');
    if (requested !== 'no-git') {
      const checked = await runGit(root, ['cat-file', '-e', `${requested}^{commit}`]);
      if (!checked.ok) fail('INVALID_COMMIT', `提交不存在：${requested}`);
    }
    return requested;
  }
  return (await head(root)) ?? 'no-git';
}

/** Stage and commit only this task's record directory after a confirmation write. */
export async function commitTaskRecords(root: string, id: string, message: string): Promise<{ commit?: string; warning?: string }> {
  const relative = `${TASK_DIRECTORY}/${id}`;
  if (!(await head(root))) {
    return { warning: '当前检出不是 Git 仓库，确认已写入但未能自动提交任务记录。' };
  }
  const status = await runGit(root, ['status', '--porcelain', '--', relative]);
  if (!status.ok) {
    return { warning: `无法检查任务记录状态，确认已写入但未自动提交：${status.stderr.trim() || 'git status 失败'}` };
  }
  if (!status.stdout.trim()) return {};
  const added = await runGit(root, ['add', '--', relative]);
  if (!added.ok) {
    return { warning: `任务记录暂存失败，确认已写入但未自动提交：${added.stderr.trim() || 'git add 失败'}` };
  }
  const [name, email] = await Promise.all([
    runGit(root, ['config', 'user.name']),
    runGit(root, ['config', 'user.email']),
  ]);
  const author = name.ok && name.stdout.trim() ? name.stdout.trim() : 'tiller';
  const address = email.ok && email.stdout.trim() ? email.stdout.trim() : 'tiller@localhost';
  const committed = await runGit(root, ['-c', `user.name=${author}`, '-c', `user.email=${address}`, 'commit', '--quiet', '-m', message]);
  if (!committed.ok) {
    return { warning: `任务记录提交失败，确认已写入但未自动提交：${committed.stderr.trim() || 'git commit 失败'}` };
  }
  const after = await head(root);
  return after ? { commit: after } : { warning: '任务记录提交后无法读取 HEAD。' };
}

export async function testExists(root: string, value: string, commit?: string): Promise<boolean> {
  const relative = value.split('::')[0]!.split('#')[0]!;
  if (commit && commit !== 'no-git') {
    const checked = await runGit(root, ['cat-file', '-e', `${commit}:${relative}`]);
    return checked.ok;
  }
  try { const stat = await lstat(path.join(root, relative)); return stat.isFile(); }
  catch { return false; }
}

async function walkFiles(root: string, scope: string[], id: string): Promise<string[]> {
  const files = new Set<string>();
  async function visit(relative: string): Promise<void> {
    const absolute = path.join(root, relative);
    let entries;
    try { entries = await readdir(absolute, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (excludedPath(child, id)) continue;
      if (entry.isDirectory()) await visit(child);
      else if (entry.isFile() || entry.isSymbolicLink()) files.add(child);
    }
  }
  for (const target of scope) {
    if (target === '.') await visit('');
    else await visit(target);
  }
  return [...files].sort();
}

async function scopeFiles(root: string, scope: string[], id: string): Promise<string[]> {
  const repo = await runGit(root, ['rev-parse', '--is-inside-work-tree']);
  if (!repo.ok) return walkFiles(root, scope, id);
  const result = await runGit(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...scope]);
  if (!result.ok) return walkFiles(root, scope, id);
  return [...new Set(result.stdout.split('\0').filter(Boolean))].filter(relative => !excludedPath(relative, id) && inScope(relative, scope)).sort();
}

type GitObjectFormat = 'sha1' | 'sha256';
const gitObjectFormats = new Map<string, GitObjectFormat | null>();

async function gitObjectFormat(root: string): Promise<GitObjectFormat | null> {
  const absolute = path.resolve(root);
  if (gitObjectFormats.has(absolute)) return gitObjectFormats.get(absolute) ?? null;
  const result = await runGit(root, ['rev-parse', '--show-object-format']);
  const format = result.ok && (result.stdout.trim() === 'sha1' || result.stdout.trim() === 'sha256')
    ? result.stdout.trim() as GitObjectFormat : null;
  gitObjectFormats.set(absolute, format);
  return format;
}

function isGitBinary(content: Buffer): boolean {
  return content.subarray(0, 8000).includes(0);
}

function normalizeGitText(content: Buffer): Buffer {
  if (isGitBinary(content) || !content.includes(Buffer.from('\r\n'))) return content;
  const parts: Buffer[] = [];
  let start = 0;
  for (let index = 0; index < content.length - 1; index += 1) {
    if (content[index] !== 13 || content[index + 1] !== 10) continue;
    parts.push(content.subarray(start, index), Buffer.from('\n'));
    start = index + 2;
    index += 1;
  }
  parts.push(content.subarray(start));
  return Buffer.concat(parts);
}

async function contentDigest(root: string, content: Buffer, normalize = true): Promise<string> {
  const normalized = normalize ? normalizeGitText(content) : content;
  const format = await gitObjectFormat(root);
  if (!format) return createHash('sha256').update(normalized).digest('hex');
  return createHash(format).update(Buffer.from(`blob ${normalized.length}\0`)).update(normalized).digest('hex');
}

async function legacyFileDigest(root: string, relative: string): Promise<string> {
  return sha(await readFile(path.join(root, relative), 'utf8'));
}

export async function fileDigest(root: string, relative: string): Promise<string> {
  const absolute = path.join(root, relative);
  const stat = await lstat(absolute);
  if (stat.isSymbolicLink()) return contentDigest(root, Buffer.from(await readlink(absolute), 'utf8'), false);
  const hashed = await runGit(root, ['hash-object', `--path=${relative}`, '--', absolute]);
  if (hashed.ok && /^[a-f0-9]{40,64}$/u.test(hashed.stdout.trim())) return hashed.stdout.trim();
  return contentDigest(root, await readFile(absolute));
}

interface PreExistingDigests { digest: string; legacy: string }

async function worktreePreExistingDigests(root: string, relative: string): Promise<PreExistingDigests> {
  const [digest, legacy] = await Promise.all([fileDigest(root, relative), legacyFileDigest(root, relative)]);
  return { digest, legacy };
}

async function commitPreExistingDigests(root: string, commit: string, relative: string): Promise<PreExistingDigests | null> {
  const listed = await runGit(root, ['ls-tree', '-z', commit, '--', relative]);
  if (!listed.ok) return null;
  for (const record of listed.stdout.split('\0').filter(Boolean)) {
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [mode, type, object] = record.slice(0, tab).split(' ');
    if (!mode || type !== 'blob' || !object || record.slice(tab + 1) !== relative) continue;
    const content = await runGitBytes(root, ['cat-file', 'blob', object]);
    if (!content.ok) return null;
    return { digest: object, legacy: sha(content.stdout.toString('utf8')) };
  }
  return null;
}

export async function matchesPreExisting(root: string, expected: string, relative: string, commit?: string): Promise<boolean> {
  const current = commit
    ? await commitPreExistingDigests(root, commit, relative)
    : await worktreePreExistingDigests(root, relative).catch(() => null);
  return current !== null && (current.digest === expected || current.legacy === expected);
}

export async function treeDigest(root: string, scope: string[], id: string): Promise<string> {
  const entries: [string, string][] = [];
  for (const relative of await scopeFiles(root, scope, id)) {
    try { entries.push([relative, await fileDigest(root, relative)]); }
    catch { /* A file removed during measurement is a stale observation. */ }
  }
  return sha(JSON.stringify(entries));
}

export async function treeDigestAtCommit(root: string, scope: string[], id: string, commit: string): Promise<string | null> {
  const listed = await runGit(root, ['ls-tree', '-r', '-z', commit, '--', ...scope]);
  if (!listed.ok) return null;
  const entries: [string, string][] = [];
  for (const record of listed.stdout.split('\0').filter(Boolean)) {
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [, type, object] = record.slice(0, tab).split(' ');
    const relative = record.slice(tab + 1);
    if (type !== 'blob' || !object) continue;
    if (excludedPath(relative, id) || !inScope(relative, scope)) continue;
    entries.push([relative, object]);
  }
  entries.sort((left, right) => left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0);
  return sha(JSON.stringify(entries));
}

export async function mirrorPrimaryDirtyIntoWorktree(primaryRoot: string, worktreeRoot: string, id: string): Promise<void> {
  if (path.resolve(primaryRoot) === path.resolve(worktreeRoot)) return;
  const changed = await changedFiles(primaryRoot, 'HEAD');
  if (!changed?.length) return;
  for (const relative of changed) {
    if (excludedPath(relative, id) || relative.startsWith(`${TASK_DIRECTORY}/`) || relative.startsWith(`${HISTORICAL_TASK_DIRECTORY}/`)) continue;
    if (relative.startsWith('.tiller/local/')) continue;
    try {
      const source = await assertSafePath(primaryRoot, relative);
      const target = await assertSafePath(worktreeRoot, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(source, target);
    } catch {
      /* Skip deleted or unreadable dirty paths; worktree keeps HEAD version. */
    }
  }
}

export async function changedFiles(root: string, base: string, endpoint?: string): Promise<string[] | null> {
  if (base === 'no-git') return null;
  if (endpoint) {
    const tracked = await runGit(root, ['diff', '--name-only', '-z', base, endpoint, '--']);
    return tracked.ok ? [...new Set(tracked.stdout.split('\0').filter(Boolean))] : null;
  }
  const tracked = await runGit(root, ['diff', '--name-only', '-z', base, '--']);
  const untracked = await runGit(root, ['ls-files', '-z', '--others', '--exclude-standard']);
  if (!tracked.ok || !untracked.ok) return null;
  return [...new Set([...tracked.stdout.split('\0'), ...untracked.stdout.split('\0')].filter(Boolean))];
}

export async function scopedWorkingChanges(root: string, scope: string[], id: string): Promise<string[] | null> {
  return workingChangesSince(root, 'HEAD', scope, id);
}

export async function workingChangesSince(root: string, commit: string, scope: string[], id: string): Promise<string[] | null> {
  const repository = await runGit(root, ['rev-parse', '--is-inside-work-tree']);
  if (!repository.ok) return null;
  const tracked = await runGit(root, ['diff', '--name-only', '-z', commit, '--']);
  const untracked = await runGit(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...scope]);
  if (!tracked.ok || !untracked.ok) return null;
  return [...new Set([...tracked.stdout.split('\0'), ...untracked.stdout.split('\0')].filter(Boolean))]
    .filter(relative => !excludedPath(relative, id) && !taskRecordPath(relative) && inScope(relative, scope)).sort();
}

export interface TestFindings { issues: string[]; warnings: string[] }

export async function weakensTests(root: string, base: string, endpoint?: string): Promise<TestFindings> {
  if (base === 'no-git') return { issues: [], warnings: [] };
  const issues: string[] = [];
  const warnings: string[] = [];
  let deletedFiles = 0;
  let removedCases = 0;
  const status = await runGit(root, ['diff', '--name-status', '-z', base, ...(endpoint ? [endpoint] : []), '--']);
  if (status.ok) {
    const fields = status.stdout.split('\0').filter(Boolean);
    for (let index = 0; index < fields.length; index += 2) {
      const kind = fields[index];
      const relative = fields[index + 1];
      if (kind === 'D' && relative && /(?:^|\/)test\/|\.test\.|\.spec\./u.test(relative)) deletedFiles++;
    }
  }
  if (deletedFiles) warnings.push(`删除 ${deletedFiles} 个测试文件（请确认对应功能已删除；详情见 Git diff）。`);
  const changed = await runGit(root, ['diff', '--name-only', '-z', base, ...(endpoint ? [endpoint] : []), '--']);
  if (!changed.ok) return { issues, warnings };
  const count = (text: string, pattern: RegExp): number => [...text.matchAll(pattern)].length;
  const skipped = /\b(?:test|it|describe)\.(?:skip|todo|only)\s*\(/gu;
  for (const relative of changed.stdout.split('\0').filter(Boolean)) {
    if (!/(?:^|\/)test\/|\.test\.|\.spec\./u.test(relative)) continue;
    const before = await runGit(root, ['show', `${base}:${relative}`]);
    if (!before.ok) continue;
    let after: string;
    if (endpoint) {
      const current = await runGit(root, ['show', `${endpoint}:${relative}`]);
      if (!current.ok) continue;
      after = current.stdout;
    } else {
      try { after = await readFile(path.join(root, relative), 'utf8'); } catch { continue; }
    }
    const skippedBefore = count(before.stdout, skipped);
    const skippedAfter = count(after, skipped);
    const beforeBlocks = new Map(testBlocks(before.stdout).map(block => [block.name, block.assertions]));
    const afterBlocks = new Map(testBlocks(after).map(block => [block.name, block.assertions]));
    for (const [name, assertions] of afterBlocks) {
      const previous = beforeBlocks.get(name);
      if (previous !== undefined && assertions < previous) issues.push(`弱化测试断言：${relative}::${name}`);
    }
    const removed = [...beforeBlocks.keys()].filter(name => !afterBlocks.has(name));
    removedCases += removed.length;
    if (skippedAfter > skippedBefore) issues.push(`新增跳过或独占测试：${relative}`);
  }
  if (removedCases) warnings.push(`修改的测试文件移除了 ${removedCases} 个测试用例（请确认对应功能已删除；详情见 Git diff）。`);
  return { issues: [...new Set(issues)], warnings: [...new Set(warnings)] };
}

function caseSignature(item: Partial<GlobalCase>): string {
  return JSON.stringify({
    title: item.title, requirements: item.requirements, modules: item.modules,
    criteria: item.criteria ?? [], kind: item.kind, priority: item.priority,
    preconditions: item.preconditions, steps: item.steps, inputs: item.inputs, expected: item.expected,
  });
}

export async function caseChangedSinceBase(root: string, base: string, item: GlobalCase): Promise<boolean> {
  if (base === 'no-git') return false;
  const previous = await runGit(root, ['show', `${base}:${item.file}`]);
  if (!previous.ok) return true;
  if (item.file.endsWith('.md')) {
    const parsed = parseCaseMarkdown(previous.stdout, item.file, item.kind);
    const old = parsed.cases.find(entry => entry.id === item.id);
    if (!old) return true;
    return caseSignature(old) !== caseSignature(item);
  }
  let value: { cases?: unknown[]; scenarios?: unknown[] };
  try { value = JSON.parse(previous.stdout) as { cases?: unknown[]; scenarios?: unknown[] }; }
  catch { return true; }
  const entries = [...(Array.isArray(value.cases) ? value.cases : []), ...(Array.isArray(value.scenarios) ? value.scenarios : [])];
  const old = entries.find(entry => entry && typeof entry === 'object' && !Array.isArray(entry)
    && (entry as Record<string, unknown>).id === item.id) as Partial<GlobalCase> | undefined;
  if (!old) return true;
  return caseSignature(old) !== caseSignature(item);
}

export async function fileChangedSinceCommit(root: string, commit: string, relative: string): Promise<boolean> {
  if (commit === 'no-git') return false;
  const previous = await runGit(root, ['show', `${commit}:${relative}`]);
  if (!previous.ok) return true;
  try { return previous.stdout !== await readFile(path.join(root, relative), 'utf8'); }
  catch { return true; }
}
