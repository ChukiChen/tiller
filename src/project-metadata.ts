import type {
  InitBaseline, ProjectEffortConfig, ProjectMetadata, ProjectPlatform, ProjectTimingConfig,
} from './types.js';
import { COMPLEXITIES, TYPES, type FlowType, type TaskComplexity } from './flow-types.js';
import { readRepositoryRecords, validateRepositoryMappings } from './repository-paths.js';
import { normalizeVerifyConfig } from './test-output.js';

const MAX_IDLE_GAP_MS = 24 * 3_600_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeProjectTimingConfig(raw: unknown): ProjectTimingConfig {
  if (!isRecord(raw)) throw new Error('工程 timing 配置必须是对象。');
  const result: ProjectTimingConfig = {};
  for (const key of Object.keys(raw)) {
    if (key !== 'idleGapMs') throw new Error(`工程 timing 配置包含未知字段：${key}`);
  }
  if (raw.idleGapMs !== undefined) {
    if (typeof raw.idleGapMs !== 'number' || !Number.isInteger(raw.idleGapMs)
      || raw.idleGapMs < 1000 || raw.idleGapMs > MAX_IDLE_GAP_MS) {
      throw new Error(`工程 timing.idleGapMs 必须是 1000 到 ${MAX_IDLE_GAP_MS} 之间的整数毫秒。`);
    }
    result.idleGapMs = raw.idleGapMs;
  }
  return result;
}

export function normalizeProjectEffortConfig(raw: unknown): ProjectEffortConfig {
  if (!isRecord(raw)) throw new Error('工程 effort 配置必须是对象。');
  const allowed = new Set(['dayHours', 'typeMultipliers', 'complexityMultipliers', 'engineeringBaseHours']);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) throw new Error(`工程 effort 配置包含未知字段：${key}`);
  }
  const result: ProjectEffortConfig = {};
  if (raw.dayHours !== undefined) {
    if (typeof raw.dayHours !== 'number' || !Number.isFinite(raw.dayHours) || raw.dayHours <= 0 || raw.dayHours > 24) {
      throw new Error('工程 effort.dayHours 必须是大于 0 且不超过 24 的数字。');
    }
    result.dayHours = raw.dayHours;
  }
  if (raw.typeMultipliers !== undefined) {
    if (!isRecord(raw.typeMultipliers)) throw new Error('工程 effort.typeMultipliers 必须是对象。');
    const multipliers: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw.typeMultipliers)) {
      if (!TYPES.includes(key as FlowType)) throw new Error(`工程 effort.typeMultipliers 包含未知任务类型：${key}`);
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 20) {
        throw new Error(`工程 effort.typeMultipliers.${key} 必须是正数（不超过 20）。`);
      }
      multipliers[key] = value;
    }
    result.typeMultipliers = multipliers;
  }
  if (raw.complexityMultipliers !== undefined) {
    if (!isRecord(raw.complexityMultipliers)) throw new Error('工程 effort.complexityMultipliers 必须是对象。');
    const multipliers: Partial<Record<TaskComplexity, number>> = {};
    for (const [key, value] of Object.entries(raw.complexityMultipliers)) {
      if (!COMPLEXITIES.includes(key as TaskComplexity)) {
        throw new Error(`工程 effort.complexityMultipliers 包含未知复杂度：${key}`);
      }
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 20) {
        throw new Error(`工程 effort.complexityMultipliers.${key} 必须是正数（不超过 20）。`);
      }
      multipliers[key as TaskComplexity] = value;
    }
    result.complexityMultipliers = multipliers;
  }
  if (raw.engineeringBaseHours !== undefined) {
    if (!isRecord(raw.engineeringBaseHours)) throw new Error('工程 effort.engineeringBaseHours 必须是对象。');
    const table: Record<string, Partial<Record<TaskComplexity, number>>> = {};
    for (const [typeKey, entry] of Object.entries(raw.engineeringBaseHours)) {
      if (!TYPES.includes(typeKey as FlowType)) throw new Error(`工程 effort.engineeringBaseHours 包含未知任务类型：${typeKey}`);
      if (!isRecord(entry)) throw new Error(`工程 effort.engineeringBaseHours.${typeKey} 必须是对象。`);
      const nested: Partial<Record<TaskComplexity, number>> = {};
      for (const [complexityKey, value] of Object.entries(entry)) {
        if (!COMPLEXITIES.includes(complexityKey as TaskComplexity)) {
          throw new Error(`工程 effort.engineeringBaseHours.${typeKey} 包含未知复杂度：${complexityKey}`);
        }
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 500) {
          throw new Error(`工程 effort.engineeringBaseHours.${typeKey}.${complexityKey} 必须是非负数（不超过 500）。`);
        }
        nested[complexityKey as TaskComplexity] = value;
      }
      table[typeKey] = nested;
    }
    result.engineeringBaseHours = table;
  }
  return result;
}

export const SCHEMA_VERSION = 1;
export const RESOURCE_VERSION = '0.5.0';
export const SUPPORTED_RESOURCE_VERSIONS = ['0.4.0', '0.5.0'] as const;
export const META = '.tiller/project.json';
export const GITHUB_TEMPLATE = '.github/pull_request_template.md';
export const GITLAB_TEMPLATE = '.gitlab/merge_request_templates/Default.md';
export const PR_TEMPLATE = GITHUB_TEMPLATE;
export const RULES = [
  'rules/index.md', 'rules/core.md',
  'rules/activities/requirements.md', 'rules/activities/design.md',
  'rules/activities/implementation.md', 'rules/activities/delivery.md',
  'rules/quality/documents.md', 'rules/quality/code.md', 'rules/quality/verification.md',
] as const;
export const SHARED_RESOURCES = [...RULES, 'usage.md'] as const;
export const PREVIOUS_MANAGED = ['AGENTS.md', '.gitignore', '.tiller/index.md', ...SHARED_RESOURCES.map(name => `.tiller/${name}`)];
export const PLATFORM_TEMPLATES: Record<ProjectPlatform, readonly string[]> = {
  github: [GITHUB_TEMPLATE],
  gitlab: [GITLAB_TEMPLATE],
  both: [GITHUB_TEMPLATE, GITLAB_TEMPLATE],
};
export const REQUIRED_MANAGED = [...PREVIOUS_MANAGED, GITHUB_TEMPLATE];

export function normalizePlatform(value: unknown): ProjectPlatform {
  if (value === undefined) return 'github';
  if (value === 'github' || value === 'gitlab' || value === 'both') return value;
  throw new Error('工程平台必须为 github、gitlab 或 both。');
}

export function templatePathsForPlatform(platform: ProjectPlatform = 'github'): string[] {
  return [...PLATFORM_TEMPLATES[platform]];
}

export function managedFilesForPlatform(platform: ProjectPlatform = 'github'): string[] {
  return [...PREVIOUS_MANAGED, ...templatePathsForPlatform(platform)];
}

export function parseInitBaseline(value: unknown): InitBaseline {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('初始化基线标记格式无效。');
  }
  const baseline = value as Record<string, unknown>;
  if (typeof baseline.id !== 'string' || !/^[0-9]{8}-tiller-init$/u.test(baseline.id) ||
      typeof baseline.branch !== 'string' || !baseline.branch.trim() || baseline.branch.length > 200 ||
      typeof baseline.commit !== 'string' || !/^[a-f0-9]{7,64}$/u.test(baseline.commit)) {
    throw new Error('初始化基线标记不完整或无效。');
  }
  if (baseline.head !== undefined && (typeof baseline.head !== 'string' || !/^[a-f0-9]{40,64}$/u.test(baseline.head))) {
    throw new Error('初始化基线 head 标记无效。');
  }
  return {
    id: baseline.id,
    branch: baseline.branch,
    commit: baseline.commit,
    ...(baseline.head === undefined ? {} : { head: baseline.head }),
  };
}

export function parseMetadata(text: string): ProjectMetadata {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('工程元信息不是有效 JSON。'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('工程元信息格式无效。');
  const data = value as Record<string, unknown>;
  if (data.schemaVersion !== SCHEMA_VERSION || !SUPPORTED_RESOURCE_VERSIONS.includes(data.resourceVersion as typeof SUPPORTED_RESOURCE_VERSIONS[number])) {
    throw new Error('工程格式或资源版本不受支持；仅支持当前契约，原有资料保持不变。');
  }
  if (data.mode !== 'project' && data.mode !== 'workspace') throw new Error('工程管理方式无效。');
  const platform = normalizePlatform(data.platform);
  if (data.verify !== undefined) normalizeVerifyConfig(data.verify, '工程');
  if (data.timing !== undefined) data.timing = normalizeProjectTimingConfig(data.timing);
  if (data.effort !== undefined) data.effort = normalizeProjectEffortConfig(data.effort);
  if (data.initBaseline !== undefined) {
    data.initBaseline = parseInitBaseline(data.initBaseline);
  }
  const repositories = readRepositoryRecords({
    repositories: data.repositories,
    repositoryPaths: (data as { repositoryPaths?: unknown }).repositoryPaths,
  });
  validateRepositoryMappings({ mode: data.mode, repositories, resourceVersion: data.resourceVersion as string });
  data.repositories = repositories;
  delete (data as { repositoryPaths?: unknown }).repositoryPaths;
  if (typeof data.createdAt !== 'string' || !Number.isFinite(Date.parse(data.createdAt))) throw new Error('工程创建时间无效。');
  if (!data.managedFiles || typeof data.managedFiles !== 'object' || Array.isArray(data.managedFiles)) {
    throw new Error('受管文件依据缺失。');
  }
  const managed = data.managedFiles as Record<string, unknown>;
  const keys = Object.keys(managed).sort();
  const sameSet = (expected: string[]) => keys.length === expected.length && expected.every((name, index) => name === keys[index]);
  const templateOptions = platform === 'both'
    ? [[], [GITHUB_TEMPLATE], [GITLAB_TEMPLATE], [GITHUB_TEMPLATE, GITLAB_TEMPLATE]]
    : [[], [platform === 'gitlab' ? GITLAB_TEMPLATE : GITHUB_TEMPLATE]];
  const acceptedSets = templateOptions.map(templates => [...PREVIOUS_MANAGED, ...templates].sort());
  if (!acceptedSets.some(sameSet) ||
      keys.some(name => typeof managed[name] !== 'string' || !/^[0-9a-f]{64}$/u.test(managed[name] as string))) {
    throw new Error('受管文件依据不完整或含不支持的文件。');
  }
  return data as unknown as ProjectMetadata;
}
