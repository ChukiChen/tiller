import { readProjectMetadata } from './core.js';
import { fail } from './errors.js';
import { discoverLegacyTaskIds, discoverTaskIds, readTaskStateIfPresent } from './flow-doc.js';
import { STAGE_NAMES } from './flow-stages.js';
import {
  FLOW_STAGES, STAGE_IDS, TYPES,
  type FlowSize, type FlowStage, type FlowType, type StageId, type TaskState,
} from './flow-types.js';
import { resolveProjectRoot, resolveTaskCheckout } from './project-root.js';

export interface StatsOptions {
  type?: string;
  size?: string;
  stage?: string;
  since?: string;
  until?: string;
}

export interface StageHealthEntry {
  id: StageId;
  name: string;
  total: number;
  required: number;
  passed: number;
  failed: number;
  invalidated: number;
  pending: number;
  inProgress: number;
  skipped: number;
  totalAttempts: number;
  avgAttempts: number;
  firstPassRate: number | null;
}

export interface StatsTaskSummary {
  id: string;
  title: string;
  type: FlowType;
  size: FlowSize;
  stage: FlowStage;
  currentStageId: StageId;
  createdAt: string;
  updatedAt: string;
  stages: { id: StageId; required: boolean; status: string; attempts: number }[];
}

export interface TaskStatsReport {
  total: number;
  matched: number;
  skippedLegacy: number;
  filters: {
    type?: FlowType;
    size?: FlowSize;
    stage?: FlowStage | StageId;
    since?: string;
    until?: string;
  };
  byType: Record<string, number>;
  bySize: { small: number; standard: number };
  byStage: Record<string, number>;
  stageHealth: StageHealthEntry[];
  tasks: StatsTaskSummary[];
}

function parseDateFilter(raw: string, flag: string): string {
  const value = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) fail('INVALID_ARGUMENT', `${flag} 必须是 YYYY-MM-DD 格式的合法日期：${raw}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
    fail('INVALID_ARGUMENT', `${flag} 不是有效日历日期：${raw}`);
  }
  return value;
}

function parseFilters(options: StatsOptions): TaskStatsReport['filters'] {
  const filters: TaskStatsReport['filters'] = {};
  if (options.type !== undefined) {
    if (!TYPES.includes(options.type as FlowType)) {
      fail('INVALID_ARGUMENT', `--type 必须是：${TYPES.join(', ')}。`);
    }
    filters.type = options.type as FlowType;
  }
  if (options.size !== undefined) {
    const normalized = options.size === 'large' ? 'standard' : options.size;
    if (normalized !== 'small' && normalized !== 'standard') {
      fail('INVALID_ARGUMENT', '--size 必须是 small 或 standard。');
    }
    filters.size = normalized;
  }
  if (options.stage !== undefined) {
    const value = options.stage.trim();
    const isFlowStage = FLOW_STAGES.includes(value as FlowStage);
    const isStageId = STAGE_IDS.includes(value as StageId);
    if (!isFlowStage && !isStageId) {
      fail('INVALID_ARGUMENT', `--stage 必须是阶段（${FLOW_STAGES.join(', ')}）或环节标识（${STAGE_IDS.join(', ')}）。`);
    }
    filters.stage = value as FlowStage | StageId;
  }
  if (options.since !== undefined) filters.since = parseDateFilter(options.since, '--since');
  if (options.until !== undefined) filters.until = parseDateFilter(options.until, '--until');
  if (filters.since && filters.until && filters.since > filters.until) {
    fail('INVALID_ARGUMENT', `--since（${filters.since}）不能晚于 --until（${filters.until}）。`);
  }
  return filters;
}

function currentStageIdFor(state: TaskState): StageId {
  const activeRequired = state.stages.find(item => item.required && item.status !== 'passed' && item.status !== 'skipped');
  if (activeRequired) return activeRequired.id;
  const failedOptional = state.stages.find(item => !item.required && (item.status === 'failed' || item.status === 'invalidated'));
  if (failedOptional) return failedOptional.id;
  return state.stages.at(-1)?.id ?? 'acceptance';
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function statsFlow(rootInput: string, options: StatsOptions = {}): Promise<TaskStatsReport> {
  const filters = parseFilters(options);
  const primary = await resolveProjectRoot(rootInput);
  await readProjectMetadata(primary);

  const [taskIds, legacyIds] = await Promise.all([
    discoverTaskIds(primary),
    discoverLegacyTaskIds(primary),
  ]);

  const loaded: TaskState[] = [];
  for (const id of taskIds) {
    try {
      const checkout = (await resolveTaskCheckout(rootInput, id)).taskRoot;
      const state = await readTaskStateIfPresent(checkout, id);
      if (state) loaded.push(state);
    } catch { /* Unreadable or concurrently removed task state is skipped during aggregate scan. */ }
  }

  const matched = loaded.filter(state => {
    if (filters.type && state.type !== filters.type) return false;
    if (filters.size && state.size !== filters.size) return false;
    if (filters.stage) {
      if (FLOW_STAGES.includes(filters.stage as FlowStage)) {
        if (state.stage !== filters.stage) return false;
      } else if (currentStageIdFor(state) !== filters.stage) {
        return false;
      }
    }
    const createdDay = state.createdAt.slice(0, 10);
    if (filters.since && createdDay < filters.since) return false;
    if (filters.until && createdDay > filters.until) return false;
    return true;
  });

  const byType: Record<string, number> = {};
  const bySize = { small: 0, standard: 0 };
  const byStage: Record<string, number> = {};
  const healthMap = new Map<StageId, {
    total: number;
    required: number;
    passed: number;
    firstPassPassed: number;
    failed: number;
    invalidated: number;
    pending: number;
    inProgress: number;
    skipped: number;
    totalAttempts: number;
    attemptedCount: number;
  }>();

  for (const state of matched) {
    byType[state.type] = (byType[state.type] ?? 0) + 1;
    bySize[state.size] += 1;
    byStage[state.stage] = (byStage[state.stage] ?? 0) + 1;

    for (const stage of state.stages) {
      const bucket = healthMap.get(stage.id) ?? {
        total: 0, required: 0, passed: 0, firstPassPassed: 0, failed: 0,
        invalidated: 0, pending: 0, inProgress: 0, skipped: 0, totalAttempts: 0, attemptedCount: 0,
      };
      bucket.total += 1;
      if (stage.required) bucket.required += 1;
      if (stage.status === 'passed') {
        bucket.passed += 1;
        if (stage.attempts <= 1) bucket.firstPassPassed += 1;
      } else if (stage.status === 'failed') bucket.failed += 1;
      else if (stage.status === 'invalidated') bucket.invalidated += 1;
      else if (stage.status === 'pending') bucket.pending += 1;
      else if (stage.status === 'in_progress') bucket.inProgress += 1;
      else if (stage.status === 'skipped') bucket.skipped += 1;
      bucket.totalAttempts += stage.attempts;
      if (stage.attempts > 0) bucket.attemptedCount += 1;
      healthMap.set(stage.id, bucket);
    }
  }

  const stageHealth: StageHealthEntry[] = [];
  for (const id of STAGE_IDS) {
    const bucket = healthMap.get(id);
    if (!bucket) continue;
    stageHealth.push({
      id,
      name: STAGE_NAMES[id],
      total: bucket.total,
      required: bucket.required,
      passed: bucket.passed,
      failed: bucket.failed,
      invalidated: bucket.invalidated,
      pending: bucket.pending,
      inProgress: bucket.inProgress,
      skipped: bucket.skipped,
      totalAttempts: bucket.totalAttempts,
      avgAttempts: bucket.attemptedCount > 0 ? roundTwo(bucket.totalAttempts / bucket.attemptedCount) : 0,
      firstPassRate: bucket.passed > 0 ? roundTwo(bucket.firstPassPassed / bucket.passed) : null,
    });
  }

  const tasks: StatsTaskSummary[] = matched.map(state => ({
    id: state.id,
    title: state.title,
    type: state.type,
    size: state.size,
    stage: state.stage,
    currentStageId: currentStageIdFor(state),
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    stages: state.stages.map(entry => ({
      id: entry.id, required: entry.required, status: entry.status, attempts: entry.attempts,
    })),
  }));

  return {
    total: loaded.length,
    matched: matched.length,
    skippedLegacy: legacyIds.length,
    filters,
    byType,
    bySize,
    byStage,
    stageHealth,
    tasks,
  };
}
