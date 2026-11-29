import type { CaseLibrary } from './cases.js';
import type { ReleaseChecklist } from './release.js';

export const MARKER_PREFIX = '<!-- tiller-task:v1 ';
export const MARKER_SUFFIX = ' -->';
export const FLOW_VERSION = 1;
export const DEFAULT_TYPE = 'feature';
export const TYPES = [
  'requirements', 'analysis', 'research', 'feature', 'bugfix', 'improvement',
  'review', 'validation', 'documentation', 'migration', 'operations',
] as const;
export const CODE_TYPES = new Set(['feature', 'bugfix', 'improvement', 'migration', 'operations']);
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
export const TASK_DIRECTORY = '.tiller/task';
export const TASK_FILE = 'task.md';
// Historical task text stays readable; retired launcher/runtime, confirmation and verification sidecars are not parsed.
export const HISTORICAL_TASK_DIRECTORY = '.tiller/work';
export const STABLE_REQUIREMENT_PREFIX = '.tiller/specs/';

export type FlowType = typeof TYPES[number];
export type FlowSize = 'small' | 'standard';
export type FlowGate = typeof CONFIRMATION_GATES[number];
export type FlowResult = typeof RESULTS[number];
export type FlowStage = typeof FLOW_STAGES[number];
export type FlowCloseStatus = 'closed' | 'abandoned';

export interface FlowMeta {
  version: 1; id: string; type: FlowType; size: FlowSize; created: string; base: string; scope: string[]; preExisting: Record<string, string>;
  format?: 'structured';
  plan?: string; item?: string; slug?: string; summary?: string; requirementFile?: string;
}
export interface FlowCriterion { id: string; text: string }
export interface FlowConfirmation {
  gate: FlowGate; object: string; quote: string; by?: string; commit: string; subject: string; at: string;
}
export interface FlowVerification {
  id: string; criterion: string; test: string; command: string; result: FlowResult;
  cases: string[]; exitCode: number | null; commit: string; at: string; tree: string; source: 'executed' | 'reported';
  evidence: 'verified' | 'unverified' | 'not-run'; reason?: string; expectFail?: boolean; baseline?: string;
  log?: string;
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
  meta: FlowMeta; title: string; requirement: string; design: string; criteria: FlowCriterion[];
  confirmations: FlowConfirmation[]; verifications: FlowVerification[]; closures: FlowClosure[];
  review: FlowReview | null; content: string; path: string; preExistingIssue?: string;
}
export interface TaskStage { stage: FlowStage; reason: string }

export interface FlowStartInput {
  title: string; requirement?: string; requirementFile?: string; type?: string; size?: string; targets?: string[];
  criteria: string[]; plan?: string; item?: string; slug?: string; summary?: string; skipInitGate?: boolean;
}
export interface FlowVerifyInput {
  criteria?: string[]; test?: string; case?: string; command?: string; result?: string;
  reported?: boolean; reason?: string; expectFail?: boolean; verbose?: boolean;
  clearPremature?: boolean;
}
export interface FlowConfirmInput { quote?: string; commit?: string; by?: string; allowReported?: boolean }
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
  id: string; ready: boolean; issues: string[]; warnings: string[]; criteria: { id: string; covered: boolean; test?: string; cases?: string[]; result?: string; commit?: string }[];
  confirmations: { gate: FlowGate; confirmed: boolean; quote?: string; by?: string; commit: string; issue?: string }[];
  acceptance: { confirmed: boolean; quote?: string; by?: string; commit?: string };
  changedOutsideScope: string[];
  cases: { count: number; matched: number; modules: CaseLibrary['modules']; scenarios: CaseLibrary['scenarios']; uncovered: string[] };
  review: { reviewed: boolean; openBlockers: string[] };
  release: ReleaseChecklist;
  selfCheck: string;
}
