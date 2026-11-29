import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeBranchSlug } from './branch-conventions.js';
import { readProjectMetadata } from './core.js';
import { fail } from './errors.js';
import { applyChanges, assertSafePath, inspectSafePaths, readTextIfExists, validateRelativePath } from './files.js';
import { stageRequired } from './flow-stages.js';
import { resolveProjectRoot, resolveTaskCheckout } from './project-root.js';
import { validateTaskId } from './task-id.js';
import {
  taskLocalRoot, taskManagementWorktreePath, taskRecoveryRecordPath, taskRecoveryStatePath,
} from './task-worktrees.js';
import {
  CODE_TYPES, COMPLEXITIES, CONFIRMATION_GATES, CONFIRMATION_OBJECTS, DEFAULT_TYPE, EFFORT_SOURCES, FLOW_STAGES,
  HISTORICAL_TASK_DIRECTORY, RESULTS, SPEC_SYNC_CODE_TYPES, STABLE_REQUIREMENT_PREFIX, STAGE_IDS, STAGE_STATUSES,
  STATE_VERSION, TASK_DIRECTORY, TASK_FILE, TASK_STATE_FILE, TYPES,
  type EffortSource, type FlowClosure, type FlowConfirmation, type FlowCriterion, type FlowGate, type FlowMeta,
  type FlowResult, type FlowReview, type FlowReviewFinding, type FlowSize, type FlowStage, type FlowTask,
  type FlowType, type FlowVerification, type RetryStop, type StageEvidence, type StageId, type StageStatus,
  type TaskComplexity, type TaskEffort, type TaskSpecSync, type TaskSpecSyncExemption, type TaskStage,
  type TaskStageRecord, type TaskState, type TaskTiming,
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

export function taskStatePath(id: string): string {
  return `${TASK_DIRECTORY}/${id}/${TASK_STATE_FILE}`;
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

export function codeType(meta: Pick<FlowMeta, 'type'>): boolean {
  return CODE_TYPES.has(meta.type);
}

export function requiresDesign(task: Pick<FlowTask, 'stages'>): boolean {
  return stageRequired(task, 'design');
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

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseIsoTimestamp(value: unknown, label: string): string {
  const parsed = text(value, label, 64);
  if (!Number.isFinite(Date.parse(parsed))) fail('INVALID_FLOW_TASK', `任务状态 ${label} 无效。`);
  return parsed;
}

function parseStageEvidence(raw: unknown): StageEvidence | undefined {
  if (raw === undefined) return undefined;
  if (!isObjectRecord(raw)) fail('INVALID_FLOW_TASK', '任务环节 evidence 格式无效。');
  const evidence: StageEvidence = {};
  if (raw.by !== undefined) evidence.by = text(raw.by, '环节确认人', 200);
  if (raw.commit !== undefined) {
    if (typeof raw.commit !== 'string' || !validCommit(raw.commit)) fail('INVALID_FLOW_TASK', '任务环节 commit 无效。');
    evidence.commit = raw.commit;
  }
  if (raw.subject !== undefined) {
    if (typeof raw.subject !== 'string' || !/^[a-f0-9]{64}$/u.test(raw.subject)) fail('INVALID_FLOW_TASK', '任务环节 subject 摘要无效。');
    evidence.subject = raw.subject;
  }
  if (raw.tree !== undefined) {
    if (typeof raw.tree !== 'string' || !/^[a-f0-9]{64}$/u.test(raw.tree)) fail('INVALID_FLOW_TASK', '任务环节 tree 摘要无效。');
    evidence.tree = raw.tree;
  }
  for (const key of ['runs', 'coveredCriteria', 'totalCriteria', 'openBlockers'] as const) {
    if (raw[key] !== undefined) {
      if (typeof raw[key] !== 'number' || !Number.isInteger(raw[key]) || (raw[key] as number) < 0) {
        fail('INVALID_FLOW_TASK', `任务环节 ${key} 必须是非负整数。`);
      }
      evidence[key] = raw[key] as number;
    }
  }
  if (raw.baseline !== undefined) {
    if (typeof raw.baseline !== 'string' || !validCommit(raw.baseline)) fail('INVALID_FLOW_TASK', '任务环节 baseline 提交无效。');
    evidence.baseline = raw.baseline;
  }
  return Object.keys(evidence).length ? evidence : undefined;
}

function parseStages(raw: unknown): TaskStageRecord[] {
  if (!Array.isArray(raw) || !raw.length) fail('INVALID_FLOW_TASK', '任务状态缺少 stages 环节清单。');
  const seen = new Set<string>();
  const stages: TaskStageRecord[] = [];
  for (const item of raw) {
    if (!isObjectRecord(item)) fail('INVALID_FLOW_TASK', '任务环节条目格式无效。');
    const id = item.id;
    if (typeof id !== 'string' || !STAGE_IDS.includes(id as StageId)) fail('INVALID_FLOW_TASK', `未知任务环节：${String(id)}`);
    if (seen.has(id)) fail('INVALID_FLOW_TASK', `任务环节重复：${id}`);
    seen.add(id);
    const name = text(item.name, '环节名称', 100);
    if (typeof item.required !== 'boolean') fail('INVALID_FLOW_TASK', `任务环节 ${id} 缺少 required 布尔值。`);
    const status = item.status;
    if (typeof status !== 'string' || !STAGE_STATUSES.includes(status as StageStatus)) {
      fail('INVALID_FLOW_TASK', `任务环节 ${id} 状态无效：${String(status)}`);
    }
    if (typeof item.attempts !== 'number' || !Number.isInteger(item.attempts) || item.attempts < 0) {
      fail('INVALID_FLOW_TASK', `任务环节 ${id} attempts 必须是非负整数。`);
    }
    const updatedAt = item.updatedAt === undefined ? undefined : parseIsoTimestamp(item.updatedAt, `${id}.updatedAt`);
    const completedAt = item.completedAt === undefined ? undefined : parseIsoTimestamp(item.completedAt, `${id}.completedAt`);
    const summary = typeof item.summary === 'string' ? normalizeLine(item.summary) : '';
    const evidence = parseStageEvidence(item.evidence);
    stages.push({
      id: id as StageId,
      name,
      required: item.required,
      status: status as StageStatus,
      attempts: item.attempts,
      ...(updatedAt ? { updatedAt } : {}),
      ...(completedAt ? { completedAt } : {}),
      summary,
      ...(evidence ? { evidence } : {}),
    });
  }
  return stages;
}

function parseConfirmationsArray(raw: unknown): FlowConfirmation[] {
  if (!Array.isArray(raw)) fail('INVALID_FLOW_TASK', '任务状态 confirmations 必须是数组。');
  const result: FlowConfirmation[] = [];
  for (const item of raw) {
    if (!isObjectRecord(item)) fail('INVALID_FLOW_TASK', '确认记录格式无效。');
    const { gate, object, quote, by, commit, subject, at } = item;
    if (typeof gate !== 'string' || !CONFIRMATION_GATES.includes(gate as FlowGate)
      || typeof object !== 'string' || object !== CONFIRMATION_OBJECTS[gate as FlowGate]
      || typeof quote !== 'string'
      || typeof by !== 'string' || !normalizeLine(by)
      || typeof commit !== 'string' || !validCommit(commit)
      || typeof subject !== 'string' || !/^[a-f0-9]{64}$/u.test(subject)
      || typeof at !== 'string' || !Number.isFinite(Date.parse(at))) {
      fail('INVALID_FLOW_TASK', '任务状态确认记录字段无效。');
    }
    result.push({
      gate: gate as FlowGate, object, quote: normalizeLine(quote), by: normalizeLine(by), commit, subject, at,
    });
  }
  return result;
}

function parseVerificationsArray(raw: unknown): FlowVerification[] {
  if (!Array.isArray(raw)) fail('INVALID_FLOW_TASK', '任务状态 verifications 必须是数组。');
  const result: FlowVerification[] = [];
  for (const item of raw) {
    if (!isObjectRecord(item)) fail('INVALID_FLOW_TASK', '验证记录格式无效。');
    const { id, criterion, test, command, result: outcome, cases, exitCode, commit, at, tree, source, evidence, reason, expectFail, baseline, log, durationMs } = item;
    if (typeof id !== 'string' || !/^run-\d+$/u.test(id)
      || typeof criterion !== 'string' || !/^AC-\d+$/u.test(criterion)
      || typeof test !== 'string' || !test.trim()
      || typeof command !== 'string' || !command.trim() || command.length > 4000
      || typeof outcome !== 'string' || !RESULTS.includes(outcome as FlowResult)
      || !Array.isArray(cases) || cases.some(entry => typeof entry !== 'string' || !/^CASE-\d+$/u.test(entry))
      || !(exitCode === null || (typeof exitCode === 'number' && Number.isInteger(exitCode)))
      || typeof commit !== 'string' || !validCommit(commit)
      || typeof at !== 'string' || !Number.isFinite(Date.parse(at))
      || typeof tree !== 'string' || !/^[a-f0-9]{64}$/u.test(tree)
      || (source !== 'executed' && source !== 'reported')
      || (evidence !== 'verified' && evidence !== 'unverified' && evidence !== 'not-run')) {
      fail('INVALID_FLOW_TASK', '任务状态验证记录字段无效。');
    }
    if (reason !== undefined && typeof reason !== 'string') fail('INVALID_FLOW_TASK', '验证记录 reason 无效。');
    if (expectFail !== undefined && typeof expectFail !== 'boolean') fail('INVALID_FLOW_TASK', '验证记录 expectFail 无效。');
    if (baseline !== undefined && (typeof baseline !== 'string' || !validCommit(baseline))) fail('INVALID_FLOW_TASK', '验证记录 baseline 无效。');
    if (log !== undefined && typeof log !== 'string') fail('INVALID_FLOW_TASK', '验证记录 log 路径无效。');
    if (durationMs !== undefined && (typeof durationMs !== 'number' || !Number.isInteger(durationMs) || durationMs < 0)) {
      fail('INVALID_FLOW_TASK', '验证记录 durationMs 必须是非负整数。');
    }
    result.push({
      id, criterion, test, command, result: outcome as FlowResult, cases: cases as string[],
      exitCode: exitCode as number | null, commit, at, tree, source, evidence,
      ...(reason ? { reason } : {}), ...(expectFail ? { expectFail } : {}),
      ...(baseline ? { baseline } : {}), ...(log ? { log } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    });
  }
  return result;
}

function parseReviewValue(raw: unknown): FlowReview | null {
  if (raw === null || raw === undefined) return null;
  if (!isObjectRecord(raw)) fail('INVALID_FLOW_TASK', '任务状态 review 格式无效。');
  const by = text(raw.by, '评审人', 200);
  const at = parseIsoTimestamp(raw.at, 'review.at');
  if (!Array.isArray(raw.findings)) fail('INVALID_FLOW_TASK', '任务状态 review.findings 必须是数组。');
  const findings: FlowReviewFinding[] = [];
  for (const item of raw.findings) {
    if (!isObjectRecord(item)) fail('INVALID_FLOW_TASK', '评审发现格式无效。');
    const id = text(item.id, '评审发现编号', 32);
    const findingText = text(item.text, '评审发现内容', 4000);
    if (typeof item.blocking !== 'boolean' || typeof item.resolved !== 'boolean') {
      fail('INVALID_FLOW_TASK', `评审发现 ${id} 缺少 blocking/resolved 布尔值。`);
    }
    const itemBy = text(item.by, '评审发现记录人', 200);
    const itemAt = parseIsoTimestamp(item.at, `${id}.at`);
    const resolvedBy = item.resolvedBy === undefined ? undefined : text(item.resolvedBy, '解决人', 200);
    const resolvedAt = item.resolvedAt === undefined ? undefined : parseIsoTimestamp(item.resolvedAt, `${id}.resolvedAt`);
    findings.push({
      id, text: findingText, blocking: item.blocking, resolved: item.resolved, by: itemBy, at: itemAt,
      ...(resolvedBy ? { resolvedBy } : {}), ...(resolvedAt ? { resolvedAt } : {}),
    });
  }
  return { by, at, findings };
}

function parseTaskTiming(raw: unknown): TaskTiming | undefined {
  if (raw === undefined) return undefined;
  if (!isObjectRecord(raw)) fail('INVALID_FLOW_TASK', '任务状态 timing 格式无效。');
  if (raw.mode !== 'estimated') fail('INVALID_FLOW_TASK', '任务状态 timing.mode 无效。');
  const intField = (key: string, min = 0): number => {
    const value = raw[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min) {
      fail('INVALID_FLOW_TASK', `任务状态 timing.${key} 必须是 >= ${min} 的整数。`);
    }
    return value;
  };
  const idleGapMs = intField('idleGapMs', 1000);
  const wallClockMs = intField('wallClockMs', 0);
  const activeMs = intField('activeMs', 0);
  const verifyMs = intField('verifyMs', 0);
  const humanWaitMs = intField('humanWaitMs', 0);
  const idleMs = intField('idleMs', 0);
  const samples = intField('samples', 0);
  if (!isObjectRecord(raw.byStage)) fail('INVALID_FLOW_TASK', '任务状态 timing.byStage 必须是对象。');
  const byStage: Partial<Record<StageId, number>> = {};
  for (const [key, value] of Object.entries(raw.byStage)) {
    if (!STAGE_IDS.includes(key as StageId)) fail('INVALID_FLOW_TASK', `任务状态 timing.byStage 包含未知环节：${key}`);
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
      fail('INVALID_FLOW_TASK', `任务状态 timing.byStage.${key} 必须是非负整数。`);
    }
    byStage[key as StageId] = value;
  }
  return { mode: 'estimated', idleGapMs, wallClockMs, activeMs, verifyMs, humanWaitMs, idleMs, byStage, samples };
}

function parseTaskEffort(raw: unknown): TaskEffort | undefined {
  if (raw === undefined) return undefined;
  if (!isObjectRecord(raw)) fail('INVALID_FLOW_TASK', '任务状态 effort 格式无效。');
  const intField = (key: string): number => {
    const value = raw[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
      fail('INVALID_FLOW_TASK', `任务状态 effort.${key} 必须是正整数毫秒。`);
    }
    return value;
  };
  const humanEstimateMs = intField('humanEstimateMs');
  const formulaMs = intField('formulaMs');
  if (typeof raw.source !== 'string' || !EFFORT_SOURCES.includes(raw.source as EffortSource)) {
    fail('INVALID_FLOW_TASK', '任务状态 effort.source 无效。');
  }
  if (typeof raw.complexity !== 'string' || !COMPLEXITIES.includes(raw.complexity as TaskComplexity)) {
    fail('INVALID_FLOW_TASK', '任务状态 effort.complexity 无效。');
  }
  if (raw.complexitySource !== 'auto' && raw.complexitySource !== 'manual') {
    fail('INVALID_FLOW_TASK', '任务状态 effort.complexitySource 无效。');
  }
  const by = raw.by === undefined ? undefined : text(raw.by, '工时评估人', 200);
  const basis = text(raw.basis, '工时估算依据', 1000);
  const updatedAt = parseIsoTimestamp(raw.updatedAt, 'effort.updatedAt');
  return {
    humanEstimateMs,
    formulaMs,
    source: raw.source as EffortSource,
    complexity: raw.complexity as TaskComplexity,
    complexitySource: raw.complexitySource,
    ...(by ? { by } : {}),
    basis,
    updatedAt,
  };
}

function parseClosuresArray(raw: unknown): FlowClosure[] {
  if (!Array.isArray(raw)) fail('INVALID_FLOW_TASK', '任务状态 closures 必须是数组。');
  const result: FlowClosure[] = [];
  for (const item of raw) {
    if (!isObjectRecord(item)) fail('INVALID_FLOW_TASK', '关闭/重开记录格式无效。');
    const action = item.action;
    if (action !== 'close' && action !== 'reopen') fail('INVALID_FLOW_TASK', '关闭记录 action 无效。');
    const reason = text(item.reason, '关闭/重开原因', 4000);
    const at = parseIsoTimestamp(item.at, 'closure.at');
    const status = item.status;
    if (status !== undefined && status !== 'closed' && status !== 'abandoned') {
      fail('INVALID_FLOW_TASK', '关闭记录 status 无效。');
    }
    result.push({
      action, reason, at, ...(status ? { status } : {}),
    });
  }
  return result;
}

export function parseTaskState(rawContent: string, id: string): TaskState {
  let raw: unknown;
  try { raw = JSON.parse(rawContent); } catch { fail('INVALID_FLOW_TASK', `任务 ${id} 的 state.json 不是有效 JSON。`); }
  if (!isObjectRecord(raw)) fail('INVALID_FLOW_TASK', `任务 ${id} 的 state.json 格式无效。`);
  for (const key of ['version', 'id', 'title', 'type', 'size', 'stage', 'stageReason', 'createdAt', 'updatedAt', 'base', 'scope', 'stages']) {
    if (!Object.hasOwn(raw, key)) fail('INVALID_FLOW_TASK', `任务 state.json 缺少 ${key}。`);
  }
  if (raw.version !== STATE_VERSION || raw.id !== id) {
    fail('INVALID_FLOW_TASK', `任务 state.json 版本或编号不匹配（期望 version=${STATE_VERSION}, id=${id}）。`);
  }
  const title = text(raw.title, '标题', 200);
  const type = flowType(String(raw.type));
  const size = flowSize(String(raw.size));
  const stage = raw.stage;
  if (typeof stage !== 'string' || !FLOW_STAGES.includes(stage as FlowStage)) {
    fail('INVALID_FLOW_TASK', `任务状态 stage 无效：${String(stage)}`);
  }
  const stageReason = typeof raw.stageReason === 'string' ? normalizeLine(raw.stageReason) : '';
  const createdAt = parseIsoTimestamp(raw.createdAt, 'createdAt');
  const updatedAt = parseIsoTimestamp(raw.updatedAt, 'updatedAt');
  const base = text(raw.base, '基线提交', 64);
  if (!validCommit(base)) fail('INVALID_FLOW_TASK', '任务基线提交无效。');
  if (!Array.isArray(raw.scope) || !raw.scope.length || raw.scope.some(entry => typeof entry !== 'string')) {
    fail('INVALID_FLOW_TASK', '任务范围无效。');
  }
  const scope = scopeValues(raw.scope as string[]);
  if (raw.format !== undefined && raw.format !== 'structured') {
    fail('INVALID_FLOW_TASK', '任务记录格式标记无效。');
  }
  let plan: string | undefined;
  let item: string | undefined;
  if (raw.plan !== undefined || raw.item !== undefined) {
    if (typeof raw.plan !== 'string' || typeof raw.item !== 'string') fail('INVALID_FLOW_TASK', '规划归属必须同时包含 plan 和 item。');
    validateTaskId(raw.plan);
    if (!/^[A-Za-z][A-Za-z0-9._-]{0,39}$/u.test(raw.item)) fail('INVALID_FLOW_TASK', '规划条目编号无效。');
    plan = raw.plan; item = raw.item;
  }
  let slug: string | undefined;
  if (raw.slug !== undefined) {
    if (typeof raw.slug !== 'string' || !normalizeBranchSlug(raw.slug)) fail('INVALID_FLOW_TASK', '任务英文标识无效。');
    slug = normalizeBranchSlug(raw.slug)!;
  }
  let summary: string | undefined;
  if (raw.summary !== undefined) summary = text(raw.summary, '任务摘要', 200);
  let requirementFile: string | undefined;
  if (raw.requirementFile !== undefined) {
    if (typeof raw.requirementFile !== 'string') fail('INVALID_FLOW_TASK', '需求文件路径无效。');
    validateRelativePath(raw.requirementFile);
    requirementFile = raw.requirementFile;
  }
  const specSync = parseTaskSpecSync(raw.specSync);
  const stages = parseStages(raw.stages);
  const timing = parseTaskTiming(raw.timing);
  const effort = parseTaskEffort(raw.effort);
  const confirmations = parseConfirmationsArray(raw.confirmations ?? []);
  const verifications = parseVerificationsArray(raw.verifications ?? []);
  const review = parseReviewValue(raw.review);
  const closures = parseClosuresArray(raw.closures ?? []);

  return {
    version: STATE_VERSION,
    id,
    title,
    type,
    size,
    stage: stage as FlowStage,
    stageReason,
    createdAt,
    updatedAt,
    base,
    scope,
    format: 'structured',
    ...(plan && item ? { plan, item } : {}),
    ...(slug ? { slug } : {}),
    ...(summary ? { summary } : {}),
    ...(requirementFile ? { requirementFile } : {}),
    ...(specSync ? { specSync } : {}),
    stages,
    ...(timing ? { timing } : {}),
    ...(effort ? { effort } : {}),
    confirmations,
    verifications,
    review,
    closures,
  };
}

function parseTaskSpecSyncExemption(raw: unknown, label: string): TaskSpecSyncExemption {
  if (!isObjectRecord(raw) || raw.exempt !== true) {
    fail('INVALID_FLOW_TASK', `任务状态 specSync.${label} 格式无效。`);
  }
  const reason = safeInput(text(raw.reason, `specSync.${label}.reason`, 400), `specSync.${label}.reason`);
  return { exempt: true, reason };
}

function parseTaskSpecSync(raw: unknown): TaskSpecSync | undefined {
  if (raw === undefined) return undefined;
  if (!isObjectRecord(raw)) fail('INVALID_FLOW_TASK', '任务状态 specSync 格式无效。');
  const requirements = raw.requirements === undefined ? undefined : parseTaskSpecSyncExemption(raw.requirements, 'requirements');
  const design = raw.design === undefined ? undefined : parseTaskSpecSyncExemption(raw.design, 'design');
  return normalizeSpecSync({ ...(requirements ? { requirements } : {}), ...(design ? { design } : {}) });
}

export function normalizeSpecSync(value?: TaskSpecSync): TaskSpecSync | undefined {
  if (!value) return undefined;
  const next: TaskSpecSync = {
    ...(value.requirements ? { requirements: value.requirements } : {}),
    ...(value.design ? { design: value.design } : {}),
  };
  return Object.keys(next).length ? next : undefined;
}

export function parseSpecExemptionInput(
  exempt: boolean | undefined,
  reason: string | undefined,
  flagName: string,
  reasonName: string,
  label: string,
): TaskSpecSyncExemption | undefined {
  if (exempt) {
    if (reason === undefined) fail('INVALID_FLOW_INPUT', `使用 ${flagName} 时必须同时提供 ${reasonName} "<理由>"。`);
    return { exempt: true, reason: safeInput(text(reason, label, 400), label) };
  }
  if (reason !== undefined) fail('INVALID_FLOW_INPUT', `${reasonName} 必须与 ${flagName} 配合使用。`);
  return undefined;
}

export function specSyncCodeType(meta: Pick<FlowMeta, 'type'>): boolean {
  return SPEC_SYNC_CODE_TYPES.has(meta.type);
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function contentMentionsTopicFile(content: string, filename: string, fullPath: string): boolean {
  if (content.includes(fullPath)) return true;
  const matcher = new RegExp(`(?:^|[\\s(\`"'\\[/])${escapeRegExp(filename)}(?:$|[\\s)\`"'\\]#,，。；;:：])`, 'mu');
  return matcher.test(content);
}

export function specRequirementSyncIssue(task: Pick<FlowTask, 'meta' | 'requirement' | 'design'>): string | null {
  if (!specSyncCodeType(task.meta)) return null;
  const references = referencedSpecPaths(task);
  const exempt = task.meta.specSync?.requirements;
  if (!references.length && !exempt) {
    return '代码任务缺少全局需求规格关联或豁免声明：请先在任务 worktree 中新建/补充 `.tiller/specs/...` 并在需求中通过“需求来源”引用（新模块请先建 `.tiller/specs/modules/<模块>/requirements.md`），或在 `confirm requirements` 时使用 `--no-spec-change --spec-reason "<理由>"` 显式说明不改需求 specs 的理由。';
  }
  if (references.length && exempt) {
    return `任务同时引用了全局 specs（${references.map(item => `\`${item}\``).join('、')}）与需求规格豁免声明；请保留真实规格关联或移除冲突声明后重新确认。`;
  }
  return null;
}

export async function specTopicLinkIssues(
  root: string,
  task: Pick<FlowTask, 'meta' | 'requirement' | 'design'>,
): Promise<string[]> {
  const references = referencedSpecPaths(task);
  const requirementRefs = new Set(referencedSpecPaths({ meta: task.meta, requirement: task.requirement, design: '' }));
  const issues: string[] = [];
  for (const relative of references) {
    const match = /^\.tiller\/specs\/modules\/([^/]+)\/([^/]+\.md)$/u.exec(relative);
    if (!match) continue;
    const [, module, filename] = match;
    if (filename === 'requirements.md' || filename === 'design.md') continue;
    const designOnlyTopic = !requirementRefs.has(relative) && filename!.endsWith('-design.md');
    const mainRelative = `.tiller/specs/modules/${module}/${designOnlyTopic ? 'design.md' : 'requirements.md'}`;
    const mainLabel = designOnlyTopic ? '模块主设计' : '模块主需求';
    const content = await readTextIfExists(root, mainRelative);
    if (content === null) {
      issues.push(`模块专题规格 \`${relative}\` 缺少${mainLabel}入口 \`${mainRelative}\``);
      continue;
    }
    if (!contentMentionsTopicFile(content, filename!, relative)) {
      issues.push(`模块专题规格 \`${relative}\` 未在${mainLabel} \`${mainRelative}\` 中挂链（需包含 \`${filename}\` 引用与摘要）`);
    }
  }
  return [...new Set(issues)];
}

export function specTopicUnlinkedMessage(issues: string[]): string {
  return `专题规格未挂链：${issues.join('；')}。请先在对应模块主文件中补充摘要与指向该专题文件的链接，再重新确认或自检。`;
}

export function designSyncTargetModules(task: Pick<FlowTask, 'meta' | 'requirement' | 'design'>): string[] {
  const modules = new Set<string>();
  for (const relative of referencedSpecPaths(task)) {
    const match = /^\.tiller\/specs\/modules\/([^/]+)\//u.exec(relative);
    if (match) modules.add(match[1]!);
  }
  return [...modules].sort();
}

export async function designSyncIssues(
  root: string,
  task: Pick<FlowTask, 'meta' | 'requirement' | 'design'>,
  changed: string[] | null,
): Promise<{ issues: string[]; warnings: string[]; targets: string[] }> {
  if (!specSyncCodeType(task.meta) || task.meta.size !== 'standard') {
    return { issues: [], warnings: [], targets: [] };
  }
  if (task.meta.specSync?.design) {
    return { issues: [], warnings: [], targets: [] };
  }
  const modules = designSyncTargetModules(task);
  const warnings: string[] = [];
  if (changed === null) {
    warnings.push('未检测到可用 Git 基线，模块设计同步检查已降级为校验设计文件存在且非空壳。');
  }
  if (modules.length) {
    const targets = modules.map(module => `.tiller/specs/modules/${module}/design.md`);
    const issues: string[] = [];
    for (const relative of targets) {
      const content = await readTextIfExists(root, relative);
      if (content === null) {
        issues.push(`缺少模块主设计 \`${relative}\``);
        continue;
      }
      if (markdownMeaningfulLines(content).length === 0) {
        issues.push(`模块主设计 \`${relative}\` 仅有标题或占位，缺少可执行设计`);
        continue;
      }
      if (changed !== null && !changed.includes(relative)) {
        issues.push(`模块主设计 \`${relative}\` 相对任务基线尚未同步更新`);
      }
    }
    return { issues, warnings, targets };
  }
  const candidates = changed === null
    ? ['.tiller/specs/design.md']
    : [
        ...changed.filter(relative => /^\.tiller\/specs\/modules\/[^/]+\/design\.md$/u.test(relative)),
        ...(changed.includes('.tiller/specs/design.md') ? ['.tiller/specs/design.md'] : []),
      ];
  for (const relative of candidates) {
    const content = await readTextIfExists(root, relative);
    if (content !== null && markdownMeaningfulLines(content).length > 0) {
      return { issues: [], warnings, targets: [relative] };
    }
  }
  const fallback = '.tiller/specs/design.md';
  const fallbackContent = await readTextIfExists(root, fallback);
  const issue = fallbackContent === null
    ? `缺少顶层设计 \`${fallback}\` 或对应模块主设计`
    : markdownMeaningfulLines(fallbackContent).length === 0
      ? `顶层设计 \`${fallback}\` 仅有标题或占位，缺少可执行设计`
      : `顶层设计 \`${fallback}\`（及各模块主设计）相对任务基线尚未同步更新`;
  return { issues: [issue], warnings, targets: [fallback] };
}

export function designSyncRequiredMessage(issues: string[], targets: string[]): string {
  const hint = targets.length ? targets.map(item => `\`${item}\``).join('、') : '对应模块主 `design.md`';
  return `模块设计未同步：${issues.join('；')}。请先更新 ${hint}（若另建专题设计请同步在主设计补挂摘要与链接），或在 \`confirm design\` 时使用 \`--no-design-sync --design-reason "<理由>"\` 显式说明不改模块设计的理由。`;
}

export function parseTask(
  content: string,
  stateContent: string,
  id: string,
  relative = taskPath(id),
  stateRelative = taskStatePath(id),
): FlowTask {
  const state = parseTaskState(stateContent, id);
  const title = markdownLines(content).map(line => /^#\s+(.+)$/u.exec(line)?.[1]?.trim()).find(Boolean);
  if (!title) fail('INVALID_FLOW_TASK', '任务记录缺少标题。');
  const requirement = sectionBody(content, '需求');
  if (!requirement) fail('INVALID_FLOW_TASK', '任务记录缺少“## 需求”正文。');
  const meta: FlowMeta = {
    version: STATE_VERSION,
    id: state.id,
    type: state.type,
    size: state.size,
    created: state.createdAt,
    base: state.base,
    scope: state.scope,
    preExisting: {},
    format: state.format,
    ...(state.plan && state.item ? { plan: state.plan, item: state.item } : {}),
    ...(state.slug ? { slug: state.slug } : {}),
    ...(state.summary ? { summary: state.summary } : {}),
    ...(state.requirementFile ? { requirementFile: state.requirementFile } : {}),
    ...(state.specSync ? { specSync: state.specSync } : {}),
  };
  return {
    meta,
    title,
    requirement,
    design: sectionBody(content, '设计'),
    criteria: parseCriteria(content, requirement),
    stages: state.stages,
    ...(state.timing ? { timing: state.timing } : {}),
    ...(state.effort ? { effort: state.effort } : {}),
    confirmations: state.confirmations,
    verifications: state.verifications,
    closures: state.closures,
    review: state.review,
    updatedAt: state.updatedAt,
    snapshotStage: state.stage,
    snapshotStageReason: state.stageReason,
    content,
    path: relative,
    stateContent,
    statePath: stateRelative,
  };
}

export async function readTaskStateIfPresent(root: string, id: string): Promise<TaskState | null> {
  const raw = await readTextIfExists(root, taskStatePath(id));
  if (raw === null) return null;
  return parseTaskState(raw, id);
}

export async function readTask(root: string, id: string): Promise<FlowTask> {
  validateTaskId(id);
  const { primary, taskRoot } = await resolveTaskCheckout(root, id);
  await readProjectMetadata(taskRoot);
  const relative = taskPath(id);
  const stateRelative = taskStatePath(id);
  const content = await readTextIfExists(taskRoot, relative)
    ?? await readTextIfExists(primary, taskRecoveryRecordPath(id));
  const stateContent = await readTextIfExists(taskRoot, stateRelative)
    ?? await readTextIfExists(primary, taskRecoveryStatePath(id));
  if (content === null && stateContent === null) {
    fail('TASK_NOT_FOUND', `任务 ${id} 不存在；请先执行 start。`);
  }
  if (stateContent === null) {
    fail('LEGACY_TASK_UNSUPPORTED', `任务 ${id} 缺少 ${TASK_STATE_FILE}；旧版注释任务格式已不再支持，请使用当前版本重新创建任务。`);
  }
  if (content === null) {
    fail('INVALID_FLOW_TASK', `任务 ${id} 缺少 ${TASK_FILE} 正文。`);
  }
  const task = parseTask(content, stateContent, id, relative, stateRelative);
  // Sidecars live under primary `.tiller/local/<id>/`, not inside the worktree checkout.
  const sidecar = await readPreExisting(primary, id);
  task.meta = { ...task.meta, preExisting: { ...task.meta.preExisting, ...sidecar.values } };
  if (sidecar.issue) task.preExistingIssue = sidecar.issue;
  return task;
}

/** Render pure human-readable `task.md`: only title, requirements and optional design (no HTML metadata comments). */
export function renderTaskDocument(task: Pick<FlowTask, 'title' | 'requirement' | 'design'>): string {
  const parts = [`# ${task.title}`, '## 需求', task.requirement.trim()];
  if (task.design.trim()) parts.push('## 设计', task.design.trim());
  return `${parts.join('\n\n').trimEnd()}\n`;
}

/** Render human-friendly formatted `state.json` with summary & stages up front for direct reading. */
export function renderTaskState(
  task: Pick<
    FlowTask,
    'meta' | 'title' | 'stages' | 'timing' | 'effort' | 'confirmations' | 'verifications' | 'review' | 'closures' | 'updatedAt' | 'snapshotStage' | 'snapshotStageReason'
  >,
): string {
  const state: TaskState = {
    version: STATE_VERSION,
    id: task.meta.id,
    title: task.title,
    type: task.meta.type,
    size: task.meta.size,
    stage: task.snapshotStage,
    stageReason: task.snapshotStageReason,
    createdAt: task.meta.created,
    updatedAt: task.updatedAt,
    base: task.meta.base,
    scope: task.meta.scope,
    format: 'structured',
    ...(task.meta.plan && task.meta.item ? { plan: task.meta.plan, item: task.meta.item } : {}),
    ...(task.meta.slug ? { slug: task.meta.slug } : {}),
    ...(task.meta.summary ? { summary: task.meta.summary } : {}),
    ...(task.meta.requirementFile ? { requirementFile: task.meta.requirementFile } : {}),
    ...(task.meta.specSync ? { specSync: task.meta.specSync } : {}),
    stages: task.stages,
    ...(task.timing ? { timing: task.timing } : {}),
    ...(task.effort ? { effort: task.effort } : {}),
    confirmations: task.confirmations,
    verifications: task.verifications,
    review: task.review,
    closures: task.closures,
  };
  return `${JSON.stringify(state, null, 2)}\n`;
}

/** Write ONLY `state.json` (never mutating `task.md`) and mirror to the management worktree or existing primary copy. */
export async function writeTaskState(
  root: string,
  id: string,
  before: string,
  after: string,
  preExisting?: Record<string, string>,
): Promise<void> {
  const primary = await resolveProjectRoot(root);
  if (preExisting) await writePreExisting(primary, id, preExisting);
  const relative = taskStatePath(id);
  if (before !== after) await applyChanges(root, [{ path: relative, before, after }]);
  const targets = new Set<string>();
  const management = await taskManagementWorktreePath(primary, id);
  if (management) targets.add(management);
  if (path.resolve(root) === path.resolve(primary)) targets.add(primary);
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
    ...(task.meta.specSync?.requirements ? { specSyncRequirements: task.meta.specSync.requirements } : {}),
  }));
}

function confirmationBody(value: string): string {
  return value.replace(/\r\n?/gu, '\n').trim();
}

export function designSubject(task: Pick<FlowTask, 'meta' | 'requirement' | 'criteria' | 'design'>): string {
  return sha(JSON.stringify({
    requirements: requirementsSubject(task),
    design: confirmationBody(task.design),
    ...(task.meta.specSync?.design ? { specSyncDesign: task.meta.specSync.design } : {}),
  }));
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
    requirements: requirementsSubject(task),
    design: task.design.trim() ? designSubject(task) : null,
    commit,
    criteria: task.criteria.map(item => {
      const run = latestVerification(task, item.id);
      return [item.id, run ? { test: run.test, cases: run.cases, command: run.command, result: run.result, tree: run.tree } : null];
    }),
    review: task.review ? {
      by: task.review.by,
      at: task.review.at,
      findings: task.review.findings.map(item => ({ id: item.id, blocking: item.blocking, resolved: item.resolved })),
    } : null,
  }));
}

export function expectedSubject(task: FlowTask, gate: FlowGate, commit: string): string {
  if (gate === 'requirements') return requirementsSubject(task);
  if (gate === 'design') return designSubject(task);
  return deliverySubject(task, commit);
}

/** Discover task IDs backed by `state.json` on primary or active task worktrees (skips legacy comment-only directories). */
export async function discoverTaskIds(primary: string): Promise<string[]> {
  const ids = new Set<string>();
  try {
    for (const entry of await readdir(path.join(primary, TASK_DIRECTORY), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (await readTextIfExists(primary, taskStatePath(entry.name)) !== null) ids.add(entry.name);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  try {
    for (const entry of await readdir(path.join(primary, '.tiller/local'), { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const id = entry.name;
      for (const rel of [
        `.tiller/local/${id}/worktrees/${TASK_DIRECTORY}/${id}/${TASK_STATE_FILE}`,
        `.tiller/local/${id}/worktrees/management/${TASK_DIRECTORY}/${id}/${TASK_STATE_FILE}`,
      ]) {
        if (await readTextIfExists(primary, rel) !== null) { ids.add(id); break; }
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return [...ids].sort((a, b) => a.localeCompare(b));
}

/** Discover legacy task directories under `.tiller/task/` that have `task.md` but lack `state.json`. */
export async function discoverLegacyTaskIds(primary: string): Promise<string[]> {
  const ids = new Set<string>();
  try {
    for (const entry of await readdir(path.join(primary, TASK_DIRECTORY), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const hasState = await readTextIfExists(primary, taskStatePath(entry.name)) !== null;
      if (!hasState && await readTextIfExists(primary, taskPath(entry.name)) !== null) {
        ids.add(entry.name);
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return [...ids].sort((a, b) => a.localeCompare(b));
}
