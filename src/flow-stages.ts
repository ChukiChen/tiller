import {
  type FlowConfirmation, type FlowSize, type FlowStage, type FlowTask, type FlowType,
  type StageEvidence, type StageId, type StageStatus, type TaskStage, type TaskStageRecord,
} from './flow-types.js';

export interface StageBlueprintEntry {
  id: StageId;
  required: boolean;
}

export const STAGE_NAMES: Record<StageId, string> = {
  requirements: '需求确认',
  design: '设计确认',
  cases: '用例设计',
  'baseline-fail': '基线失败先行',
  verify: '测试验证',
  review: '独立评审',
  acceptance: '交付验收',
};

const DEFAULT_PENDING_SUMMARIES: Record<StageId, string> = {
  requirements: '待确认需求',
  design: '待确认设计',
  cases: '待补充全局用例',
  'baseline-fail': '待执行基线失败验证',
  verify: '待执行验证',
  review: '待完成独立评审',
  acceptance: '待交付验收',
};

const req = (id: StageId): StageBlueprintEntry => ({ id, required: true });
const opt = (id: StageId): StageBlueprintEntry => ({ id, required: false });

const CODE_STANDARD: readonly StageBlueprintEntry[] = [
  req('requirements'), req('design'), req('cases'), req('verify'), opt('review'), req('acceptance'),
];
const CODE_SMALL: readonly StageBlueprintEntry[] = [
  req('requirements'), req('cases'), req('verify'), opt('review'), req('acceptance'),
];
const BUGFIX_STANDARD: readonly StageBlueprintEntry[] = [
  req('requirements'), req('design'), req('cases'), req('baseline-fail'), req('verify'), opt('review'), req('acceptance'),
];
const BUGFIX_SMALL: readonly StageBlueprintEntry[] = [
  req('requirements'), req('cases'), req('baseline-fail'), req('verify'), opt('review'), req('acceptance'),
];
const MIGRATION_STANDARD: readonly StageBlueprintEntry[] = [
  req('requirements'), req('design'), req('cases'), req('verify'), req('review'), req('acceptance'),
];
const OPERATIONS_STANDARD: readonly StageBlueprintEntry[] = [
  req('requirements'), req('design'), opt('cases'), req('verify'), opt('review'), req('acceptance'),
];
const OPERATIONS_SMALL: readonly StageBlueprintEntry[] = [
  req('requirements'), req('verify'), opt('review'), req('acceptance'),
];
const VALIDATION_ALL: readonly StageBlueprintEntry[] = [
  req('requirements'), req('cases'), req('verify'), opt('review'), req('acceptance'),
];
const REVIEW_ALL: readonly StageBlueprintEntry[] = [
  req('requirements'), req('review'), req('acceptance'),
];
const DOC_ALL: readonly StageBlueprintEntry[] = [
  req('requirements'), opt('review'), req('acceptance'),
];
const ANALYSIS_ALL: readonly StageBlueprintEntry[] = [
  req('requirements'), opt('design'), opt('review'), req('acceptance'),
];
const RESEARCH_ALL: readonly StageBlueprintEntry[] = [
  req('requirements'), opt('verify'), opt('review'), req('acceptance'),
];

/**
 * Pure declarative stage blueprint matrix covering all 11 FlowType values across small/standard sizes.
 * Tasks snapshot this list into `state.json` on `start`, avoiding a heavy runtime workflow engine.
 */
export const STAGE_BLUEPRINTS: Record<FlowType, Record<FlowSize, readonly StageBlueprintEntry[]>> = {
  feature: { standard: CODE_STANDARD, small: CODE_SMALL },
  improvement: { standard: CODE_STANDARD, small: CODE_SMALL },
  bugfix: { standard: BUGFIX_STANDARD, small: BUGFIX_SMALL },
  migration: { standard: MIGRATION_STANDARD, small: CODE_SMALL },
  operations: { standard: OPERATIONS_STANDARD, small: OPERATIONS_SMALL },
  validation: { standard: VALIDATION_ALL, small: VALIDATION_ALL },
  review: { standard: REVIEW_ALL, small: REVIEW_ALL },
  requirements: { standard: DOC_ALL, small: DOC_ALL },
  documentation: { standard: DOC_ALL, small: DOC_ALL },
  analysis: { standard: ANALYSIS_ALL, small: ANALYSIS_ALL },
  research: { standard: RESEARCH_ALL, small: RESEARCH_ALL },
};

export function stageBlueprint(type: FlowType, size: FlowSize): readonly StageBlueprintEntry[] {
  return STAGE_BLUEPRINTS[type][size];
}

export function createInitialStages(type: FlowType, size: FlowSize, createdAt: string): TaskStageRecord[] {
  return stageBlueprint(type, size).map(entry => ({
    id: entry.id,
    name: STAGE_NAMES[entry.id],
    required: entry.required,
    status: entry.required ? 'pending' : 'skipped',
    attempts: 0,
    updatedAt: createdAt,
    summary: entry.required ? DEFAULT_PENDING_SUMMARIES[entry.id] : '按需执行',
  }));
}

export function findStage(task: Pick<FlowTask, 'stages'>, id: StageId): TaskStageRecord | undefined {
  return task.stages.find(item => item.id === id);
}

export function hasStage(task: Pick<FlowTask, 'stages'>, id: StageId): boolean {
  return findStage(task, id) !== undefined;
}

export function stageRequired(task: Pick<FlowTask, 'stages'>, id: StageId): boolean {
  return findStage(task, id)?.required === true;
}

export function bumpStageAttempt(stages: readonly TaskStageRecord[], id: StageId, at: string): TaskStageRecord[] {
  return stages.map(item => item.id === id
    ? { ...item, attempts: item.attempts + 1, updatedAt: at }
    : item);
}

export interface StageEvaluationFacts {
  requirements: {
    status: StageStatus;
    confirmation?: FlowConfirmation;
    summary: string;
  };
  design: {
    status: StageStatus;
    confirmation?: FlowConfirmation;
    summary: string;
  };
  cases: {
    status: StageStatus;
    summary: string;
    matched?: number;
    total?: number;
  };
  baselineFail: {
    status: StageStatus;
    summary: string;
    baseline?: string;
    runs?: number;
    completedAt?: string;
  };
  verify: {
    status: StageStatus;
    summary: string;
    covered?: number;
    total?: number;
    runs?: number;
    tree?: string;
    completedAt?: string;
  };
  review: {
    status: StageStatus;
    summary: string;
    by?: string;
    openBlockers?: number;
    completedAt?: string;
  };
  acceptance: {
    status: StageStatus;
    confirmation?: FlowConfirmation;
    summary: string;
  };
}

function confirmationEvidence(confirmation: FlowConfirmation | undefined): StageEvidence | undefined {
  if (!confirmation) return undefined;
  return {
    ...(confirmation.by ? { by: confirmation.by } : {}),
    commit: confirmation.commit,
    subject: confirmation.subject,
  };
}

function updatedStage(
  previous: TaskStageRecord,
  status: StageStatus,
  summary: string,
  options: { updatedAt?: string; completedAt?: string; evidence?: StageEvidence } = {},
): TaskStageRecord {
  const completedAt = status === 'passed'
    ? (options.completedAt ?? previous.completedAt)
    : undefined;
  const updatedAt = options.updatedAt ?? completedAt ?? previous.updatedAt;
  return {
    id: previous.id,
    name: previous.name,
    required: previous.required,
    status,
    attempts: previous.attempts,
    ...(updatedAt ? { updatedAt } : {}),
    ...(completedAt ? { completedAt } : {}),
    summary,
    ...(options.evidence && Object.keys(options.evidence).length ? { evidence: options.evidence } : {}),
  };
}

export function applyStageFacts(
  stages: readonly TaskStageRecord[],
  facts: StageEvaluationFacts,
): TaskStageRecord[] {
  return stages.map(entry => {
    switch (entry.id) {
      case 'requirements': {
        const confirmation = facts.requirements.confirmation;
        const evidence = confirmationEvidence(confirmation);
        return updatedStage(entry, facts.requirements.status, facts.requirements.summary, {
          ...(confirmation?.at ? { updatedAt: confirmation.at, completedAt: confirmation.at } : {}),
          ...(evidence ? { evidence } : {}),
        });
      }
      case 'design': {
        const confirmation = facts.design.confirmation;
        const evidence = confirmationEvidence(confirmation);
        return updatedStage(entry, facts.design.status, facts.design.summary, {
          ...(confirmation?.at ? { updatedAt: confirmation.at, completedAt: confirmation.at } : {}),
          ...(evidence ? { evidence } : {}),
        });
      }
      case 'cases': {
        const evidence: StageEvidence | undefined = facts.cases.total !== undefined
          ? {
              ...(facts.cases.matched !== undefined ? { coveredCriteria: facts.cases.matched } : {}),
              totalCriteria: facts.cases.total,
            }
          : undefined;
        return updatedStage(entry, facts.cases.status, facts.cases.summary, {
          ...(evidence ? { evidence } : {}),
        });
      }
      case 'baseline-fail': {
        const evidence: StageEvidence | undefined = (facts.baselineFail.baseline || facts.baselineFail.runs !== undefined)
          ? {
              ...(facts.baselineFail.baseline ? { baseline: facts.baselineFail.baseline } : {}),
              ...(facts.baselineFail.runs !== undefined ? { runs: facts.baselineFail.runs } : {}),
            }
          : undefined;
        return updatedStage(entry, facts.baselineFail.status, facts.baselineFail.summary, {
          ...(facts.baselineFail.completedAt ? { updatedAt: facts.baselineFail.completedAt, completedAt: facts.baselineFail.completedAt } : {}),
          ...(evidence ? { evidence } : {}),
        });
      }
      case 'verify': {
        const evidence: StageEvidence | undefined = (facts.verify.total !== undefined || facts.verify.runs !== undefined || facts.verify.tree)
          ? {
              ...(facts.verify.covered !== undefined ? { coveredCriteria: facts.verify.covered } : {}),
              ...(facts.verify.total !== undefined ? { totalCriteria: facts.verify.total } : {}),
              ...(facts.verify.runs !== undefined ? { runs: facts.verify.runs } : {}),
              ...(facts.verify.tree ? { tree: facts.verify.tree } : {}),
            }
          : undefined;
        return updatedStage(entry, facts.verify.status, facts.verify.summary, {
          ...(facts.verify.completedAt ? { updatedAt: facts.verify.completedAt, completedAt: facts.verify.completedAt } : {}),
          ...(evidence ? { evidence } : {}),
        });
      }
      case 'review': {
        const evidence: StageEvidence | undefined = (facts.review.by || facts.review.openBlockers !== undefined)
          ? {
              ...(facts.review.by ? { by: facts.review.by } : {}),
              ...(facts.review.openBlockers !== undefined ? { openBlockers: facts.review.openBlockers } : {}),
            }
          : undefined;
        return updatedStage(entry, facts.review.status, facts.review.summary, {
          ...(facts.review.completedAt ? { updatedAt: facts.review.completedAt, completedAt: facts.review.completedAt } : {}),
          ...(evidence ? { evidence } : {}),
        });
      }
      case 'acceptance': {
        const confirmation = facts.acceptance.confirmation;
        const evidence = confirmationEvidence(confirmation);
        return updatedStage(entry, facts.acceptance.status, facts.acceptance.summary, {
          ...(confirmation?.at ? { updatedAt: confirmation.at, completedAt: confirmation.at } : {}),
          ...(evidence ? { evidence } : {}),
        });
      }
    }
  });
}

export function deriveFlowStage(
  terminal: TaskStage | null,
  stages: readonly TaskStageRecord[],
  verificationIssues: readonly string[],
  designText: string,
): TaskStage {
  if (terminal) return terminal;
  const byId = new Map(stages.map(item => [item.id, item]));
  const reqStage = byId.get('requirements');
  if (!reqStage || reqStage.status !== 'passed') {
    return reqStage?.status === 'invalidated'
      ? { stage: '已开始', reason: '需求确认已失效：需求正文、范围或验收条件已变化，需要重新确认。' }
      : { stage: '已开始', reason: '任务已建立，等待需求确认。' };
  }

  const designStage = byId.get('design');
  if (designStage?.required && designStage.status !== 'passed') {
    if (!designText.trim()) return { stage: '需求已确认', reason: '需求确认有效，等待填写设计。' };
    return designStage.status === 'invalidated'
      ? { stage: '需求已确认', reason: '设计确认已失效：需求或设计正文已变化，需要重新确认。' }
      : { stage: '需求已确认', reason: '需求确认有效，等待设计确认。' };
  }
  if (designStage && !designStage.required && designStage.status === 'invalidated') {
    return { stage: '需求已确认', reason: '设计确认已失效：需求或设计正文已变化，需要重新确认。' };
  }

  const designConfirmed = designStage?.status === 'passed';
  const fallback: FlowStage = designConfirmed ? '设计已确认' : '需求已确认';

  const baselineStage = byId.get('baseline-fail');
  const verifyStage = byId.get('verify');
  const casesStage = byId.get('cases');
  const needsVerification = Boolean(verifyStage?.required || casesStage?.required || baselineStage?.required);
  if (needsVerification) {
    if (verificationIssues.length) {
      const shown = verificationIssues.slice(0, 3).join('；');
      const rest = verificationIssues.length > 3 ? `；另有 ${verificationIssues.length - 3} 项` : '';
      return { stage: fallback, reason: `验证未通过或已失效：${shown}${rest}。` };
    }
  }

  const reviewStage = byId.get('review');
  if (reviewStage) {
    if (reviewStage.required && reviewStage.status !== 'passed') {
      return reviewStage.status === 'failed'
        ? { stage: needsVerification ? '已验证' : fallback, reason: reviewStage.summary }
        : { stage: needsVerification ? '已验证' : fallback, reason: '等待完成独立评审。' };
    }
    if (!reviewStage.required && reviewStage.status === 'failed') {
      return { stage: needsVerification ? '已验证' : fallback, reason: reviewStage.summary };
    }
  }

  const readyStage: FlowStage = (needsVerification || verifyStage?.status === 'passed') ? '已验证' : fallback;
  const acceptanceStage = byId.get('acceptance');
  if (!acceptanceStage || acceptanceStage.status === 'pending') {
    const readyReason = needsVerification
      ? (reviewStage?.required ? '验证与独立评审有效，等待交付验收。' : '验证有效，等待交付验收。')
      : reviewStage?.required
        ? '独立评审通过，等待交付验收。'
        : designConfirmed
          ? '设计确认有效，等待交付验收。'
          : '需求确认有效，等待交付验收。';
    return { stage: readyStage, reason: readyReason };
  }
  if (acceptanceStage.status === 'invalidated') {
    return { stage: readyStage, reason: '交付验收已失效：交付内容已变化，需要重新验收。' };
  }
  return { stage: '已验收', reason: '交付验收有效。' };
}
