export type ProjectMode = 'project' | 'workspace';
export type ProjectPlatform = 'github' | 'gitlab' | 'both';

export interface VerifyConfig {
  runner?: string;
  prepare?: string[];
}

export interface ProjectTimingConfig {
  idleGapMs?: number;
}

export interface ProjectEffortConfig {
  dayHours?: number;
  typeMultipliers?: Record<string, number>;
  complexityMultipliers?: Partial<Record<'low' | 'medium' | 'high' | 'very-high', number>>;
  engineeringBaseHours?: Record<string, Partial<Record<'low' | 'medium' | 'high' | 'very-high', number>>>;
}

/** One business repository inside a management workspace. `verify` overrides root defaults field by field. */
export interface RepositoryRecord {
  id: string;
  path: string;
  verify?: VerifyConfig;
}

export interface ProjectMetadata {
  schemaVersion: 1;
  resourceVersion: string;
  mode: ProjectMode;
  repositories: RepositoryRecord[];
  managedFiles: Record<string, string>;
  createdAt: string;
  platform?: ProjectPlatform;
  verify?: VerifyConfig;
  timing?: ProjectTimingConfig;
  effort?: ProjectEffortConfig;
  initBaseline?: InitBaseline;
}

export interface InitBaseline {
  id: string;
  branch: string;
  commit: string;
  head?: string;
}

export interface InitBaselineStatus {
  id: string;
  branch: string;
  status: 'merged' | 'pending';
  detail: string;
}

export interface ProjectInspection {
  root: string;
  initialized: boolean;
  ready: boolean;
  metadata: ProjectMetadata | null;
  issues: string[];
  hostVerification: 'not-verified';
  compatibility: 'read-write' | 'unsupported';
  initBaselineStatus?: InitBaselineStatus;
}

export interface InitializeOptions {
  root: string;
  mode?: ProjectMode;
  repositories?: string[];
  platform?: ProjectPlatform;
}

export interface FileChange {
  path: string;
  before: string | null;
  after: string;
}
