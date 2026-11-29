import type { CaseLibrary } from './cases.js';
import type { ReleaseChecklist } from './release.js';

export const STATE_VERSION = 2;
export const DEFAULT_TYPE = 'feature';
export const TYPES = [
  'requirements', 'analysis', 'research', 'feature', 'bugfix', 'improvement',
  'review', 'validation', 'documentation', 'migration', 'operations',
] as const;
export const CODE_TYPES = new Set<FlowType>(['feature', 'bugfix', 'improvement', 'migration', 'operations']);
export const SPEC_SYNC_CODE_TYPES = new Set<FlowType>(['feature', 'bugfix', 'improvement', 'migration']);
export const CONFIRMATION_GATES = ['requirements', 'design', 'acceptance'] as const;
export const CONFIRMATION_OBJECTS: Record<FlowGate, string> = {
  requirements: '需求正文（目标、范围与验收条件）',
  design: '设计正文',
  acceptance: '当前交付（需求、设计、验证与提交）',
};
export const CONFIRMATION_LABELS: Record<FlowGate, string> = {
  requirements: '需求',
  design: '设计',
  acceptance: '交付验收',
};
export const RESULTS = ['passed', 'failed', 'skipped'] as const;
export const FLOW_STAGES = ['已开始', '需求已确认', '设计已确认', '已验证', '已验收', '已关闭', '已放弃'] as const;
export const STAGE_IDS = ['requirements', 'design', 'cases', 'baseline-fail', 'verify', 'review', 'acceptance'] as const;
export const STAGE_STATUSES = ['pending', 'in_progress', 'passed', 'failed', 'invalidated', 'skipped'] as const;
export const COMPLEXITIES = ['low', 'medium', 'high', 'very-high'] as const;
export const EFFORT_SOURCES = ['formula', 'manual'] as const;
export const TASK_DIRECTORY = '.tiller/task';
export const TASK_FILE = 'task.md';
export const TASK_STATE_FILE = 'state.json';
export const HISTORICAL_TASK_DIRECTORY = '.tiller/work';
export const STABLE_REQUIREMENT_PREFIX = '.tiller/specs/';

export type FlowType = typeof TYPES[number];
export type FlowSize = 'small' | 'standard';
export type FlowGate = typeof CONFIRMATION_GATES[number];
export type FlowResult = typeof RESULTS[number];
export type FlowStage = typeof FLOW_STAGES[number];
export type StageId = typeof STAGE_IDS[number];
export type StageStatus = typeof STAGE_STATUSES[number];
export type TaskComplexity = typeof COMPLEXITIES[number];
export type EffortSource = typeof EFFORT_SOURCES[number];
export type FlowCloseStatus = 'closed' | 'abandoned';

export interface StageEvidence {
  by?: string;
  commit?: string;
  subject?: string;
  tree?: string;
  runs?: number;
  coveredCriteria?: number;
  totalCriteria?: number;
  openBlockers?: number;
  baseline?: string;
}

export interface TaskStageRecord {
  id: StageId;
  name: string;
  required: boolean;
  status: StageStatus;
  attempts: number;
  updatedAt?: string;
  completedAt?: string;
  summary: string;
  evidence?: StageEvidence;
}

export interface TaskSpecSyncExemption {
  exempt: true;
  reason: string;
}

export interface TaskSpecSync {
  requirements?: TaskSpecSyncExemption;
  design?: TaskSpecSyncExemption;
}

export interface FlowMeta {
  version: 2;
  id: string;
  type: FlowType;
  size: FlowSize;
  created: string;
  base: string;
  scope: string[];
  preExisting: Record<string, string>;
  format: 'structured';
  plan?: string;
  item?: string;
  slug?: string;
  summary?: string;
  requirementFile?: string;
  specSync?: TaskSpecSync;
}

export interface TaskTiming {
  mode: 'estimated';
  idleGapMs: number;
  wallClockMs: number;
  activeMs: number;
  verifyMs: number;
  humanWaitMs: number;
  idleMs: number;
  byStage: Partial<Record<StageId, number>>;
  samples: number;
}

export interface TaskEffort {
  humanEstimateMs: number;
  formulaMs: number;
  source: EffortSource;
  complexity: TaskComplexity;
  complexitySource: 'auto' | 'manual';
  by?: string;
  basis: string;
  updatedAt: string;
}

export interface TaskState {
  version: 2;
  id: string;
  title: string;
  type: FlowType;
  size: FlowSize;
  stage: FlowStage;
  stageReason: string;
  createdAt: string;
  updatedAt: string;
  base: string;
  scope: string[];
  format: 'structured';
  plan?: string;
  item?: string;
  slug?: string;
  summary?: string;
  requirementFile?: string;
  specSync?: TaskSpecSync;
  stages: TaskStageRecord[];
  timing?: TaskTiming;
  effort?: TaskEffort;
  confirmations: FlowConfirmation[];
  verifications: FlowVerification[];
  review: FlowReview | null;
  closures: FlowClosure[];
}

export interface FlowCriterion { id: string; text: string }
export interface FlowConfirmation {
  gate: FlowGate; object: string; quote: string; by?: string; commit: string; subject: string; at: string;
}
export interface FlowVerification {
  id: string; criterion: string; test: string; command: string; result: FlowResult;
  cases: string[]; exitCode: number | null; commit: string; at: string; tree: string; source: 'executed' | 'reported';
  evidence: 'verified' | 'unverified' | 'not-run'; reason?: string; expectFail?: boolean; baseline?: string;
  log?: string; durationMs?: number;
}
export interface FlowClosure {
  action: 'close' | 'reopen'; status?: FlowCloseStatus; reason: string; at: string;
}
export interface FlowReviewFinding {
  id: string; text: string; blocking: boolean; resolved: boolean; by: string; at: string;
  resolvedBy?: string; resolvedAt?: string;
}
export interface FlowReview { by: string; at: string; findings: FlowReviewFinding[] }
export interface FlowTask {
  meta: FlowMeta;
  title: string;
  requirement: string;
  design: string;
  criteria: FlowCriterion[];
  stages: TaskStageRecord[];
  timing?: TaskTiming;
  effort?: TaskEffort;
  confirmations: FlowConfirmation[];
  verifications: FlowVerification[];
  closures: FlowClosure[];
  review: FlowReview | null;
  updatedAt: string;
  snapshotStage: FlowStage;
  snapshotStageReason: string;
  content: string;
  path: string;
  stateContent: string;
  statePath: string;
  preExistingIssue?: string;
}
export interface TaskStage { stage: FlowStage; reason: string }

export interface FlowStartInput {
  title: string; requirement?: string; requirementFile?: string; type?: string; size?: string; targets?: string[];
  criteria: string[]; plan?: string; item?: string; slug?: string; summary?: string; skipInitGate?: boolean;
  complexity?: string; estimate?: string;
  noSpecChange?: boolean; specReason?: string; noDesignSync?: boolean; designReason?: string;
}
export interface FlowVerifyInput {
  criteria?: string[]; test?: string; case?: string; command?: string; result?: string;
  reported?: boolean; reason?: string; expectFail?: boolean; verbose?: boolean;
  clearPremature?: boolean;
}
export interface FlowConfirmInput {
  quote?: string; commit?: string; by?: string; allowReported?: boolean;
  complexity?: string; estimate?: string;
  noSpecChange?: boolean; specReason?: string; noDesignSync?: boolean; designReason?: string;
}
export interface FlowCheckOptions { allowReported?: boolean; ignoreAcceptance?: boolean }
export interface FlowReviewInput { findings?: string[]; blocking?: string[]; resolve?: string[]; by?: string }

export interface RetryStop {
  key: string;
  target: string;
  failures: number;
  runs: string[];
  tests: string[];
}

export interface FlowCheck {
  id: string;
  ready: boolean;
  issues: string[];
  warnings: string[];
  stages: TaskStageRecord[];
  criteria: { id: string; covered: boolean; test?: string; cases?: string[]; result?: string; commit?: string }[];
  confirmations: { gate: FlowGate; confirmed: boolean; quote?: string; by?: string; commit: string; issue?: string }[];
  acceptance: { confirmed: boolean; quote?: string; by?: string; commit?: string };
  changedOutsideScope: string[];
  cases: { count: number; matched: number; modules: CaseLibrary['modules']; scenarios: CaseLibrary['scenarios']; uncovered: string[] };
  review: { reviewed: boolean; openBlockers: string[] };
  timing?: TaskTiming;
  effort?: TaskEffort;
  release: ReleaseChecklist;
  selfCheck: string;
}
