import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeBranchSlug } from './branch-conventions.js';
import { readProjectMetadata } from './core.js';
import { fail } from './errors.js';
import { applyChanges, assertSafePath, inspectSafePaths, readTextIfExists, validateRelativePath } from './files.js';
import { resolveProjectRoot, resolveTaskCheckout } from './project-root.js';
import { validateTaskId } from './task-id.js';
import { taskLocalRoot, taskRecoveryRecordPath, taskWorktreePaths } from './task-worktrees.js';
import {
  CODE_TYPES, CONFIRMATION_GATES, CONFIRMATION_LABELS, CONFIRMATION_OBJECTS, DEFAULT_TYPE, FLOW_VERSION,
  HISTORICAL_TASK_DIRECTORY, MARKER_PREFIX, MARKER_SUFFIX, RESULTS, STABLE_REQUIREMENT_PREFIX, TASK_DIRECTORY,
  TASK_FILE, TYPES,
  type FlowClosure, type FlowConfirmation, type FlowCriterion, type FlowGate, type FlowMeta, type FlowResult,
  type FlowReview, type FlowReviewFinding, type FlowSize, type FlowTask, type FlowType, type FlowVerification,
  type RetryStop, type TaskStage,
} from './flow-types.js';

export function text(value: unknown, label: string, maximum = 10000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || /[\x00-\x1f]/u.test(value)) {
    fail('INVALID_FLOW_INPUT', `${label}必须是非空单行文本，且不超过 ${maximum} 字符。`);
  }
  return value.trim();
}

export function sha(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function normalizeLine(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

export function markdownLines(value: string): string[] {
  return value.split(/\r\n|\r|\n/u);
}

export function recordSafety(content: string): string[] {
  const issues: string[] = [];
  const lines = markdownLines(content);
  const patterns: [RegExp, string][] = [
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/u, '包含私钥'],
    [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/u, '包含疑似访问令牌'],
    [/(?:^|[\s"'`=:(])(?:\/(?:home|Users|workspace|tmp|var|private|mnt|opt|srv)\/|[A-Za-z]:\\)/u, '包含本机绝对路径'],
    [/\b(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*["'`]?[^\s"'`]{8,}/iu, '包含疑似密钥赋值'],
  ];
  for (const [index, line] of lines.entries()) {
    for (const [pattern, message] of patterns) {
      if (pattern.test(line)) issues.push(`第 ${index + 1} 行${message}`);
    }
  }
  return [...new Set(issues)];
}

export function safeInput(value: string, label: string): string {
  const safety = recordSafety(value);
  if (safety.length) fail('UNSAFE_RECORD', `${label}${safety.join('；')}`);
  return value;
}

export function taskPath(id: string): string {
  return `${TASK_DIRECTORY}/${id}/${TASK_FILE}`;
}

export function scopeValues(values: string[] | undefined, size?: FlowSize): string[] {
  if (size === 'standard' && !values?.length) {
    fail('MISSING_FLOW_SCOPE', 'standard 任务必须用至少一个 --target 声明交付范围；small 任务可省略并默认整个仓库。');
  }
  const raw = values?.length ? values : ['.'];
  const result = raw.map(value => value.trim().replace(/^\.\//u, '').replace(/\/+$/u, '') || '.');
  for (const value of result) {
    if (value !== '.') validateRelativePath(value);
    if (path.posix.isAbsolute(value) || value.includes('\\')) fail('INVALID_FLOW_SCOPE', `范围必须是工程相对路径：${value}`);
  }
  return [...new Set(result)];
}

export function flowType(value: string | undefined): FlowType {
  const actual = value ?? DEFAULT_TYPE;
  if (!TYPES.includes(actual as FlowType)) fail('INVALID_FLOW_TYPE', `任务类型必须是：${TYPES.join(', ')}。`);
  return actual as FlowType;
}

export function flowSize(value: string | undefined): FlowSize {
  if (value === 'large') return 'standard';
  const actual = value ?? 'standard';
  if (actual !== 'small' && actual !== 'standard') fail('INVALID_FLOW_SIZE', '任务规模必须是 small 或 standard（large 作为 standard 的别名）。');
  return actual;
}

export function flowResult(value: string): FlowResult {
  if (!RESULTS.includes(value as FlowResult)) fail('INVALID_RESULT', `验证结果必须是：${RESULTS.join(', ')}。`);
  return value as FlowResult;
}

export function codeType(meta: FlowMeta): boolean {
  return CODE_TYPES.has(meta.type);
}

export function requiresDesign(task: Pick<FlowTask, 'meta'>): boolean {
  return codeType(task.meta) && task.meta.size === 'standard';
}

export function validCommit(value: string): boolean {
  return value === 'no-git' || /^[a-f0-9]{7,64}$/u.test(value);
}

export function testReference(value: string): string {
  const normalized = value.trim();
  const pathPart = normalized.split('::')[0]!.split('#')[0]!;
  if (!pathPart || path.isAbsolute(pathPart) || pathPart.includes('\\')) {
    fail('INVALID_TEST_REFERENCE', '测试引用必须是工程相对文件路径，可用 :: 或 # 附加用例名。');
  }
  validateRelativePath(pathPart);
  return normalized;
}

export function testLabel(reference: { path: string; name?: string }): string {
  return reference.name ? `${reference.path}::${reference.name}` : reference.path;
}

export function excludedPath(relative: string, id: string): boolean {
  return relative === `${TASK_DIRECTORY}/${id}` || relative.startsWith(`${TASK_DIRECTORY}/${id}/`)
    || relative.startsWith('.tiller/local/') || relative.startsWith('.git/') || relative.includes('/node_modules/');
}

export function taskRecordPath(relative: string): boolean {
  return [TASK_DIRECTORY, HISTORICAL_TASK_DIRECTORY].some(directory => relative === directory || relative.startsWith(`${directory}/`));
}

export function inScope(relative: string, scope: string[]): boolean {
  return scope.includes('.') || scope.some(root => relative === root || relative.startsWith(`${root}/`));
}

export function terminalStage(task: Pick<FlowTask, 'closures'>): TaskStage | null {
  const closure = task.closures.at(-1);
  if (closure?.action !== 'close') return null;
  return closure.status === 'abandoned'
    ? { stage: '已放弃', reason: `任务已放弃：${closure.reason}` }
    : { stage: '已关闭', reason: `任务已关闭：${closure.reason}` };
}

export function assertTaskOpen(task: Pick<FlowTask, 'closures' | 'title'>): void {
  const terminal = terminalStage(task);
  if (!terminal) return;
  const code = terminal.stage === '已放弃' ? 'TASK_ABANDONED' : 'TASK_CLOSED';
  fail(code, `任务 ${task.title} 当前阶段为${terminal.stage}；如需继续，先执行 reopen。`);
}

function parseMeta(marker: string, id: string): FlowMeta {
  let raw: unknown;
  try { raw = JSON.parse(marker); } catch { fail('INVALID_FLOW_TASK', '任务元信息不是有效 JSON。'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('INVALID_FLOW_TASK', '任务元信息格式无效。');
  const value = raw as Record<string, unknown>;
  for (const key of ['version', 'id', 'type', 'size', 'created', 'base', 'scope']) {
    if (!Object.hasOwn(value, key)) fail('INVALID_FLOW_TASK', `任务元信息缺少 ${key}。`);
  }
  if (value.version !== FLOW_VERSION || value.id !== id) fail('INVALID_FLOW_TASK', '任务元信息版本或标识不匹配。');
  const type = flowType(String(value.type));
  const size = flowSize(String(value.size));
  const created = text(value.created, '创建时间', 64);
  if (!Number.isFinite(Date.parse(created))) fail('INVALID_FLOW_TASK', '任务创建时间无效。');
  const base = text(value.base, '基线提交', 64);
  if (!validCommit(base)) fail('INVALID_FLOW_TASK', '任务基线提交无效。');
  if (!Array.isArray(value.scope) || !value.scope.length || value.scope.some(item => typeof item !== 'string')) {
    fail('INVALID_FLOW_TASK', '任务范围无效。');
  }
  let plan: string | undefined;
  let item: string | undefined;
  if (value.plan !== undefined || value.item !== undefined) {
    if (typeof value.plan !== 'string' || typeof value.item !== 'string') fail('INVALID_FLOW_TASK', '规划归属必须同时包含 plan 和 item。');
    validateTaskId(value.plan);
    if (!/^[A-Za-z][A-Za-z0-9._-]{0,39}$/u.test(value.item)) fail('INVALID_FLOW_TASK', '规划条目编号无效。');
    plan = value.plan; item = value.item;
  }
  let format: 'structured' | undefined;
  if (value.format !== undefined) {
    if (value.format !== 'structured') fail('INVALID_FLOW_TASK', '任务记录格式标记无效。');
    format = 'structured';
  }
  let slug: string | undefined;
  if (value.slug !== undefined) {
    if (typeof value.slug !== 'string' || !normalizeBranchSlug(value.slug)) fail('INVALID_FLOW_TASK', '任务英文标识无效。');
    slug = normalizeBranchSlug(value.slug)!;
  }
  let summary: string | undefined;
  if (value.summary !== undefined) summary = text(value.summary, '任务摘要', 200);
  let requirementFile: string | undefined;
  if (value.requirementFile !== undefined) {
    if (typeof value.requirementFile !== 'string') fail('INVALID_FLOW_TASK', '需求文件路径无效。');
    validateRelativePath(value.requirementFile);
    requirementFile = value.requirementFile;
  }
  return {
    version: 1, id, type, size, created, base, scope: scopeValues(value.scope as string[]), preExisting: {},
    ...(format ? { format } : {}),
    ...(plan && item ? { plan, item } : {}),
    ...(slug ? { slug } : {}),
    ...(summary ? { summary } : {}),
    ...(requirementFile ? { requirementFile } : {}),
  };
}

function preExistingPath(id: string): string {
  return `${taskLocalRoot(id)}/pre-existing.json`;
}

function preExistingValues(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result: Record<string, string> = {};
  for (const [relative, digest] of Object.entries(value as Record<string, unknown>)) {
    try { validateRelativePath(relative); }
    catch { return null; }
    if (typeof digest !== 'string' || !/^[a-f0-9]{40,64}$/u.test(digest)) return null;
    result[relative] = digest;
  }
  return result;
}

async function readPreExisting(root: string, id: string): Promise<{ values: Record<string, string>; issue?: string }> {
  for (const relative of [preExistingPath(id)]) {
    let content: string;
    try {
      const resolved = (await inspectSafePaths(root, [relative]))[0]!;
      if (resolved.stat === null) continue;
      if (!resolved.stat.isFile()) return { values: {}, issue: `开工前改动旁路不是普通文件，已按空摘要继续：\`${relative}\`。` };
      content = await readFile(resolved.target, 'utf8');
    } catch { return { values: {}, issue: `开工前改动旁路不可读，已按空摘要继续：\`${relative}\`。` }; }
    let raw: unknown;
    try { raw = JSON.parse(content); }
    catch { return { values: {}, issue: `开工前改动旁路不是有效 JSON，已按空摘要继续：\`${relative}\`。` }; }
    const values = preExistingValues(raw);
    return values === null
      ? { values: {}, issue: `开工前改动旁路格式无效，已按空摘要继续：\`${relative}\`。` }
      : { values };
  }
  return { values: {} };
}

export async function writePreExisting(root: string, id: string, values: Record<string, string>): Promise<void> {
  if (!Object.keys(values).length) return;
  const relative = preExistingPath(id);
  const after = `${JSON.stringify(values, null, 2)}\n`;
  const before = await readTextIfExists(root, relative);
  if (before === after) return;
  const resolved = (await inspectSafePaths(root, [relative]))[0]!;
  await mkdir(path.dirname(resolved.target), { recursive: true });
  const target = (await inspectSafePaths(root, [relative]))[0]!;
  if (target.stat !== null && !target.stat.isFile()) throw new Error(`开工前改动旁路不是普通文件：${relative}`);
  await writeFile(target.target, after, 'utf8');
}

function sectionFromLines(content: string, title: string, level: 2 | 3): string {
  const lines = markdownLines(content);
  const heading = new RegExp(`^${'#'.repeat(level)} ${title.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*$`, 'u');
  const start = lines.findIndex(line => heading.test(line));
  if (start < 0) return '';
  const boundary = level === 2 ? /^##\s+/u : /^#{1,3}\s+/u;
  const end = lines.findIndex((line, index) => index > start && boundary.test(line));
  return lines.slice(start + 1, end < 0 ? lines.length : end).join('\n').trim();
}

export function sectionBody(content: string, title: string): string {
  return sectionFromLines(content, title, 2);
}

export function subSectionBody(content: string, title: string): string {
  return sectionFromLines(content, title, 3);
}

const HISTORICAL_ACCEPTANCE_HEADING = ['验收条件', '（稳定）'].join('');
function criteriaFromBody(body: string): FlowCriterion[] {
  const result: FlowCriterion[] = [];
  for (const line of markdownLines(body)) {
    const match = /^-\s+(AC-\d+)[:：]\s*(.+)$/u.exec(line.trim());
    if (match) result.push({ id: match[1]!, text: match[2]!.trim() });
  }
  return result;
}

function parseCriteria(content: string, requirement = sectionBody(content, '需求')): FlowCriterion[] {
  const nested = criteriaFromBody(subSectionBody(requirement, '验收条件'));
  if (nested.length) return nested;
  const nestedHistorical = criteriaFromBody(subSectionBody(requirement, HISTORICAL_ACCEPTANCE_HEADING));
  if (nestedHistorical.length) return nestedHistorical;
  const topLevel = criteriaFromBody(sectionBody(content, '验收条件'));
  return topLevel.length ? topLevel : criteriaFromBody(sectionBody(content, HISTORICAL_ACCEPTANCE_HEADING));
}

const SPEC_REFERENCE_PATTERN = /\.tiller\/specs\/[A-Za-z0-9._/-]*?\.md\b/gu;
const SPEC_REFERENCE_LINE = /(?:需求来源|需求引用|引用\s*specs|specs\s*引用)\s*[:：]?/u;

export function referencedSpecPaths(task: Pick<FlowTask, 'meta' | 'requirement' | 'design'>): string[] {
  const paths = new Set<string>();
  const add = (value: string): void => {
    const normalized = value.replace(/\\/gu, '/').replace(/^\.\/+/u, '');
    if (normalized.startsWith(STABLE_REQUIREMENT_PREFIX) && normalized.endsWith('.md')) paths.add(normalized);
  };
  if (task.meta.requirementFile) add(task.meta.requirementFile);
  for (const line of markdownLines(`${task.requirement}\n${task.design}`)) {
    if (!SPEC_REFERENCE_LINE.test(line)) continue;
    for (const match of line.matchAll(SPEC_REFERENCE_PATTERN)) add(match[0]);
  }
  return [...paths].sort();
}

function specCriteria(content: string): FlowCriterion[] {
  const result: FlowCriterion[] = [];
  for (const line of markdownLines(content)) {
    const match = /^[-*]\s+(AC-\d+)\s*[:：]\s*(.+)$/u.exec(line.trim());
    if (match) result.push({ id: match[1]!, text: match[2]!.trim() });
  }
  return result;
}

function preview(value: string, maximum = 80): string {
  return value.length <= maximum ? value : `${value.slice(0, maximum)}…`;
}

/**
 * A task that cites stable specs may only mount acceptance points that exist in
 * those specs. This is deliberately mechanical: path + AC-n text, no semantic
 * guessing. New semantics must be written back to the cited specs first.
 */
export async function specMountIssues(root: string, task: FlowTask): Promise<string[]> {
  const references = referencedSpecPaths(task);
  if (!references.length) return [];
  const known = new Map<string, { path: string; text: string }[]>();
  const issues: string[] = [];
  for (const relative of references) {
    const content = await readTextIfExists(root, relative);
    if (content === null) {
      issues.push(`引用的 specs 不存在：\`${relative}\``);
      continue;
    }
    for (const criterion of specCriteria(content)) {
      const entries = known.get(criterion.id) ?? [];
      entries.push({ path: relative, text: criterion.text });
      known.set(criterion.id, entries);
    }
  }
  for (const criterion of task.criteria) {
    const mounted = known.get(criterion.id);
    if (!mounted?.length) {
      issues.push(`任务验收点 \`${criterion.id}\` 未挂载到引用 specs`);
      continue;
    }
    const textValue = normalizeLine(criterion.text);
    if (!mounted.some(item => normalizeLine(item.text) === textValue)) {
      const located = mounted.map(item => `${item.path}“${preview(normalizeLine(item.text))}”`).join('；');
      issues.push(`任务验收点 \`${criterion.id}\` 正文与 specs 不一致：任务“${preview(textValue)}”；specs ${located}`);
    }
  }
  for (const id of new Set([...task.design.matchAll(/\bAC-\d+\b/gu)].map(match => match[0]))) {
    if (!known.has(id)) issues.push(`设计引用不存在的 specs 验收点 \`${id}\``);
  }
  return [...new Set(issues)];
}

export function specOverflowMessage(issues: string[], references: string[]): string {
  const targets = references.length
    ? references.map(relative => `\`${relative}\``).join('、')
    : '`.tiller/specs/`';
  return `规格溢出：${issues.join('；')}。请先把新增或变更的行为与 AC-n 回写 ${targets}（必要时同步 \`.tiller/cases/\` 与 \`.tiller/rules/\`），提交后由确认人重新确认 requirements/design，再继续 check/accept；不要在 task.md 保留无法挂载的验收点。`;
}

function parseConfirmationSidecar(line: string): FlowConfirmation | null {
  const match = /^<!--\s*tiller-confirm:v1\s+(\{.*\})\s*-->$/u.exec(line);
  if (!match) return null;
  let raw: unknown;
  try { raw = JSON.parse(match[1]!); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const { gate, object, quote, by, commit, subject, at } = record;
  if (typeof gate !== 'string' || !CONFIRMATION_GATES.includes(gate as FlowGate)
    || typeof object !== 'string' || typeof quote !== 'string' || typeof by !== 'string'
    || typeof commit !== 'string' || !validCommit(commit)
    || typeof subject !== 'string' || !/^[a-f0-9]{64}$/u.test(subject)
    || typeof at !== 'string' || !Number.isFinite(Date.parse(at))) return null;
  if (object !== CONFIRMATION_OBJECTS[gate as FlowGate] || !normalizeLine(by)) return null;
  return { gate: gate as FlowGate, object, quote: normalizeLine(quote), by: normalizeLine(by), commit, subject, at };
}

function parseConfirmations(content: string): FlowConfirmation[] {
  const body = sectionBody(content, '确认');
  const markers = markdownLines(body).map(line => line.trim()).filter(line => line.startsWith('<!-- tiller-confirm:v1 '));
  if (markers.length) {
    const parsed = markers.map(parseConfirmationSidecar);
    if (parsed.every((item): item is FlowConfirmation => item !== null)) return parsed;
  }
  return [];
}

interface VerificationSidecar {
  command: string; exitCode: number | null; tree: string; commit: string;
}

function parseVerificationSidecar(lines: string[]): VerificationSidecar | null {
  const line = lines.map(value => value.trim()).find(value => value.startsWith('<!-- tiller-verify:v1 '));
  if (!line) return null;
  const match = /^<!--\s*tiller-verify:v1\s+(\{.*\})\s*-->$/u.exec(line);
  if (!match) return null;
  let raw: unknown;
  try { raw = JSON.parse(match[1]!); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const { command, exitCode, tree, commit } = record;
  if (typeof command !== 'string' || !command.trim() || command.length > 4000
    || !(exitCode === null || Number.isInteger(exitCode))
    || typeof tree !== 'string' || !/^[a-f0-9]{64}$/u.test(tree)
    || typeof commit !== 'string' || !validCommit(commit)) return null;
  return { command, exitCode: exitCode as number | null, tree, commit };
}

function parseVerifications(content: string): FlowVerification[] {
  const body = sectionBody(content, '验证');
  const chunks = body.split(/^###\s+/mu).slice(1);
  const result: FlowVerification[] = [];
  for (const chunk of chunks) {
    const lines = markdownLines(chunk);
    const id = lines.shift()?.trim();
    if (!id) continue;
    const field = (name: string) => {
      const prefix = `- ${name}：`;
      return lines.find(line => line.startsWith(prefix))?.slice(prefix.length).trim() ?? '';
    };
    const sidecar = parseVerificationSidecar(lines);
    const criterion = field('条件');
    const test = field('测试');
    const caseText = field('用例');
    const cases = caseText && caseText !== '无' ? caseText.split(/[,，\s]+/u).filter(Boolean) : [];
    const resultValue = field('结果') as FlowResult;
    const at = field('时间');
    const source = field('来源') as FlowVerification['source'];
    const evidenceText = field('核实');
    const evidence: FlowVerification['evidence'] = evidenceText === '已核实' ? 'verified'
      : evidenceText === '未执行' ? 'not-run' : 'unverified';
    const reason = field('理由');
    const expectFail = field('预期') === '失败先行';
    const baseline = field('基线提交');
    const log = field('日志');
    if (sidecar && criterion && test && RESULTS.includes(resultValue)
      && Number.isFinite(Date.parse(at)) && (source === 'executed' || source === 'reported')) {
      result.push({
        id, criterion, test, command: sidecar.command, result: resultValue, cases,
        exitCode: sidecar.exitCode, commit: sidecar.commit, at, tree: sidecar.tree, source, evidence,
        ...(reason ? { reason } : {}), ...(expectFail ? { expectFail } : {}),
        ...(baseline && validCommit(baseline) ? { baseline } : {}), ...(log ? { log } : {}),
      });
    }
  }
  return result;
}

function parseClosures(content: string): FlowClosure[] {
  const body = sectionBody(content, '关闭');
  if (!body) return [];
  const result: FlowClosure[] = [];
  for (const chunk of body.split(/^###\s+/mu).slice(1)) {
    const lines = markdownLines(chunk);
    const action = lines.shift()?.trim();
    if (action !== 'close' && action !== 'reopen') continue;
    const field = (name: string) => {
      const prefix = `- ${name}：`;
      return lines.find(line => line.startsWith(prefix))?.slice(prefix.length).trim() ?? '';
    };
    const reason = field('原因');
    const at = field('时间');
    const statusText = field('状态');
    const status = statusText === '已关闭' ? 'closed' : statusText === '已放弃' ? 'abandoned' : undefined;
    if (!reason || !Number.isFinite(Date.parse(at)) || (action === 'close' && !status)) continue;
    result.push({ action, ...(action === 'close' && status ? { status } : {}), reason, at });
  }
  return result;
}

function parseReview(content: string): FlowReview | null {
  const body = sectionBody(content, '评审');
  if (!body) return null;
  let by = '';
  let at = '';
  const findings: FlowReviewFinding[] = [];
  for (const chunk of body.split(/^###\s+/mu).slice(1)) {
    const lines = markdownLines(chunk);
    const heading = lines.shift()?.trim() ?? '';
    const field = (name: string): string => {
      const prefix = `- ${name}：`;
      return lines.find(line => line.startsWith(prefix))?.slice(prefix.length).trim() ?? '';
    };
    if (heading === 'checklist') {
      const reviewer = field('评审人');
      const recordedAt = field('时间');
      if (reviewer && Number.isFinite(Date.parse(recordedAt))) { by = reviewer; at = recordedAt; }
      continue;
    }
    if (!/^REV-\d+$/u.test(heading)) continue;
    const textValue = field('发现');
    const blocking = field('阻塞') === '是';
    const resolved = field('状态') === '已解决';
    const findingBy = field('记录人');
    const findingAt = field('时间');
    if (!textValue || !findingBy || !Number.isFinite(Date.parse(findingAt))) continue;
    const resolvedBy = field('解决人');
    const resolvedAt = field('解决时间');
    findings.push({
      id: heading, text: textValue, blocking, resolved, by: findingBy, at: findingAt,
      ...(resolvedBy && Number.isFinite(Date.parse(resolvedAt)) ? { resolvedBy, resolvedAt } : {}),
    });
  }
  return by && at ? { by, at, findings } : findings.length ? { by: '未记录', at: findings[0]!.at, findings } : null;
}

export function parseTask(content: string, id: string, relative: string): FlowTask {
  const marker = new RegExp(`${MARKER_PREFIX.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(\\{.*\\})${MARKER_SUFFIX.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}`, 'u').exec(content);
  if (!marker) fail('FLOW_TASK_NOT_FOUND', `任务 ${id} 不是当前轻量记录。`);
  const title = markdownLines(content).map(line => /^#\s+(.+)$/u.exec(line)?.[1]?.trim()).find(Boolean);
  if (!title) fail('INVALID_FLOW_TASK', '任务记录缺少标题。');
  const requirement = sectionBody(content, '需求');
  if (!requirement) fail('INVALID_FLOW_TASK', '任务记录缺少“## 需求”正文。');
  const meta = parseMeta(marker[1]!, id);
  return {
    meta, title, requirement, design: sectionBody(content, '设计'),
    criteria: parseCriteria(content, requirement), confirmations: parseConfirmations(content),
    verifications: parseVerifications(content), closures: parseClosures(content), review: parseReview(content), content, path: relative,
  };
}

export async function readTask(root: string, id: string): Promise<FlowTask> {
  validateTaskId(id);
  const { primary, taskRoot } = await resolveTaskCheckout(root, id);
  await readProjectMetadata(taskRoot);
  const relative = taskPath(id);
  const content = await readTextIfExists(taskRoot, relative)
    ?? await readTextIfExists(primary, taskRecoveryRecordPath(id));
  if (content === null) fail('TASK_NOT_FOUND', `任务 ${id} 不存在；请先执行 start。`);
  const task = parseTask(content, id, relative);
  // Sidecars live under primary `.tiller/local/<id>/`, not inside the worktree checkout.
  const sidecar = await readPreExisting(primary, id);
  task.meta = { ...task.meta, preExisting: { ...task.meta.preExisting, ...sidecar.values } };
  if (sidecar.issue) task.preExistingIssue = sidecar.issue;
  return task;
}

function markdownCell(value: string): string {
  return normalizeLine(value).replaceAll('|', '\\|') || '—';
}

function renderConfirmations(values: FlowConfirmation[]): string {
  if (!values.length) return '';
  const rows = values.map(value => {
    const shortCommit = value.commit === 'no-git' ? value.commit : value.commit.slice(0, 12);
    return `| ${CONFIRMATION_LABELS[value.gate]} | ${markdownCell(value.by ?? '')} | ${markdownCell(value.at)} | ${markdownCell(shortCommit)} | ${markdownCell(value.quote)} |`;
  });
  const sidecars = values.map(value => {
    const sidecar = JSON.stringify({
      gate: value.gate, object: value.object, subject: value.subject, commit: value.commit,
      by: normalizeLine(value.by ?? ''), quote: normalizeLine(value.quote), at: value.at,
    }).replaceAll('--', '\\u002d\\u002d');
    return `<!-- tiller-confirm:v1 ${sidecar} -->`;
  });
  return ['| 部分 | 确认人 | 时间 | 短提交 | 原话 |', '| --- | --- | --- | --- | --- |', ...rows, '', ...sidecars].join('\n');
}

function renderVerifications(values: FlowVerification[]): string {
  if (!values.length) return '';
  return values.map(value => {
    const sidecar = JSON.stringify({
      command: value.command, exitCode: value.exitCode, tree: value.tree, commit: value.commit,
    }).replaceAll('--', '\\u002d\\u002d');
    return [
      `### ${value.id}`,
      `<!-- tiller-verify:v1 ${sidecar} -->`,
      `- 条件：${value.criterion}`,
      `- 测试：${value.test}`,
      `- 用例：${value.cases.length ? value.cases.join(', ') : '无'}`,
      `- 结果：${value.result}`,
      `- 来源：${value.source}`,
      `- 核实：${value.evidence === 'verified' ? '已核实' : value.evidence === 'not-run' ? '未执行' : '未核实'}`,
      ...(value.reason ? [`- 理由：${value.reason}`] : []),
      ...(value.expectFail ? [`- 预期：失败先行`, ...(value.baseline ? [`- 基线提交：${value.baseline}`] : [])] : []),
      ...(value.log ? [`- 日志：${value.log}`] : []),
      `- 提交：${value.commit === 'no-git' ? value.commit : value.commit.slice(0, 12)}`,
      `- 时间：${value.at}`,
    ].join('\n');
  }).join('\n\n');
}

function renderClosures(values: FlowClosure[]): string {
  return values.map(value => [
    `### ${value.action}`,
    ...(value.action === 'close' ? [`- 状态：${value.status === 'abandoned' ? '已放弃' : '已关闭'}`] : []),
    `- 原因：${normalizeLine(value.reason)}`,
    `- 时间：${value.at}`,
  ].join('\n')).join('\n\n');
}

function renderReview(review: FlowReview): string {
  const openBlockers = review.findings.filter(item => item.blocking && !item.resolved).length;
  const chunks = [
    ['### checklist', `- 评审人：${normalizeLine(review.by)}`, `- 时间：${review.at}`,
      '- 检查清单：目标与范围；需求与设计；AC、用例与验证；改动范围与测试完整性；specs 回写；发布准备',
      `- 结论：${openBlockers ? `${openBlockers} 项阻塞未解决` : '无未解决阻塞项'}`].join('\n'),
  ];
  for (const finding of review.findings) {
    chunks.push([
      `### ${finding.id}`,
      `- 状态：${finding.resolved ? '已解决' : '未解决'}`,
      `- 阻塞：${finding.blocking ? '是' : '否'}`,
      `- 发现：${normalizeLine(finding.text)}`,
      `- 记录人：${normalizeLine(finding.by)}`,
      `- 时间：${finding.at}`,
      ...(finding.resolvedBy && finding.resolvedAt
        ? [`- 解决人：${normalizeLine(finding.resolvedBy)}`, `- 解决时间：${finding.resolvedAt}`] : []),
    ].join('\n'));
  }
  return chunks.join('\n\n');
}

export function renderTask(task: Omit<FlowTask, 'content' | 'path'>, selfCheck = ''): string {
  const { preExisting: _preExisting, ...serializedMeta } = task.meta;
  const parts = [`# ${task.title}`, `${MARKER_PREFIX}${JSON.stringify(serializedMeta)}${MARKER_SUFFIX}`, '## 需求', task.requirement];
  if (task.meta.format !== 'structured' || (task.criteria.length && !subSectionBody(task.requirement, '验收条件'))) {
    parts.push('## 验收条件', task.criteria.map(item => `- ${item.id}: ${normalizeLine(item.text)}`).join('\n'));
  }
  if (task.meta.plan && task.meta.item) parts.push('## 规划', `- 规划：${task.meta.plan}\n- 条目：${task.meta.item}`);
  if (task.design.trim()) parts.push('## 设计', task.design.trim());
  parts.push('## 确认', renderConfirmations(task.confirmations) || '尚无确认。');
  parts.push('## 验证', renderVerifications(task.verifications) || '尚无验证。');
  if (task.review) parts.push('## 评审', renderReview(task.review));
  if (task.closures.length) parts.push('## 关闭', renderClosures(task.closures));
  const closedSelfCheck = '任务已结束；如需复核，运行 check；继续修改前先运行 reopen。';
  parts.push('## 自检', terminalStage(task) ? closedSelfCheck : selfCheck.trim() || '交付前运行 check；验收后运行 accept。');
  return `${parts.join('\n\n').trimEnd()}\n`;
}

export async function writeTask(root: string, id: string, before: string, after: string,
  preExisting?: Record<string, string>): Promise<void> {
  const primary = await resolveProjectRoot(root);
  // Sidecars stay on primary `.tiller/local/<id>/`; task.md stays on the active checkout.
  if (preExisting) await writePreExisting(primary, id, preExisting);
  const relative = taskPath(id);
  if (before !== after) await applyChanges(root, [{ path: relative, before, after }]);
  const targets = new Set(await taskWorktreePaths(primary, id));
  // Do not recreate a primary task seed when the active checkout is a worktree.
  if (path.resolve(root) === path.resolve(primary)) targets.add(primary);
  // Refresh an existing primary copy (e.g. after merge); never create a new untracked seed.
  else if (await readTextIfExists(primary, relative) !== null) targets.add(primary);
  for (const target of targets) {
    if (path.resolve(target) === path.resolve(root)) continue;
    let stat: Awaited<ReturnType<typeof lstat>>;
    try { stat = await lstat(target); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    const existing = await readTextIfExists(target, relative);
    if (!stat.isDirectory() || existing === null || existing === after) continue;
    const file = await assertSafePath(target, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, after, 'utf8');
  }
}

export function criteriaList(values: string[]): FlowCriterion[] {
  if (!values.length) fail('INVALID_FLOW_INPUT', '至少提供一个 --criterion。');
  const result: FlowCriterion[] = [];
  for (const raw of values) {
    const match = /^(AC-\d+)\s*[=:：]\s*(.+)$/u.exec(raw.trim());
    const id = match?.[1] ?? `AC-${result.length + 1}`;
    const body = normalizeLine(match?.[2] ?? raw);
    if (!body) fail('INVALID_FLOW_INPUT', '验收条件不能为空。');
    if (result.some(item => item.id === id)) fail('INVALID_FLOW_INPUT', `验收条件编号重复：${id}`);
    result.push({ id, text: body });
  }
  return result.sort((left, right) => Number(left.id.slice(3)) - Number(right.id.slice(3)));
}

export function importedCriteria(values: FlowCriterion[]): FlowCriterion[] {
  const ids = new Set<string>();
  for (const item of values) {
    const body = normalizeLine(item.text);
    if (!body) fail('INVALID_FLOW_INPUT', `需求文件中的 ${item.id} 验收条件不能为空。`);
    if (ids.has(item.id)) fail('INVALID_FLOW_INPUT', `需求文件中的验收条件编号重复：${item.id}`);
    ids.add(item.id);
  }
  return values
    .map(item => ({ ...item, text: normalizeLine(item.text) }))
    .sort((left, right) => Number(left.id.slice(3)) - Number(right.id.slice(3)));
}

const REQUIREMENT_SECTIONS = ['使用场景', '目标', '业务范围', '关键行为', '异常与边界'] as const;
type RequirementSection = typeof REQUIREMENT_SECTIONS[number];
const HISTORICAL_SCENARIO_HEADING = ['面向谁', '与问题'].join('');
interface ParsedRequirementFile {
  structured: boolean;
  preamble: string;
  sections: Map<RequirementSection, string>;
  extras: string[];
  criteria: FlowCriterion[];
}
interface RequirementHeading {
  index: number;
  end: number;
  depth: number;
  rawTitle: string;
  title: string;
}

function normalizedRequirementTitle(value: string): string {
  return value.trim().replace(/^(?:\d+(?:\.\d+)*[.)、]?)\s*/u, '').trim();
}

function shiftRequirementHeadings(body: string, sectionDepth: number): string {
  return body.replace(/^(#{1,6})(\s+)/gmu, (_match, hashes: string, space: string) => {
    const depth = hashes.length;
    const target = depth <= sectionDepth ? 3 : depth - sectionDepth + 3;
    return `${'#'.repeat(Math.max(3, Math.min(6, target)))}${space}`;
  });
}

export function parseRequirementFile(content: string): ParsedRequirementFile {
  const normalized = content.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const headings: RequirementHeading[] = [...normalized.matchAll(/^(#{1,6})\s+(.+?)\s*$/gmu)].map(match => ({
    index: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
    depth: match[1]!.length,
    rawTitle: match[2]!.trim(),
    title: normalizedRequirementTitle(match[2]!),
  }));
  if (!headings.length) return { structured: false, preamble: normalized.trim(), sections: new Map(), extras: [], criteria: [] };
  const known = (heading: RequirementHeading): boolean => heading.title === '验收条件'
    || heading.title === HISTORICAL_ACCEPTANCE_HEADING
    || REQUIREMENT_SECTIONS.includes((heading.title === HISTORICAL_SCENARIO_HEADING ? '使用场景' : heading.title) as RequirementSection);
  const sectionDepth = headings.some(heading => heading.depth === 2 && known(heading))
    ? 2
    : headings.some(heading => heading.depth === 3 && known(heading)) ? 3 : 2;
  const firstSection = headings.findIndex(heading => heading.depth === sectionDepth);
  const rawPreamble = normalized.slice(0, firstSection < 0 ? 0 : headings[firstSection]!.index);
  const preamble = rawPreamble.replace(/^\s*#\s+.*(?:\n|$)/u, '').trim();
  const sections = new Map<RequirementSection, string>();
  const extras: string[] = [];
  const criteria: FlowCriterion[] = [];
  for (const [index, heading] of headings.entries()) {
    if (heading.depth !== sectionDepth) continue;
    const next = headings.slice(index + 1).find(item => item.depth <= sectionDepth);
    const body = normalized.slice(heading.end, next?.index ?? normalized.length).trim();
    const sectionTitle = heading.title === HISTORICAL_SCENARIO_HEADING ? '使用场景' : heading.title;
    if (heading.title === '验收条件' || heading.title === HISTORICAL_ACCEPTANCE_HEADING) {
      criteria.push(...criteriaFromBody(body));
      continue;
    }
    if (REQUIREMENT_SECTIONS.includes(sectionTitle as RequirementSection)) {
      const key = sectionTitle as RequirementSection;
      const shifted = shiftRequirementHeadings(body, sectionDepth);
      sections.set(key, [sections.get(key), shifted].filter(Boolean).join('\n\n'));
    } else if (body) {
      extras.push(`**${heading.rawTitle}**\n\n${shiftRequirementHeadings(body, sectionDepth)}`);
    }
  }
  return { structured: true, preamble, sections, extras, criteria };
}

export function renderStructuredRequirement(goal: string, criteria: FlowCriterion[], requirementFile?: string,
  requirementContent?: string): string {
  const source = requirementFile ? [`需求来源：\`${requirementFile}\``, ''] : [];
  const parsed = requirementFile && requirementContent !== undefined ? parseRequirementFile(requirementContent) : undefined;
  const shortGoal = requirementFile === undefined ? {
    scenario: `- 场景：${goal}`,
    target: `短目标：${goal}\n\n交付结果须满足下列验收条件。\n\n<!-- 引用已有 specs，不复制规格全文。 -->`,
    scope: [
      '<!-- 业务做/不做/假设和防跑偏约束；交付路径只记录在任务范围，不在此枚举。 -->',
      `- 做：完成短目标“${goal}”，并满足验收条件。`,
      '- 不做：超出该短目标与验收条件的额外行为变更。',
      '- 假设与待确认：短目标已由用户提供；实现细节以设计确认或现有规格为准。',
    ].join('\n'),
    behaviors: ['<!-- 写用户可观察行为；不塞长命令或实现步骤。 -->',
      ...criteria.map(item => `- ${item.id}：${normalizeLine(item.text)}`)].join('\n'),
    exceptions: [
      '- 输入无效、依赖或权限不可用时返回明确错误，不静默降级。',
      '- 未满足任一验收条件时不得声明完成。',
    ].join('\n'),
  } : undefined;
  const targetExtras = [...(parsed?.structured && parsed.preamble ? [parsed.preamble] : []), ...(parsed?.extras ?? [])];
  const target = parsed?.structured
    ? [parsed.sections.get('目标'), ...targetExtras].filter(Boolean).join('\n\n')
    : requirementFile && requirementContent !== undefined ? requirementContent.trim() : shortGoal?.target ?? goal;
  const section = (name: RequirementSection, fallback: string): string => parsed?.structured
    ? parsed.sections.get(name) || fallback : fallback;
  const short = (name: RequirementSection, fallback: string): string => {
    if (!shortGoal) return fallback;
    if (name === '使用场景') return shortGoal.scenario;
    if (name === '业务范围') return shortGoal.scope;
    if (name === '关键行为') return shortGoal.behaviors;
    if (name === '异常与边界') return shortGoal.exceptions;
    return fallback;
  };
  return [
    '### 使用场景', '', short('使用场景', section('使用场景', '<!-- 写主要使用场景与背景依据；不复制规格全文。 -->')), '',
    '### 目标', '', ...source, target || '<!-- 写可观察的业务结果、所实现的 `.tiller/specs/...` 稳定需求与约束；不枚举交付路径。 -->', '',
    '### 业务范围', '',
    short('业务范围', section('业务范围', [
      '<!-- 写业务做/不做/假设和防跑偏约束；交付路径只记录在任务范围，不在此枚举。 -->',
      '- 做：', '- 不做：', '- 假设与待确认：',
    ].join('\n'))), '',
    '### 关键行为', '', short('关键行为', section('关键行为', '<!-- 写用户可观察行为；不塞长命令或实现步骤。 -->')), '',
    '### 异常与边界', '', short('异常与边界', section('异常与边界', '<!-- 写失败、空值、权限、规模和兼容边界。 -->')), '',
    '### 验收条件', '', criteria.map(item => `- ${item.id}: ${normalizeLine(item.text)}`).join('\n'),
  ].join('\n').trim();
}

export function emptyDesignTemplate(): string {
  return [
    '### 方案', '', '<!-- 写关键做法、接口与数据流；引用已有规格，不复制全文。 -->', '',
    '### 失败处理', '', '<!-- 写失败、回滚与恢复方式。 -->', '',
    '### 取舍', '', '<!-- 写备选方案与选择理由；没有备选时说明原因。 -->', '',
    '### 影响与风险', '', '<!-- 写受影响范围、兼容性和风险缓解。 -->', '',
    '### 验证入口', '', '<!-- 写可重跑的短测试入口；不塞长命令菜谱。 -->',
  ].join('\n');
}

export const PLACEHOLDER_LINE = /^(?:todo|tbd|tba|n\/a|na|待补充|待完善|待填写|待定|占位|暂无|无|\.{3}|…)$/iu;
export function markdownMeaningfulLines(value: string): string[] {
  return markdownLines(value).flatMap(raw => {
    const line = raw.trim();
    if (!line || line.startsWith('#') || /^<!--.*-->$/u.test(line) || /^(?:---+|\*\*\*+|___+)$/u.test(line)) return [];
    const normalized = line
      .replace(/^(?:[-*+]|\d+[.)])\s+/u, '')
      .replace(/^\[[ xX]\]\s*/u, '')
      .replace(/^>\s*/u, '')
      .replace(/[*_`~]/gu, '')
      .replace(/\s+/gu, ' ')
      .replace(/[。.!！?？]+$/u, '')
      .trim();
    if (!normalized || PLACEHOLDER_LINE.test(normalized) || /^<[^<>]+>$/u.test(normalized)) return [];
    return [normalized];
  });
}

export function requirementFieldIssues(task: FlowTask): string[] {
  if (task.meta.format !== 'structured') return [];
  const missing: string[] = [];
  const current = /^###\s+业务范围\s*$/mu.test(task.requirement);
  const fields = current
    ? ['使用场景', '目标', '业务范围', '关键行为', '异常与边界', '验收条件']
    : ['目标', '范围', '验收条件'];
  for (const field of fields) {
    const lines = markdownMeaningfulLines(subSectionBody(task.requirement, field));
    const meaningful = field === '业务范围'
      ? lines.some(line => {
          const value = line.replace(/^(?:做|不做|假设与待确认)[:：]?\s*/u, '').trim();
          return value.length > 0 && !PLACEHOLDER_LINE.test(value) && !/^<[^<>]+>$/u.test(value);
        })
      : lines.length > 0;
    if (!meaningful) missing.push(field);
  }
  if (!task.criteria.length && !missing.includes('验收条件')) missing.push('验收条件');
  return missing;
}

export function designFieldIssues(task: FlowTask): { missing: string[]; tradeoffsMissing: boolean } {
  const structured = task.meta.format === 'structured' || /^###\s+(?:方案|失败处理|取舍|影响与风险|验证入口)\s*$/mu.test(task.design);
  if (!structured) return { missing: task.design.trim() ? [] : ['设计正文'], tradeoffsMissing: false };
  const current = /^###\s+(?:失败处理|验证入口)\s*$/mu.test(task.design);
  const missing: string[] = [];
  const required = current ? ['方案', '失败处理', '影响与风险', '验证入口'] : ['方案', '影响与风险'];
  for (const field of required) {
    if (!markdownMeaningfulLines(subSectionBody(task.design, field)).length) missing.push(field);
  }
  return { missing, tradeoffsMissing: !markdownMeaningfulLines(subSectionBody(task.design, '取舍')).length };
}

export function requirementsSubject(task: Pick<FlowTask, 'meta' | 'requirement' | 'criteria'>): string {
  return sha(JSON.stringify({
    type: task.meta.type, size: task.meta.size, scope: task.meta.scope,
    requirement: normalizeLine(task.requirement), criteria: task.criteria.map(item => [item.id, normalizeLine(item.text)]),
  }));
}

function confirmationBody(value: string): string {
  return value.replace(/\r\n?/gu, '\n').trim();
}

export function designSubject(task: Pick<FlowTask, 'meta' | 'requirement' | 'criteria' | 'design'>): string {
  return sha(JSON.stringify({ requirements: requirementsSubject(task), design: confirmationBody(task.design) }));
}

export function latestVerification(task: Pick<FlowTask, 'verifications'>, criterion: string): FlowVerification | undefined {
  return [...task.verifications].reverse().find(item => item.criterion === criterion && !item.expectFail);
}

export function retryStops(task: Pick<FlowTask, 'verifications'>): RetryStop[] {
  const states = new Map<string, { target: string; failures: number; runs: string[]; tests: string[] }>();
  for (const run of task.verifications) {
    if (run.expectFail) continue;
    const keys = [
      { key: `AC:${run.criterion}`, target: run.criterion },
      ...run.cases.map(id => ({ key: `CASE:${id}`, target: id })),
    ];
    for (const item of keys) {
      const state = states.get(item.key) ?? { target: item.target, failures: 0, runs: [], tests: [] };
      if (run.result === 'passed' && run.evidence === 'verified') {
        state.failures = 0;
        state.runs = [];
        state.tests = [];
      } else if (run.result === 'failed') {
        state.failures += 1;
        state.runs.push(run.id);
        if (!state.tests.includes(run.test)) state.tests.push(run.test);
      }
      states.set(item.key, state);
    }
  }
  return [...states.entries()].filter(([, state]) => state.failures >= 2).map(([key, state]) => ({ key, ...state }));
}

export function retryStopMessage(stop: RetryStop): string {
  return `FLOW-05：${stop.target} 已连续 ${stop.failures} 次验证失败（${stop.runs.join(', ')}），中间没有成功核实。停止自动重试；请报告现象、已尝试方法、证据和 2～3 个可选方案，等待用户决定。`;
}

export function deliverySubject(task: FlowTask, commit: string): string {
  return sha(JSON.stringify({
    requirements: requirementsSubject(task), design: task.design.trim() ? designSubject(task) : null,
    commit, criteria: task.criteria.map(item => {
      const run = latestVerification(task, item.id);
      return [item.id, run ? { test: run.test, cases: run.cases, command: run.command, result: run.result, tree: run.tree } : null];
    }),
  }));
}

export function expectedSubject(task: FlowTask, gate: FlowGate, commit: string): string {
  if (gate === 'requirements') return requirementsSubject(task);
  if (gate === 'design') return designSubject(task);
  return deliverySubject(task, commit);
}

/** Task records live in the task worktree while open; after close they may sit on primary. */
export async function discoverTaskIds(primary: string): Promise<string[]> {
  const ids = new Set<string>();
  try {
    for (const entry of await readdir(path.join(primary, TASK_DIRECTORY), { withFileTypes: true })) {
      if (entry.isDirectory()) ids.add(entry.name);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  try {
    for (const entry of await readdir(path.join(primary, '.tiller/local'), { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const id = entry.name;
      for (const rel of [
        `.tiller/local/${id}/worktrees/${TASK_DIRECTORY}/${id}/${TASK_FILE}`,
        `.tiller/local/${id}/worktrees/management/${TASK_DIRECTORY}/${id}/${TASK_FILE}`,
      ]) {
        if (await readTextIfExists(primary, rel) !== null) { ids.add(id); break; }
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return [...ids].sort((a, b) => a.localeCompare(b));
}
