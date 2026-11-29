import { appendFile, lstat, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fail } from './errors.js';
import { assertSafePath, readTextIfExists } from './files.js';
import { readGitStatus } from './flow-git.js';
type GitStatusSummary = Awaited<ReturnType<typeof readGitStatus>>;
import { runGit } from './git.js';
import { taskLocalRoot } from './task-worktrees.js';
import type { ProjectEffortConfig, ProjectMetadata } from './types.js';
import {
  COMPLEXITIES, STAGE_IDS,
  type FlowGate, type FlowSize, type FlowTask, type FlowType, type StageId, type TaskComplexity, type TaskEffort,
  type TaskTiming,
} from './flow-types.js';

export const DEFAULT_IDLE_GAP_MS = 10 * 60 * 1000;
export const DEFAULT_DAY_HOURS = 6;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const MAX_ESTIMATE_DAYS = 365;

export const DEFAULT_TYPE_MULTIPLIERS: Record<FlowType, number> = {
  feature: 1.0,
  improvement: 0.95,
  bugfix: 1.25,
  migration: 1.3,
  operations: 1.2,
  research: 1.1,
  analysis: 1.1,
  validation: 0.9,
  review: 0.9,
  requirements: 0.85,
  documentation: 0.85,
};

export const DEFAULT_COMPLEXITY_MULTIPLIERS: Record<TaskComplexity, number> = {
  low: 0.7,
  medium: 1.0,
  high: 1.8,
  'very-high': 2.8,
};

type ComplexityTable = Record<TaskComplexity, number>;

const STANDARD_CODE_ENG: ComplexityTable = { low: 0.75, medium: 1.5, high: 5, 'very-high': 12 };
const SMALL_CODE_ENG: ComplexityTable = { low: 0.2, medium: 0.5, high: 2, 'very-high': 6 };
const BUGFIX_ENG: ComplexityTable = { low: 0.25, medium: 1.5, high: 6, 'very-high': 14 };
const STANDARD_RESEARCH_ENG: ComplexityTable = { low: 2, medium: 6, high: 14, 'very-high': 24 };
const SMALL_RESEARCH_ENG: ComplexityTable = { low: 0.75, medium: 2, high: 5, 'very-high': 10 };
const STANDARD_MIGRATION_ENG: ComplexityTable = { low: 1.5, medium: 4, high: 18, 'very-high': 30 };
const SMALL_MIGRATION_ENG: ComplexityTable = { low: 0.5, medium: 1.5, high: 5, 'very-high': 12 };
const DOC_ENG: ComplexityTable = { low: 0.25, medium: 0.75, high: 2, 'very-high': 4 };

export function defaultEngineeringBaseHours(type: FlowType, size: FlowSize, complexity: TaskComplexity): number {
  if (type === 'bugfix') return BUGFIX_ENG[complexity];
  if (type === 'research' || type === 'analysis') {
    return (size === 'standard' ? STANDARD_RESEARCH_ENG : SMALL_RESEARCH_ENG)[complexity];
  }
  if (type === 'migration') {
    return (size === 'standard' ? STANDARD_MIGRATION_ENG : SMALL_MIGRATION_ENG)[complexity];
  }
  if (type === 'feature' || type === 'improvement' || type === 'operations') {
    return (size === 'standard' ? STANDARD_CODE_ENG : SMALL_CODE_ENG)[complexity];
  }
  return DOC_ENG[complexity];
}

export interface ActivityEvent {
  at: string;
  kind: 'start' | 'case-add' | 'confirm' | 'verify' | 'review' | 'accept' | 'reopen' | 'file-mtime';
  stage?: StageId;
  startedAt?: string;
  durationMs?: number;
}

export interface TaskDiffStats {
  gitAvailable: boolean;
  codeFiles: number;
  codeAdded: number;
  codeDeleted: number;
  testFiles: number;
  testAdded: number;
  testDeleted: number;
  docFiles: number;
  docAdded: number;
  docDeleted: number;
  totalFiles: number;
  modules: string[];
  repoCount: number;
}

export interface ComputeTimingInput {
  createdAt: string;
  endAt: string;
  idleGapMs?: number;
  workPoints: number[];
  verifyIntervals: [number, number][];
  gates: { gate: FlowGate; at: number }[];
  reopens: number[];
  stageAt: (timestampMs: number) => StageId;
}

export interface ComputeEffortInput {
  type: FlowType;
  size: FlowSize;
  criteriaCount: number;
  caseCount: number;
  hasDesign: boolean;
  hasReview: boolean;
  hasPerfOrSecCase?: boolean;
  hasScenarioCase?: boolean;
  diff: TaskDiffStats;
  config?: ProjectEffortConfig;
  explicitComplexity?: TaskComplexity;
  explicitEstimateMs?: number;
  explicitBy?: string;
  previous?: TaskEffort;
  now: string;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function createInitialTaskMetrics(options: {
  type: FlowType;
  size: FlowSize;
  base: string;
  created: string;
  criteriaCount: number;
  stages: FlowTask['stages'];
  metadata: ProjectMetadata;
  explicitComplexity?: TaskComplexity;
  explicitEstimateMs?: number;
  explicitBy?: string;
}): { timing: TaskTiming; effort: TaskEffort } {
  const { type, size, base, created, criteriaCount, stages, metadata } = options;
  const timing = computeTaskTiming({
    createdAt: created,
    endAt: created,
    idleGapMs: metadata.timing?.idleGapMs ?? DEFAULT_IDLE_GAP_MS,
    workPoints: [],
    verifyIntervals: [],
    gates: [],
    reopens: [],
    stageAt: stageResolverForTask({ stages, confirmations: [], review: null, verifications: [] }),
  });
  const effort = computeTaskEffort({
    type,
    size,
    criteriaCount,
    caseCount: 0,
    hasDesign: stages.some(entry => entry.id === 'design' && entry.required),
    hasReview: stages.some(entry => entry.id === 'review' && entry.required),
    diff: {
      gitAvailable: base !== 'no-git',
      codeFiles: 0, codeAdded: 0, codeDeleted: 0,
      testFiles: 0, testAdded: 0, testDeleted: 0,
      docFiles: 0, docAdded: 0, docDeleted: 0,
      totalFiles: 0, modules: [], repoCount: 1,
    },
    ...(metadata.effort ? { config: metadata.effort } : {}),
    ...(options.explicitComplexity ? { explicitComplexity: options.explicitComplexity } : {}),
    ...(options.explicitEstimateMs !== undefined ? { explicitEstimateMs: options.explicitEstimateMs } : {}),
    ...(options.explicitBy ? { explicitBy: options.explicitBy } : {}),
    now: created,
  });
  return { timing, effort };
}

export async function recordAndBuildTaskMetrics(options: {
  primaryRoot: string;
  taskRoot: string;
  metadata: ProjectMetadata;
  task: Pick<
    FlowTask,
    'meta' | 'design' | 'criteria' | 'stages' | 'confirmations' | 'verifications' | 'review' | 'closures' | 'updatedAt' | 'effort'
  >;
  now: string;
  event: ActivityEvent;
  snapshotDirty?: boolean;
  explicitComplexity?: TaskComplexity;
  explicitEstimateMs?: number;
  explicitBy?: string;
  refCommit?: string;
}): Promise<{ timing: TaskTiming; effort: TaskEffort }> {
  const dirty = options.snapshotDirty === false
    ? []
    : await snapshotDirtyFileMtimes(options.taskRoot, Date.parse(options.task.meta.created), Date.parse(options.now));
  await appendTaskActivity(options.primaryRoot, options.task.meta.id, [...dirty, options.event]);
  return buildTaskMetrics(options);
}

export function parseComplexityInput(raw: string): TaskComplexity {
  const normalized = raw.trim().toLowerCase();
  if (!COMPLEXITIES.includes(normalized as TaskComplexity)) {
    fail('INVALID_ARGUMENT', `--complexity 必须是：${COMPLEXITIES.join(', ')}。`);
  }
  return normalized as TaskComplexity;
}

export function parseEstimateInput(raw: string, dayHours = DEFAULT_DAY_HOURS): number {
  const value = raw.trim();
  const match = /^(\d+(?:\.\d+)?)\s*(m|min|h|hr|d|day)$/iu.exec(value);
  if (!match) {
    fail('INVALID_ARGUMENT', `--estimate 格式无效：${raw}；请使用如 30m、1.5h、2h、0.5d、1d。`);
  }
  const amount = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) {
    fail('INVALID_ARGUMENT', `--estimate 必须是正数：${raw}`);
  }
  const unitMs = unit === 'm' || unit === 'min'
    ? MINUTE_MS
    : unit === 'h' || unit === 'hr'
      ? HOUR_MS
      : dayHours * HOUR_MS;
  const result = Math.round(amount * unitMs);
  const maxMs = Math.round(MAX_ESTIMATE_DAYS * dayHours * HOUR_MS);
  if (result <= 0 || result > maxMs) {
    fail('INVALID_ARGUMENT', `--estimate 超出合理范围（最大 ${MAX_ESTIMATE_DAYS} 天）：${raw}`);
  }
  return result;
}

export function activityLogPath(id: string): string {
  return `${taskLocalRoot(id)}/activity.jsonl`;
}

export async function appendTaskActivity(primaryRoot: string, id: string, events: readonly ActivityEvent[]): Promise<void> {
  if (!events.length) return;
  const relative = activityLogPath(id);
  const target = await assertSafePath(primaryRoot, relative);
  await mkdir(path.dirname(target), { recursive: true });
  const payload = `${events.map(event => JSON.stringify(event)).join('\n')}\n`;
  await appendFile(target, payload, 'utf8');
}

export async function readTaskActivity(primaryRoot: string, id: string): Promise<ActivityEvent[]> {
  const content = await readTextIfExists(primaryRoot, activityLogPath(id));
  if (content === null) return [];
  const events: ActivityEvent[] = [];
  for (const line of content.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!isObjectRecord(parsed)) continue;
      if (typeof parsed.at !== 'string' || !Number.isFinite(Date.parse(parsed.at))) continue;
      if (typeof parsed.kind !== 'string') continue;
      const event: ActivityEvent = {
        at: parsed.at,
        kind: parsed.kind as ActivityEvent['kind'],
      };
      if (typeof parsed.stage === 'string' && STAGE_IDS.includes(parsed.stage as StageId)) {
        event.stage = parsed.stage as StageId;
      }
      if (typeof parsed.startedAt === 'string' && Number.isFinite(Date.parse(parsed.startedAt))) {
        event.startedAt = parsed.startedAt;
      }
      if (typeof parsed.durationMs === 'number' && Number.isInteger(parsed.durationMs) && parsed.durationMs >= 0) {
        event.durationMs = parsed.durationMs;
      }
      events.push(event);
    } catch { /* Ignore malformed lines in local activity log. */ }
  }
  return events;
}

export async function snapshotDirtyFileMtimes(
  taskRoot: string,
  createdAtMs: number,
  nowMs: number,
  existingStatus?: GitStatusSummary,
): Promise<ActivityEvent[]> {
  const status = existingStatus ?? await readGitStatus(taskRoot, { skipDotMVerify: true });
  if (!status.ok) return [];
  const candidates = [...new Set([...status.trackedFromHead, ...status.untracked])]
    .filter(relative =>
      !relative.startsWith('.git/')
      && !relative.startsWith('.tiller/local/')
      && !relative.includes('/node_modules/')
      && !relative.startsWith('node_modules/'),
    );
  if (!candidates.length) return [];
  const stats = await Promise.all(candidates.map(async relative => {
    try {
      const target = await assertSafePath(taskRoot, relative);
      const info = await lstat(target);
      return info.isFile() ? Math.round(info.mtimeMs) : null;
    } catch {
      return null;
    }
  }));
  const seenSeconds = new Set<number>();
  const events: ActivityEvent[] = [];
  for (const mtime of stats) {
    if (mtime === null) continue;
    if (mtime <= createdAtMs + 1000 || mtime > nowMs) continue;
    const secondBucket = Math.floor(mtime / 1000);
    if (seenSeconds.has(secondBucket)) continue;
    seenSeconds.add(secondBucket);
    events.push({ at: new Date(mtime).toISOString(), kind: 'file-mtime' });
  }
  return events;
}

const AUTO_CONFIRM_SUBJECTS = new Set([
  'chore: 需求确认',
  'chore: 设计确认',
  'chore: 验收确认',
  'chore: 清除过早验证',
]);

export async function readTaskCommitTimestamps(
  taskRoot: string,
  base: string,
  startMs: number,
  endMs: number,
): Promise<number[]> {
  if (!base || base === 'no-git') return [];
  const result = await runGit(taskRoot, ['log', '--format=%cI%x09%s', `${base}..HEAD`]);
  if (!result.ok || !result.stdout.trim()) return [];
  const points: number[] = [];
  for (const line of result.stdout.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [timestamp, subject = ''] = trimmed.split('\t');
    if (AUTO_CONFIRM_SUBJECTS.has(subject.trim())) continue;
    const ms = Date.parse(timestamp ?? '');
    if (Number.isFinite(ms) && ms >= startMs && ms <= endMs) points.push(ms);
  }
  return points;
}

type Interval = [number, number];

function mergeIntervals(intervals: readonly Interval[]): Interval[] {
  const valid = intervals
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  if (!valid.length) return [];
  const merged: Interval[] = [[valid[0]![0], valid[0]![1]]];
  for (let index = 1; index < valid.length; index += 1) {
    const [start, end] = valid[index]!;
    const last = merged[merged.length - 1]!;
    if (start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function subtractIntervals(source: readonly Interval[], mask: readonly Interval[]): Interval[] {
  if (!source.length || !mask.length) return mergeIntervals(source);
  const cleanSource = mergeIntervals(source);
  const cleanMask = mergeIntervals(mask);
  const result: Interval[] = [];
  for (const [start, end] of cleanSource) {
    let cursor = start;
    for (const [maskStart, maskEnd] of cleanMask) {
      if (maskEnd <= cursor) continue;
      if (maskStart >= end) break;
      if (maskStart > cursor) result.push([cursor, maskStart]);
      cursor = Math.max(cursor, maskEnd);
      if (cursor >= end) break;
    }
    if (cursor < end) result.push([cursor, end]);
  }
  return result;
}

function sumIntervals(intervals: readonly Interval[]): number {
  let total = 0;
  for (const [start, end] of intervals) total += Math.max(0, Math.round(end - start));
  return total;
}

function clampInterval([start, end]: Interval, min: number, max: number): Interval | null {
  const clampedStart = Math.max(min, Math.min(max, Math.round(start)));
  const clampedEnd = Math.max(min, Math.min(max, Math.round(end)));
  return clampedEnd > clampedStart ? [clampedStart, clampedEnd] : null;
}

/**
 * Compute closed-loop task timing satisfying:
 *   wallClockMs === activeMs + humanWaitMs + idleMs
 *   verifyMs <= activeMs
 *   sum(byStage) === activeMs
 */
export function computeTaskTiming(input: ComputeTimingInput): TaskTiming {
  const idleGapMs = input.idleGapMs ?? DEFAULT_IDLE_GAP_MS;
  const startMs = Math.round(Date.parse(input.createdAt));
  const rawEndMs = Math.round(Date.parse(input.endAt));
  const endMs = Number.isFinite(startMs) && Number.isFinite(rawEndMs) ? Math.max(startMs, rawEndMs) : 0;
  const wallClockMs = Number.isFinite(startMs) ? Math.max(0, endMs - startMs) : 0;

  if (wallClockMs === 0) {
    return {
      mode: 'estimated',
      idleGapMs,
      wallClockMs: 0,
      activeMs: 0,
      verifyMs: 0,
      humanWaitMs: 0,
      idleMs: 0,
      byStage: {},
      samples: 1,
    };
  }

  const clampedVerify: Interval[] = [];
  for (const interval of input.verifyIntervals) {
    const clamped = clampInterval(interval, startMs, endMs);
    if (clamped) clampedVerify.push(clamped);
  }
  const mergedVerify = mergeIntervals(clampedVerify);
  const verifyMs = sumIntervals(mergedVerify);

  const gates = input.gates
    .map(item => ({ gate: item.gate, at: Math.max(startMs, Math.min(endMs, Math.round(item.at))) }))
    .sort((left, right) => left.at - right.at);
  const reopens = [...new Set(
    input.reopens
      .map(value => Math.round(value))
      .filter(value => Number.isFinite(value) && value >= startMs && value <= endMs),
  )].sort((left, right) => left - right);

  const workSet = new Set<number>([startMs]);
  for (const point of input.workPoints) {
    if (!Number.isFinite(point)) continue;
    workSet.add(Math.max(startMs, Math.min(endMs, Math.round(point))));
  }
  for (const [vStart, vEnd] of mergedVerify) {
    workSet.add(vStart);
    workSet.add(vEnd);
  }
  const sortedWork = [...workSet].sort((left, right) => left - right);

  // Classify quiet tails strictly preceding human confirmation gates as humanWaitMs.
  const rawHumanWait: Interval[] = [];
  let previousGateAt = startMs;
  for (const item of gates) {
    const tGate = item.at;
    let floor = Math.max(startMs, previousGateAt);
    for (const reopenAt of reopens) {
      if (reopenAt <= tGate && reopenAt > floor) floor = reopenAt;
    }
    let lastWorkBeforeGate = floor;
    for (const point of sortedWork) {
      if (point >= floor && point < tGate) lastWorkBeforeGate = point;
    }
    if (lastWorkBeforeGate < tGate) {
      rawHumanWait.push([lastWorkBeforeGate, tGate]);
    }
    previousGateAt = Math.max(previousGateAt, tGate);
  }
  const mergedHumanWait = subtractIntervals(rawHumanWait, mergedVerify);
  const humanWaitMs = sumIntervals(mergedHumanWait);

  // Build active segments from consecutive work/handoff points within idleGapMs, breaking at reopens.
  const allPoints = new Set<number>(sortedWork);
  for (const item of gates) allPoints.add(item.at);
  for (const reopenAt of reopens) allPoints.add(reopenAt);
  const timelinePoints = [...allPoints].sort((left, right) => left - right);
  const reopenSet = new Set(reopens);

  const rawActive: Interval[] = [];
  for (let index = 0; index < timelinePoints.length - 1; index += 1) {
    const a = timelinePoints[index]!;
    const b = timelinePoints[index + 1]!;
    if (b <= a) continue;
    // Never bridge across a reopen breakpoint.
    if (reopenSet.has(b)) continue;
    if (b - a <= idleGapMs) rawActive.push([a, b]);
  }
  const nonVerifyActive = subtractIntervals(rawActive, mergedHumanWait);
  const mergedActive = mergeIntervals([...nonVerifyActive, ...mergedVerify]);
  const activeMs = sumIntervals(mergedActive);
  const idleMs = Math.max(0, wallClockMs - activeMs - humanWaitMs);

  // Split active intervals at gate/reopen boundaries so each sub-segment maps cleanly to one StageId.
  const cuts = [...new Set([...gates.map(item => item.at), ...reopens])].sort((left, right) => left - right);
  const byStage: Partial<Record<StageId, number>> = {};
  for (const [intervalStart, intervalEnd] of mergedActive) {
    let cursor = intervalStart;
    for (const cut of cuts) {
      if (cut <= cursor) continue;
      if (cut >= intervalEnd) break;
      const duration = cut - cursor;
      if (duration > 0) {
        const stageId = input.stageAt(cut - 1);
        byStage[stageId] = (byStage[stageId] ?? 0) + duration;
      }
      cursor = cut;
    }
    if (cursor < intervalEnd) {
      const duration = intervalEnd - cursor;
      const stageId = input.stageAt(intervalEnd - 1);
      byStage[stageId] = (byStage[stageId] ?? 0) + duration;
    }
  }

  return {
    mode: 'estimated',
    idleGapMs,
    wallClockMs,
    activeMs,
    verifyMs,
    humanWaitMs,
    idleMs,
    byStage,
    samples: sortedWork.length + mergedVerify.length,
  };
}

export function stageResolverForTask(
  task: Pick<FlowTask, 'stages' | 'confirmations' | 'review' | 'verifications'>,
): (timestampMs: number) => StageId {
  const hasDesign = task.stages.some(stage => stage.id === 'design' && stage.required);
  const hasVerify = task.stages.some(stage => stage.id === 'verify' && stage.required);
  const hasReview = task.stages.some(stage => stage.id === 'review' && stage.required);
  const reqAt = task.confirmations
    .filter(item => item.gate === 'requirements')
    .map(item => Date.parse(item.at))
    .sort((a, b) => a - b)[0];
  const designAt = task.confirmations
    .filter(item => item.gate === 'design')
    .map(item => Date.parse(item.at))
    .sort((a, b) => a - b)[0];
  const firstPassVerifyAt = task.verifications
    .filter(item => item.result === 'passed' && !item.expectFail)
    .map(item => Date.parse(item.at))
    .sort((a, b) => a - b)[0];
  const reviewAt = task.review ? Date.parse(task.review.at) : undefined;

  return (timestampMs: number): StageId => {
    if (reqAt === undefined || timestampMs <= reqAt) return 'requirements';
    if (hasDesign && (designAt === undefined || timestampMs <= designAt)) return 'design';
    if (hasVerify) {
      if (firstPassVerifyAt === undefined || timestampMs <= firstPassVerifyAt) return 'verify';
      if (reviewAt !== undefined && timestampMs <= reviewAt) return 'review';
      return 'verify';
    }
    if (hasReview || reviewAt !== undefined) {
      if (reviewAt === undefined || timestampMs <= reviewAt) return 'review';
    }
    return 'acceptance';
  };
}

const LOCKFILE_NAMES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  'cargo.lock',
  'poetry.lock',
  'gemfile.lock',
  'composer.lock',
  'go.sum',
  'gradle.lockfile',
]);

function isNoiseDiffPath(relative: string, taskId: string): boolean {
  const normalized = relative.replace(/\\/gu, '/').replace(/^\.\//u, '');
  if (!normalized) return true;
  if (normalized === `.tiller/task/${taskId}` || normalized.startsWith(`.tiller/task/${taskId}/`)) return true;
  if (normalized.startsWith('.tiller/local/') || normalized.startsWith('.tiller/work/') || normalized.startsWith('.git/')) return true;
  if (normalized.startsWith('node_modules/') || normalized.includes('/node_modules/')) return true;
  if (normalized.startsWith('dist/') || normalized.startsWith('build/') || normalized.startsWith('target/')) return true;
  if (/(?:\.min\.js|\.min\.css|\.map|\.snap)$/iu.test(normalized)) return true;
  const baseName = normalized.split('/').at(-1)?.toLowerCase() ?? '';
  if (LOCKFILE_NAMES.has(baseName)) return true;
  return false;
}

function classifyDiffPath(relative: string): 'code' | 'test' | 'doc' {
  const normalized = relative.replace(/\\/gu, '/').replace(/^\.\//u, '');
  if (/(?:^|\/)(?:tests?|__tests__)\//iu.test(normalized) || /(?:\.test|\.spec)\.[^/]+$/iu.test(normalized)) {
    return 'test';
  }
  if (/\.md$/iu.test(normalized)
    || normalized.startsWith('.tiller/specs/')
    || normalized.startsWith('.tiller/cases/')
    || normalized.startsWith('.tiller/context/')) {
    return 'doc';
  }
  return 'code';
}

function moduleKeyForPath(relative: string): string | null {
  const normalized = relative.replace(/\\/gu, '/').replace(/^\.\//u, '');
  const specOrCaseModule = /^\.tiller\/(?:specs|cases)\/modules\/([^/]+)\//u.exec(normalized);
  if (specOrCaseModule) return specOrCaseModule[1]!;
  if (normalized.startsWith('.tiller/')) return null;
  const parts = normalized.split('/');
  if (parts.length >= 3 && (parts[0] === 'src' || parts[0] === 'packages' || parts[0] === 'apps' || parts[0] === 'services')) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0] ?? null;
}

function normalizeRenamePath(rawPath: string): string {
  // Handle git numstat rename syntax like `dir/{old.ts => new.ts}` or `old.ts => new.ts`.
  const braced = rawPath.replace(/\{[^{}]*=>\s*([^{}]*)\}/gu, '$1');
  if (braced.includes(' => ')) return braced.split(' => ').at(-1)!.trim();
  return braced.trim();
}

export async function readTaskDiffStats(
  taskRoot: string,
  base: string,
  taskId: string,
  options: { refCommit?: string; status?: GitStatusSummary } = {},
): Promise<TaskDiffStats> {
  const empty: TaskDiffStats = {
    gitAvailable: false,
    codeFiles: 0,
    codeAdded: 0,
    codeDeleted: 0,
    testFiles: 0,
    testAdded: 0,
    testDeleted: 0,
    docFiles: 0,
    docAdded: 0,
    docDeleted: 0,
    totalFiles: 0,
    modules: [],
    repoCount: 1,
  };
  if (!base || base === 'no-git') return empty;
  const args = options.refCommit
    ? ['diff', '--numstat', '-M', '-w', `${base}..${options.refCommit}`]
    : ['diff', '--numstat', '-M', '-w', base];
  const result = await runGit(taskRoot, args);
  if (!result.ok) return empty;

  const perFile = new Map<string, { kind: 'code' | 'test' | 'doc'; added: number; deleted: number }>();
  for (const line of result.stdout.split(/\r?\n/u)) {
    if (!line.trim()) continue;
    const match = /^(\d+|-)\t(\d+|-)\t(.+)$/u.exec(line);
    if (!match) continue;
    if (match[1] === '-' || match[2] === '-') continue; // Skip binary files.
    const filePath = normalizeRenamePath(match[3]!);
    if (isNoiseDiffPath(filePath, taskId)) continue;
    const added = Number(match[1]);
    const deleted = Number(match[2]);
    const existing = perFile.get(filePath);
    if (existing) {
      existing.added += added;
      existing.deleted += deleted;
    } else {
      perFile.set(filePath, { kind: classifyDiffPath(filePath), added, deleted });
    }
  }

  // Include untracked working-tree files when not pinned to an explicit commit.
  if (!options.refCommit) {
    const status = options.status ?? await readGitStatus(taskRoot, { skipDotMVerify: true });
    if (status.ok) {
      await Promise.all(status.untracked.map(async relative => {
        if (isNoiseDiffPath(relative, taskId) || perFile.has(relative)) return;
        try {
          const target = await assertSafePath(taskRoot, relative);
          const info = await lstat(target);
          if (!info.isFile() || info.size > 2_000_000) return;
          const raw = await readFile(target);
          if (raw.includes(0)) return; // Skip binary untracked files.
          const text = raw.toString('utf8');
          const lines = text ? text.split(/\r?\n/u).filter(entry => entry.trim().length > 0).length : 0;
          perFile.set(relative, { kind: classifyDiffPath(relative), added: lines, deleted: 0 });
        } catch { /* Skip unreadable untracked file. */ }
      }));
    }
  }

  const stats: TaskDiffStats = { ...empty, gitAvailable: true };
  const moduleSet = new Set<string>();
  for (const [relative, item] of perFile.entries()) {
    stats.totalFiles += 1;
    const mod = moduleKeyForPath(relative);
    if (mod) moduleSet.add(mod);
    if (item.kind === 'code') {
      stats.codeFiles += 1;
      stats.codeAdded += item.added;
      stats.codeDeleted += item.deleted;
    } else if (item.kind === 'test') {
      stats.testFiles += 1;
      stats.testAdded += item.added;
      stats.testDeleted += item.deleted;
    } else {
      stats.docFiles += 1;
      stats.docAdded += item.added;
      stats.docDeleted += item.deleted;
    }
  }
  stats.modules = [...moduleSet].sort();
  return stats;
}

function effectiveLines(added: number, deleted: number): number {
  return added + 0.3 * deleted;
}

function piecewiseCodeHours(lines: number): number {
  if (lines <= 0) return 0;
  const tier1 = Math.min(lines, 200) / 75;
  const tier2 = lines > 200 ? Math.min(lines - 200, 600) / 140 : 0;
  const tier3 = lines > 800 ? (lines - 800) / 250 : 0;
  return tier1 + tier2 + tier3;
}

function piecewiseTestHours(lines: number, caseCount: number): number {
  const lineHours = lines <= 0
    ? 0
    : Math.min(lines, 300) / 130 + (lines > 300 ? (lines - 300) / 250 : 0);
  return lineHours + Math.max(0, caseCount) * 0.05;
}

function piecewiseDocHours(lines: number): number {
  if (lines <= 0) return 0;
  return Math.min(lines, 200) / 180 + (lines > 200 ? (lines - 200) / 350 : 0);
}

export function snapEffortHours(rawHours: number): number {
  if (!Number.isFinite(rawHours) || rawHours <= 0) return 0.25;
  if (rawHours < 1) return Math.max(0.25, Math.round(rawHours * 4) / 4);
  if (rawHours <= 8) return Math.round(rawHours * 2) / 2;
  return Math.round(rawHours);
}

export function inferTaskComplexity(input: {
  type: FlowType;
  size: FlowSize;
  diff: TaskDiffStats;
  hasPerfOrSecCase?: boolean;
  hasScenarioCase?: boolean;
}): TaskComplexity {
  const codeEff = effectiveLines(input.diff.codeAdded, input.diff.codeDeleted);
  const moduleCount = input.diff.modules.length;
  const repoCount = Math.max(1, input.diff.repoCount);

  if (((repoCount >= 2 || moduleCount >= 4) && codeEff > 1000)
    || (moduleCount >= 3 && input.hasPerfOrSecCase === true && input.hasScenarioCase === true)) {
    return 'very-high';
  }
  if (moduleCount >= 3
    || repoCount >= 2
    || input.hasPerfOrSecCase === true
    || (input.type === 'migration' && input.size === 'standard')
    || codeEff > 800) {
    return 'high';
  }
  if (input.size === 'small' && moduleCount <= 1 && input.diff.totalFiles <= 5 && codeEff <= 150) {
    return 'low';
  }
  return 'medium';
}

export function computeTaskEffort(input: ComputeEffortInput): TaskEffort {
  const complexity: TaskComplexity = input.explicitComplexity
    ?? (input.previous?.complexitySource === 'manual' ? input.previous.complexity : undefined)
    ?? inferTaskComplexity({
      type: input.type,
      size: input.size,
      diff: input.diff,
      ...(input.hasPerfOrSecCase !== undefined ? { hasPerfOrSecCase: input.hasPerfOrSecCase } : {}),
      ...(input.hasScenarioCase !== undefined ? { hasScenarioCase: input.hasScenarioCase } : {}),
    });
  const complexitySource: 'auto' | 'manual' = input.explicitComplexity
    ? 'manual'
    : input.previous?.complexitySource === 'manual' ? 'manual' : 'auto';

  const typeMultiplier = input.config?.typeMultipliers?.[input.type] ?? DEFAULT_TYPE_MULTIPLIERS[input.type];
  const complexityMultiplier = input.config?.complexityMultipliers?.[complexity]
    ?? DEFAULT_COMPLEXITY_MULTIPLIERS[complexity];
  const engBase = input.config?.engineeringBaseHours?.[input.type]?.[complexity]
    ?? defaultEngineeringBaseHours(input.type, input.size, complexity);

  const acCount = Math.max(0, input.criteriaCount);
  const hSpec = Math.min(acCount, 8) * 0.12
    + Math.max(0, acCount - 8) * 0.08
    + (input.hasDesign ? 0.5 : 0)
    + (input.hasReview ? 0.25 : 0);

  const codeEff = effectiveLines(input.diff.codeAdded, input.diff.codeDeleted);
  const testEff = effectiveLines(input.diff.testAdded, input.diff.testDeleted);
  const docEff = effectiveLines(input.diff.docAdded, input.diff.docDeleted);

  const hCode = piecewiseCodeHours(codeEff);
  const hTest = piecewiseTestHours(testEff, input.caseCount);
  const hDoc = piecewiseDocHours(docEff);
  const moduleCount = Math.max(1, input.diff.modules.length);
  const repoCount = Math.max(1, input.diff.repoCount);
  const hCoord = Math.min(Math.max(input.diff.totalFiles - 1, 0), 20) * 0.08
    + Math.max(moduleCount - 1, 0) * 0.3
    + Math.max(repoCount - 1, 0) * 0.75;

  const rawHours = engBase + (hSpec + hCode + hTest + hDoc + hCoord) * typeMultiplier * complexityMultiplier;
  const snappedHours = snapEffortHours(rawHours);
  const formulaMs = Math.round(snappedHours * HOUR_MS);

  const basisParts = [
    `${input.type}/${input.size}/${complexity}`,
    `${acCount} AC`,
    ...(input.caseCount > 0 ? [`${input.caseCount} cases`] : []),
    `${input.diff.totalFiles} files`,
    ...(input.diff.codeAdded || input.diff.codeDeleted ? [`+${input.diff.codeAdded}/-${input.diff.codeDeleted} code`] : []),
    ...(input.diff.testAdded || input.diff.testDeleted ? [`+${input.diff.testAdded}/-${input.diff.testDeleted} test`] : []),
    ...(input.diff.docAdded || input.diff.docDeleted ? [`+${input.diff.docAdded}/-${input.diff.docDeleted} doc`] : []),
  ];
  const basis = basisParts.join(', ');

  if (input.explicitEstimateMs !== undefined) {
    return {
      humanEstimateMs: input.explicitEstimateMs,
      formulaMs,
      source: 'manual',
      complexity,
      complexitySource,
      ...(input.explicitBy ? { by: input.explicitBy } : {}),
      basis,
      updatedAt: input.now,
    };
  }

  if (input.previous?.source === 'manual') {
    return {
      humanEstimateMs: input.previous.humanEstimateMs,
      formulaMs,
      source: 'manual',
      complexity,
      complexitySource,
      ...(input.previous.by ? { by: input.previous.by } : {}),
      basis,
      updatedAt: input.previous.updatedAt,
    };
  }

  return {
    humanEstimateMs: formulaMs,
    formulaMs,
    source: 'formula',
    complexity,
    complexitySource,
    basis,
    updatedAt: input.now,
  };
}

export async function buildTaskMetrics(options: {
  primaryRoot: string;
  taskRoot: string;
  metadata: ProjectMetadata;
  task: Pick<
    FlowTask,
    'meta' | 'design' | 'criteria' | 'stages' | 'confirmations' | 'verifications' | 'review' | 'closures' | 'updatedAt' | 'effort'
  >;
  now: string;
  explicitComplexity?: TaskComplexity;
  explicitEstimateMs?: number;
  explicitBy?: string;
  status?: GitStatusSummary;
  refCommit?: string;
}): Promise<{ timing: TaskTiming; effort: TaskEffort }> {
  const { primaryRoot, taskRoot, metadata, task, now } = options;
  const idleGapMs = metadata.timing?.idleGapMs ?? DEFAULT_IDLE_GAP_MS;
  const startMs = Date.parse(task.meta.created);
  const lastReopenAt = [...task.closures]
    .reverse()
    .find(item => item.action === 'reopen')?.at;
  const effectiveAcceptance = [...task.confirmations]
    .reverse()
    .find(item => item.gate === 'acceptance' && (!lastReopenAt || Date.parse(item.at) >= Date.parse(lastReopenAt)));
  const endAt = effectiveAcceptance ? effectiveAcceptance.at : task.updatedAt;
  const endMs = Math.max(startMs, Date.parse(endAt));

  const [activityEvents, commitTimestamps, diff] = await Promise.all([
    readTaskActivity(primaryRoot, task.meta.id),
    readTaskCommitTimestamps(taskRoot, task.meta.base, startMs, endMs),
    readTaskDiffStats(taskRoot, task.meta.base, task.meta.id, {
      ...(options.refCommit ? { refCommit: options.refCommit } : {}),
      ...(options.status ? { status: options.status } : {}),
    }),
  ]);

  const workPoints: number[] = [...commitTimestamps];
  const verifyIntervals: [number, number][] = [];
  for (const event of activityEvents) {
    const atMs = Date.parse(event.at);
    if (!Number.isFinite(atMs)) continue;
    if (event.kind === 'verify' && event.durationMs !== undefined && event.durationMs > 0) {
      const begin = event.startedAt ? Date.parse(event.startedAt) : atMs - event.durationMs;
      verifyIntervals.push([Number.isFinite(begin) ? begin : atMs - event.durationMs, atMs]);
      continue;
    }
    if (event.kind === 'confirm' || event.kind === 'accept' || event.kind === 'reopen') continue;
    workPoints.push(atMs);
  }
  for (const run of task.verifications) {
    const atMs = Date.parse(run.at);
    if (!Number.isFinite(atMs)) continue;
    if (run.source === 'executed' && run.durationMs !== undefined && run.durationMs > 0) {
      verifyIntervals.push([atMs - run.durationMs, atMs]);
    } else {
      workPoints.push(atMs);
    }
  }
  if (task.review) {
    const reviewMs = Date.parse(task.review.at);
    if (Number.isFinite(reviewMs)) workPoints.push(reviewMs);
  }

  const gates = task.confirmations
    .map(item => ({ gate: item.gate, at: Date.parse(item.at) }))
    .filter(item => Number.isFinite(item.at));
  const reopens = task.closures
    .filter(item => item.action === 'reopen')
    .map(item => Date.parse(item.at))
    .filter(value => Number.isFinite(value));

  const timing = computeTaskTiming({
    createdAt: task.meta.created,
    endAt,
    idleGapMs,
    workPoints,
    verifyIntervals,
    gates,
    reopens,
    stageAt: stageResolverForTask(task),
  });

  const referencedCases = new Set(task.verifications.flatMap(run => run.cases));
  const hasDesign = Boolean(task.design.trim())
    || task.stages.some(stage => stage.id === 'design' && (stage.required || stage.status === 'passed'));
  const hasReview = Boolean(task.review)
    || task.stages.some(stage => stage.id === 'review' && (stage.required || stage.status === 'passed'));

  const effort = computeTaskEffort({
    type: task.meta.type,
    size: task.meta.size,
    criteriaCount: task.criteria.length,
    caseCount: referencedCases.size,
    hasDesign,
    hasReview,
    diff,
    ...(metadata.effort ? { config: metadata.effort } : {}),
    ...(options.explicitComplexity ? { explicitComplexity: options.explicitComplexity } : {}),
    ...(options.explicitEstimateMs !== undefined ? { explicitEstimateMs: options.explicitEstimateMs } : {}),
    ...(options.explicitBy ? { explicitBy: options.explicitBy } : {}),
    ...(task.effort ? { previous: task.effort } : {}),
    now,
  });

  return { timing, effort };
}
