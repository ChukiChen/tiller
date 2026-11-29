import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { branchNameIssue } from './branch-conventions.js';
import {
  fallbackTestReference, readCaseLibrary, regressionWarnings, sameTestReference,
  type CaseLibrary, type GlobalCase,
} from './cases.js';
import { commitMessageWarnings } from './commit-conventions.js';
import { readTextIfExists, withProjectLock } from './files.js';
import { resolveTaskCheckout } from './project-root.js';
import { releaseChecklist } from './release.js';
import {
  codeType, designSubject, designSyncIssues, designSyncRequiredMessage, excludedPath, expectedSubject, inScope,
  markdownLines, markdownMeaningfulLines, readTask, recordSafety, referencedSpecPaths, requirementsSubject,
  requiresDesign, retryStopMessage, retryStops, specMountIssues, specOverflowMessage, specRequirementSyncIssue,
  specSyncCodeType, specTopicLinkIssues, specTopicUnlinkedMessage, subSectionBody, taskRecordPath, terminalStage,
} from './flow-doc.js';
import {
  changedCasesSinceBase, changedFiles, createFlowGitSnapshot, fileChangedSinceCommit, matchesPreExisting,
  scopedWorkingChanges, snapshotCommitExists, snapshotStatus, testExists, treeDigest, treeDigestAtCommit,
  weakensTests, type FlowGitSnapshot,
} from './flow-git.js';
import {
  applyStageFacts, deriveFlowStage, hasStage, stageRequired,
  type StageEvaluationFacts,
} from './flow-stages.js';
import {
  CONFIRMATION_LABELS, STABLE_REQUIREMENT_PREFIX,
  type FlowCheck, type FlowCheckOptions, type FlowConfirmation, type FlowCriterion, type FlowGate,
  type FlowTask, type FlowVerification, type StageStatus, type TaskStage, type TaskStageRecord,
} from './flow-types.js';

function taskDesignThinWarnings(task: FlowTask): string[] {
  const structured = task.meta.format === 'structured' || /^###\s+(?:方案|失败处理|取舍|影响与风险|验证入口)\s*$/mu.test(task.design);
  if (!requiresDesign(task) || !structured) return [];
  const fields = /^###\s+(?:失败处理|验证入口)\s*$/mu.test(task.design)
    ? ['方案', '失败处理', '取舍', '影响与风险', '验证入口'] as const
    : ['方案', '取舍', '影响与风险'] as const;
  return fields
    .filter(field => markdownMeaningfulLines(subSectionBody(task.design, field)).length === 0)
    .map(field => `任务设计“${field}”仅空白或占位：\`${task.path}\`。`);
}

function businessScopeDeliveryPathWarnings(task: FlowTask): string[] {
  const body = subSectionBody(task.requirement, '业务范围');
  if (!body) return [];
  const paths = new Set<string>();
  let inDo = false;
  for (const raw of markdownLines(body)) {
    const line = raw.trim();
    if (/^[-*+]\s*做\s*[:：]/u.test(line)) inDo = true;
    else if (/^[-*+]\s*(?:不做|假设与待确认)\s*[:：]/u.test(line)) { inDo = false; continue; }
    if (!inDo) continue;
    const content = line.replace(/^[-*+]\s*/u, '');
    const matcher = /(?:^|[\s`（(、，,：:])((?:\.tiller|src|test|resources|scripts)\/[^\s`，。；;、）)]+|(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.<>-]+\.(?:ts|mjs|cjs|js|md|json|ya?ml))/gu;
    for (const match of content.matchAll(matcher)) paths.add(match[1]!.replace(/[),.;:]+$/u, ''));
  }
  return [...paths].map(relative =>
    `需求“业务范围·做”包含交付路径 \`${relative}\`；业务范围应写约束，交付路径请只记录在任务范围（--target）：\`${task.path}\`。`);
}

async function decisionsThinWarning(root: string): Promise<string | null> {
  const relative = '.tiller/specs/decisions.md';
  const content = await readTextIfExists(root, relative);
  if (content === null) return null;
  const hasDecision = content.split(/^##\s+/mu).slice(1).some(chunk => {
    const lineBreak = chunk.indexOf('\n');
    return markdownMeaningfulLines(lineBreak < 0 ? '' : chunk.slice(lineBreak + 1)).length > 0;
  });
  return hasDecision ? null : `长期决定缺少有效决定条目：\`${relative}\` 仅包含标题或引导；请补充仍约束当前实现的取舍。`;
}

function changedModuleNames(changed: string[], library: CaseLibrary): string[] {
  const modules = new Set<string>();
  for (const relative of changed) {
    const match = /^\.tiller\/(?:specs|cases)\/modules\/([^/]+)\//u.exec(relative);
    if (match) modules.add(match[1]!);
  }
  for (const entry of library.cases) {
    const references = [...entry.requirements, ...entry.tests.map(reference => reference.path)];
    if (!references.some(reference => changed.some(relative => relative === reference || relative.startsWith(`${reference}/`)))) continue;
    for (const module of entry.modules) modules.add(module);
  }
  return [...modules].sort();
}

function writebackModuleNames(task: FlowTask, changed: string[], library: CaseLibrary): string[] {
  const modules = new Set(changedModuleNames(changed, library));
  for (const relative of task.meta.scope) {
    const match = /^\.tiller\/specs\/modules\/([^/]+)/u.exec(relative);
    if (match) modules.add(match[1]!);
  }
  return [...modules].sort();
}

function writebackWarning(task: FlowTask, changed: string[], library: CaseLibrary): string {
  const modules = writebackModuleNames(task, changed, library);
  const suggestions = modules.length
    ? modules.slice(0, 2).flatMap(module => [
        `\`.tiller/specs/modules/${module}/requirements.md\`（“## <能力>” + 稳定行为/边界）`,
        `\`.tiller/specs/modules/${module}/design.md\`（“## <方案>” + 取舍与影响）`,
      ])
    : [
        '`.tiller/specs/requirements.md`（“## <能力>” + 目标/边界）',
        '`.tiller/specs/decisions.md`（“## <问题>” + 决定/代价）',
        '`.tiller/context/project.md`（“## 当前状态” + 入口/限制）',
      ];
  return `未检测到任务基线后的 \`.tiller/specs/\` 或 \`.tiller/context/\` 回写；如本次形成长期结论，建议回写：${suggestions.join('；')}。纯过程性变更可忽略。`;
}

function requirementBackedBySpecs(task: FlowTask): boolean {
  return task.meta.size === 'small' && codeType(task.meta) && task.meta.requirementFile !== undefined
    && task.meta.requirementFile.startsWith(STABLE_REQUIREMENT_PREFIX);
}

async function moduleDesignThinWarnings(root: string, changed: string[], library: CaseLibrary): Promise<string[]> {
  const warnings: string[] = [];
  for (const module of changedModuleNames(changed, library)) {
    const relative = `.tiller/specs/modules/${module}/design.md`;
    const content = await readTextIfExists(root, relative);
    if (content !== null && markdownMeaningfulLines(content).length === 0) {
      warnings.push(`模块 design.md 仅有标题或占位，没有可执行设计：\`${relative}\`。`);
    }
  }
  return warnings;
}

function businessChange(relative: string): boolean {
  return !relative.startsWith('.tiller/') && !relative.startsWith('.git/')
    && relative !== 'AGENTS.md' && relative !== 'README.md' && !relative.startsWith('docs/');
}

async function unchangedPreExisting(root: string, task: FlowTask, relative: string): Promise<boolean> {
  const expected = task.meta.preExisting[relative];
  if (expected === undefined) return false;
  return await matchesPreExisting(root, expected, relative);
}

async function processHygieneIssues(
  root: string,
  id: string,
  task: FlowTask,
  historicalAccepted: boolean,
  snapshot: FlowGitSnapshot,
): Promise<string[]> {
  const issues: string[] = [];
  if (requiresDesign(task)) {
    const design = [...task.confirmations].reverse().find(item => item.gate === 'design' && item.subject === designSubject(task));
    if (design) {
      const early = task.verifications.filter(run => Date.parse(run.at) < Date.parse(design.at));
      if (early.length) {
        const tests = [...new Set(early.map(run => run.test))].slice(0, 3).join('、');
        issues.push(`过程卫生：standard 任务在有效设计确认前已有 verify（${tests}${early.length > 3 ? ' 等' : ''}）；请先完成设计确认，再记录实现侧验证。`);
      }
    }
  }
  if (historicalAccepted) return issues;
  const latest = [...task.confirmations].reverse().find(item => item.commit !== 'no-git');
  if (!latest) return issues;
  const changed = await scopedWorkingChanges(root, task.meta.scope, id, snapshot);
  if (changed === null) return issues;
  const business: string[] = [];
  for (const relative of changed) {
    if (businessChange(relative) && !await unchangedPreExisting(root, task, relative)) business.push(relative);
  }
  if (!business.length) return issues;
  const labels = [...new Set(task.confirmations.filter(item => item.commit === latest.commit).map(item => CONFIRMATION_LABELS[item.gate]))].join('、');
  const shown = business.slice(0, 8).join('、');
  issues.push(`过程卫生：${labels}确认提交 ${latest.commit.slice(0, 12)} 后，工作区仍有未提交业务改动：${shown}${business.length > 8 ? ` 等 ${business.length} 项` : ''}。请先提交或移出本任务。`);
  return issues;
}

export function latestAcceptance(task: Pick<FlowTask, 'confirmations' | 'closures'>): FlowConfirmation | undefined {
  const reopenedAt = [...task.closures].reverse().find(item => item.action === 'reopen');
  return [...task.confirmations].reverse().find(item => item.gate === 'acceptance'
    && (!reopenedAt || Date.parse(item.at) > Date.parse(reopenedAt.at)));
}

export function confirmedAcceptance(task: FlowTask): FlowConfirmation | undefined {
  const acceptance = latestAcceptance(task);
  return acceptance && acceptance.subject === expectedSubject(task, 'acceptance', acceptance.commit)
    ? acceptance : undefined;
}

interface EvaluationContext { tree: string; commit?: string; warning?: string }

async function evaluationContext(
  root: string,
  id: string,
  task: FlowTask,
  snapshot: FlowGitSnapshot,
  ignoreAcceptance = false,
): Promise<EvaluationContext> {
  const acceptance = ignoreAcceptance ? undefined : confirmedAcceptance(task);
  if (acceptance && acceptance.commit !== 'no-git') {
    const available = await snapshotCommitExists(snapshot, acceptance.commit);
    if (available) {
      const tree = await treeDigestAtCommit(root, task.meta.scope, id, acceptance.commit);
      if (tree) {
        snapshot.endpoint = acceptance.commit;
        return { tree, commit: acceptance.commit };
      }
    }
    return {
      tree: await treeDigest(root, task.meta.scope, id, snapshot),
      warning: `无法读取验收提交 ${acceptance.commit}，已回退到当前工作区检查。`,
    };
  }
  return { tree: await treeDigest(root, task.meta.scope, id, snapshot) };
}

function criterionCasePhase(task: FlowTask): boolean {
  const requirement = [...task.confirmations].reverse().find(item => item.gate === 'requirements');
  if (!requirement || requirement.subject !== requirementsSubject(task)) return false;
  if (!requiresDesign(task)) return true;
  const design = [...task.confirmations].reverse().find(item => item.gate === 'design');
  return design !== undefined && design.subject === designSubject(task);
}

async function verificationProblem(
  root: string,
  criterion: string,
  run: FlowVerification,
  currentTree: string,
  options: FlowCheckOptions,
  contentCommit?: string,
): Promise<string | null> {
  if (run.result !== 'passed') return `${criterion} 最新验证结果为 ${run.result}。`;
  if (run.tree !== currentTree) return `${criterion} 的验证已过期：记录时的代码树与当前工作树不同（范围内代码已变化）。`;
  if (!(await testExists(root, run.test, contentCommit))) return `${criterion} 的测试引用不存在：${run.test}`;
  const missingReportReason = run.source === 'reported' && !run.reason;
  if (missingReportReason) return `${criterion} 的外部报告缺少理由；请重新记录并写明 --reason。`;
  if (run.source === 'reported' && options.allowReported !== true) {
    const detail = run.reason ? `：${run.reason}` : '（未记录理由）';
    return `${criterion} 的验证未实际执行（外部报告）${detail}；确认事实后使用 --allow-reported 放行。`;
  }
  if (run.source === 'executed' && run.evidence !== 'verified') {
    return `${criterion} 的验证未核实：命令输出中没有可确认的通过测试记录。`;
  }
  return null;
}

interface CriterionEvaluation {
  id: string;
  covered: boolean;
  caseLinked: boolean;
  expired: boolean;
  test?: string;
  cases?: string[];
  result?: string;
  commit?: string;
  issues: string[];
}

async function evaluateCriterion(
  root: string,
  task: FlowTask,
  criterion: FlowCriterion,
  library: CaseLibrary,
  options: FlowCheckOptions,
  currentTree: string,
  historicalAccepted: boolean,
  requireTests: boolean,
  getBaseChangedCases: () => Promise<readonly GlobalCase[]>,
  contentCommit?: string,
): Promise<CriterionEvaluation> {
  const requireVerify = stageRequired(task, 'verify');
  const requireCases = stageRequired(task, 'cases');
  const issues: string[] = [];
  const runs = task.verifications.filter(item => item.criterion === criterion.id && !item.expectFail);
  const latest = runs.at(-1);

  if (!requireVerify && !latest) {
    return { id: criterion.id, covered: true, caseLinked: false, expired: false, issues };
  }

  const linked = new Map<string, GlobalCase>();
  for (const caseId of latest?.cases ?? []) {
    const entry = library.cases.find(item => item.id === caseId);
    if (entry) linked.set(entry.id, entry);
  }
  if (!latest && requireCases) {
    for (const entry of await getBaseChangedCases()) {
      linked.set(entry.id, entry);
    }
  }
  const mapped = [...linked.values()];
  const designRequired = requireCases && criterionCasePhase(task) && !historicalAccepted;
  if (designRequired && !latest && !mapped.length) {
    issues.push(`${criterion.id} 未绑定全局用例；先用 case add 把验收条件转为用例，并在测试名中引用用例编号。`);
  }
  let caseCoverage = true;
  if (designRequired && requireTests) {
    for (const entry of mapped) {
      if (!entry.tests.length) {
        caseCoverage = false;
        issues.push(`${criterion.id} 的用例 ${entry.id} 待实现：尚无测试名引用该用例。`);
        continue;
      }
      let valid = false;
      let problem = false;
      for (const reference of entry.tests) {
        const testRun = [...runs].reverse().find(run => sameTestReference(run.test, reference));
        if (!testRun) continue;
        const found = await verificationProblem(root, criterion.id, testRun, currentTree, options, contentCommit);
        if (found) {
          problem = true;
          issues.push(`${criterion.id} 的用例 ${entry.id}：${found}`);
        } else valid = true;
      }
      if (!valid && !problem) {
        caseCoverage = false;
        issues.push(`${criterion.id} 的用例 ${entry.id} 尚无当前通过且已核实的测试。`);
      } else if (problem) caseCoverage = false;
    }
  }
  let runValid = true;
  let expired = false;
  if (!latest) {
    runValid = false;
    issues.push(`${criterion.id} 尚无验证。`);
  } else {
    const found = await verificationProblem(root, criterion.id, latest, currentTree, options, contentCommit);
    if (found) {
      runValid = false;
      if (latest.tree !== currentTree) expired = true;
      issues.push(found);
    }
    if (requireCases && !latest.cases.length) {
      runValid = false;
      issues.push(`${criterion.id} 未绑定全局用例；验证测试名应引用 CASE-xxx。`);
    }
    for (const caseId of latest.cases) {
      if (!library.cases.some(entry => entry.id === caseId)) {
        runValid = false;
        issues.push(`${criterion.id} 引用的全局用例不存在：${caseId}`);
      }
    }
    for (const caseId of latest.cases) {
      const entry = linked.get(caseId) ?? library.cases.find(item => item.id === caseId);
      if (!entry) continue;
      const testPath = fallbackTestReference(latest.test)?.path;
      const testChangedAfterAcceptance = historicalAccepted && contentCommit !== undefined && testPath !== undefined
        && await fileChangedSinceCommit(root, contentCommit, testPath);
      if (latest.tree === currentTree && entry.tests.length && !testChangedAfterAcceptance
        && !entry.tests.some(reference => sameTestReference(latest.test, reference))) {
        runValid = false;
        issues.push(`${criterion.id} 的验证测试 ${latest.test} 与全局用例 ${entry.id} 的测试引用不一致。`);
      }
    }
  }
  const covered = runValid && caseCoverage;
  const caseLinked = Boolean(mapped.length || (latest?.cases.length ?? 0) > 0);
  return {
    id: criterion.id, covered, caseLinked, expired,
    ...(latest ? { test: latest.test, cases: latest.cases, result: latest.result, commit: latest.commit } : {}),
    issues: [...new Set(issues)],
  };
}

interface BaselineEvaluation {
  valid: boolean;
  status: StageStatus;
  summary: string;
  issues: string[];
  baseline?: string;
  runs: number;
  completedAt?: string;
}

function evaluateBaselineFail(
  task: FlowTask,
  currentTree: string,
  historicalAccepted: boolean,
): BaselineEvaluation {
  const evidence = task.verifications.filter(run => run.expectFail);
  if (!stageRequired(task, 'baseline-fail')) {
    return { valid: true, status: 'skipped', summary: '按需执行', issues: [], runs: evidence.length };
  }
  const verifiedBaseline = evidence.find(run => run.source === 'executed' && run.result === 'failed'
    && run.evidence === 'verified' && run.baseline === task.meta.base);
  if (historicalAccepted) {
    return {
      valid: true,
      status: verifiedBaseline ? 'passed' : 'pending',
      summary: verifiedBaseline ? `基线失败已核实（${verifiedBaseline.test}）` : '已按验收基线复核',
      issues: [],
      ...(verifiedBaseline?.baseline ? { baseline: verifiedBaseline.baseline } : {}),
      runs: evidence.length,
      ...(verifiedBaseline?.at ? { completedAt: verifiedBaseline.at } : {}),
    };
  }
  const issues: string[] = [];
  if (!evidence.length) {
    issues.push('bugfix 任务缺少失败先行验证：先在任务基线运行 verify --expect-fail --test "<文件::测试名>"。');
    return { valid: false, status: 'pending', summary: '待执行基线失败验证', issues, runs: 0 };
  }
  if (!verifiedBaseline) {
    issues.push('bugfix 任务的失败先行记录未核实，或不是在任务基线上运行。');
    return { valid: false, status: 'failed', summary: '基线失败记录未核实或基线不匹配', issues, runs: evidence.length };
  }
  const currentPass = task.verifications.some(run => !run.expectFail && run.source === 'executed'
    && run.result === 'passed' && run.evidence === 'verified' && run.tree === currentTree
    && sameTestReference(run.test, verifiedBaseline.test));
  if (!currentPass) {
    issues.push(`bugfix 任务的失败先行测试 ${verifiedBaseline.test} 在当前代码缺少已核实的通过记录。`);
  }
  return {
    valid: currentPass,
    status: 'passed',
    summary: `基线失败已核实（${verifiedBaseline.test}）`,
    issues,
    ...(verifiedBaseline.baseline ? { baseline: verifiedBaseline.baseline } : {}),
    runs: evidence.length,
    completedAt: verifiedBaseline.at,
  };
}

function buildStageFacts(
  task: FlowTask,
  criteriaResults: readonly CriterionEvaluation[],
  baseline: BaselineEvaluation,
  currentTree: string,
): StageEvaluationFacts {
  const reqConf = [...task.confirmations].reverse().find(item => item.gate === 'requirements');
  const reqValid = reqConf !== undefined && reqConf.subject === requirementsSubject(task);
  const reqStatus: StageStatus = !reqConf ? 'pending' : reqValid ? 'passed' : 'invalidated';
  const reqSummary = !reqConf
    ? '待确认需求'
    : reqValid
      ? `${reqConf.by ?? '已确认'} 已确认（${reqConf.commit.slice(0, 12)}）`
      : '需求确认已失效，需重新确认';

  const designRequired = stageRequired(task, 'design');
  const designConf = [...task.confirmations].reverse().find(item => item.gate === 'design');
  const designValid = designConf !== undefined && designConf.subject === designSubject(task);
  const designStatus: StageStatus = !designConf
    ? (designRequired ? 'pending' : 'skipped')
    : designValid ? 'passed' : 'invalidated';
  const designSummary = !designConf
    ? (designRequired ? '待确认设计' : '按需执行')
    : designValid
      ? `${designConf.by ?? '已确认'} 已确认（${designConf.commit.slice(0, 12)}）`
      : '设计确认已失效，需重新确认';

  const casesRequired = stageRequired(task, 'cases');
  const totalCriteria = task.criteria.length;
  const linkedCount = criteriaResults.filter(item => item.caseLinked).length;
  const casesStatus: StageStatus = !casesRequired
    ? (linkedCount > 0 ? 'passed' : 'skipped')
    : totalCriteria > 0 && linkedCount === totalCriteria ? 'passed'
      : linkedCount > 0 ? 'in_progress' : 'pending';
  const casesSummary = !casesRequired
    ? (linkedCount > 0 ? `已关联 ${linkedCount}/${totalCriteria} 条 AC 用例` : '按需执行')
    : linkedCount === totalCriteria && totalCriteria > 0
      ? `全部 ${totalCriteria} 条 AC 已关联全局用例`
      : `已关联 ${linkedCount}/${totalCriteria} 条 AC 全局用例`;

  const verifyRequired = stageRequired(task, 'verify');
  const nonBaselineRuns = task.verifications.filter(run => !run.expectFail);
  const latestRun = nonBaselineRuns.at(-1);
  const coveredCount = criteriaResults.filter(item => item.covered).length;
  const anyExpired = criteriaResults.some(item => item.expired);
  const verifyAllPassed = totalCriteria > 0 && coveredCount === totalCriteria && baseline.valid;
  let verifyStatus: StageStatus;
  let verifySummary: string;
  if (!verifyRequired && !nonBaselineRuns.length) {
    verifyStatus = 'skipped';
    verifySummary = '按需执行';
  } else if (!nonBaselineRuns.length) {
    verifyStatus = 'pending';
    verifySummary = '待执行验证';
  } else if (verifyAllPassed) {
    verifyStatus = 'passed';
    verifySummary = `${coveredCount}/${totalCriteria} 条 AC 验证通过并核实`;
  } else if (anyExpired) {
    verifyStatus = 'invalidated';
    verifySummary = '范围内代码变化，验证已过期';
  } else if (nonBaselineRuns.some(run => run.result !== 'passed' || (run.source === 'executed' && run.evidence !== 'verified'))) {
    verifyStatus = 'failed';
    verifySummary = `已通过 ${coveredCount}/${totalCriteria} 条 AC，存在失败或未核实记录`;
  } else {
    verifyStatus = 'in_progress';
    verifySummary = `已验证 ${coveredCount}/${totalCriteria} 条 AC`;
  }

  const reviewRequired = stageRequired(task, 'review');
  const openBlockers = task.review?.findings.filter(item => item.blocking && !item.resolved).map(item => item.id) ?? [];
  let reviewStatus: StageStatus;
  let reviewSummary: string;
  if (task.review === null) {
    reviewStatus = reviewRequired ? 'pending' : 'skipped';
    reviewSummary = reviewRequired ? '待完成独立评审' : '按需执行';
  } else if (openBlockers.length) {
    reviewStatus = 'failed';
    reviewSummary = `${openBlockers.length} 项阻塞未解决（${openBlockers.join(', ')}）`;
  } else {
    reviewStatus = 'passed';
    reviewSummary = `${task.review.by} 评审通过（无未解决阻塞项）`;
  }

  const acceptanceConf = latestAcceptance(task);
  const acceptanceValid = acceptanceConf !== undefined
    && acceptanceConf.subject === expectedSubject(task, 'acceptance', acceptanceConf.commit);
  const acceptanceStatus: StageStatus = !acceptanceConf ? 'pending' : acceptanceValid ? 'passed' : 'invalidated';
  const acceptanceSummary = !acceptanceConf
    ? '待交付验收'
    : acceptanceValid
      ? `${acceptanceConf.by ?? '已验收'} 已验收（${acceptanceConf.commit.slice(0, 12)}）`
      : '交付验收已失效，需重新验收';

  return {
    requirements: { status: reqStatus, ...(reqConf ? { confirmation: reqConf } : {}), summary: reqSummary },
    design: { status: designStatus, ...(designConf ? { confirmation: designConf } : {}), summary: designSummary },
    cases: { status: casesStatus, summary: casesSummary, matched: linkedCount, total: totalCriteria },
    baselineFail: {
      status: baseline.status, summary: baseline.summary,
      ...(baseline.baseline ? { baseline: baseline.baseline } : {}),
      runs: baseline.runs, ...(baseline.completedAt ? { completedAt: baseline.completedAt } : {}),
    },
    verify: {
      status: verifyStatus, summary: verifySummary, covered: coveredCount, total: totalCriteria,
      runs: nonBaselineRuns.length,
      ...(latestRun ? { tree: latestRun.tree, completedAt: latestRun.at } : { tree: currentTree }),
    },
    review: {
      status: reviewStatus, summary: reviewSummary,
      ...(task.review ? { by: task.review.by, openBlockers: openBlockers.length, completedAt: task.review.at } : {}),
    },
    acceptance: { status: acceptanceStatus, ...(acceptanceConf ? { confirmation: acceptanceConf } : {}), summary: acceptanceSummary },
  };
}

export async function evaluateTaskStages(
  root: string,
  id: string,
  task: FlowTask,
  options: FlowCheckOptions = {},
  precomputed?: { tree: string; snapshot?: FlowGitSnapshot },
): Promise<{ stages: TaskStageRecord[]; stage: TaskStage }> {
  const library = await readCaseLibrary(root);
  const snapshot = precomputed?.snapshot ?? createFlowGitSnapshot(root, task.meta.base, undefined, id);
  const context: EvaluationContext = precomputed
    ? { tree: precomputed.tree }
    : await evaluationContext(root, id, task, snapshot, options.ignoreAcceptance === true);
  const historicalAccepted = confirmedAcceptance(task) !== undefined && options.ignoreAcceptance !== true;
  let cachedBaseChangedCases: readonly GlobalCase[] | null = null;
  const getBaseChangedCases = async (): Promise<readonly GlobalCase[]> => {
    if (cachedBaseChangedCases === null) {
      const changed = await changedFiles(root, task.meta.base, context.commit, snapshot);
      cachedBaseChangedCases = await changedCasesSinceBase(root, task.meta.base, library.cases, changed, snapshot);
    }
    return cachedBaseChangedCases;
  };
  const criteriaResults: CriterionEvaluation[] = [];
  const verificationIssues: string[] = [];
  for (const criterion of task.criteria) {
    const evaluated = await evaluateCriterion(root, task, criterion, library, options, context.tree, historicalAccepted, true, getBaseChangedCases, context.commit);
    criteriaResults.push(evaluated);
    verificationIssues.push(...evaluated.issues);
  }
  const baseline = evaluateBaselineFail(task, context.tree, historicalAccepted);
  verificationIssues.push(...baseline.issues);
  const facts = buildStageFacts(task, criteriaResults, baseline, context.tree);
  const stages = applyStageFacts(task.stages, facts);
  const stage = deriveFlowStage(terminalStage(task), stages, [...new Set(verificationIssues)], task.design);
  return { stages, stage };
}

export async function taskStageForTask(root: string, id: string, task: FlowTask): Promise<TaskStage> {
  const { stage } = await evaluateTaskStages(root, id, task);
  return stage;
}

export async function taskStage(rootInput: string, id: string): Promise<TaskStage> {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  const task = await readTask(root, id);
  return taskStageForTask(root, id, task);
}

export async function evaluateFlow(root: string, id: string, task: FlowTask, options: FlowCheckOptions = {}): Promise<FlowCheck> {
  const issues: string[] = [];
  const warnings: string[] = [];
  const acceptance = latestAcceptance(task);
  const acceptanceConfirmed = acceptance !== undefined && acceptance.subject === expectedSubject(task, 'acceptance', acceptance.commit);
  const historicalAccepted = acceptanceConfirmed && options.ignoreAcceptance !== true;
  const requirement = [...task.confirmations].reverse().find(item => item.gate === 'requirements');
  const snapshot = createFlowGitSnapshot(root, task.meta.base, undefined, id);
  const context = await evaluationContext(root, id, task, snapshot, options.ignoreAcceptance === true);
  const currentTree = context.tree;
  if (context.warning) warnings.push(context.warning);
  if (task.preExistingIssue) warnings.push(task.preExistingIssue);
  const confirmationStates: FlowCheck['confirmations'] = [];
  for (const gate of ['requirements', 'design', 'acceptance'] as FlowGate[]) {
    const item = gate === 'acceptance'
      ? latestAcceptance(task)
      : [...task.confirmations].reverse().find(entry => entry.gate === gate);
    if (!item) { confirmationStates.push({ gate, confirmed: false, commit: '' }); continue; }
    const expected = expectedSubject(task, gate, item.commit);
    const confirmed = item.subject === expected;
    confirmationStates.push({
      gate, confirmed, ...(item.quote ? { quote: item.quote } : {}), ...(item.by ? { by: item.by } : {}),
      commit: item.commit, ...(confirmed ? {} : { issue: '确认对象已变化' }),
    });
  }
  if (!requirement) issues.push('缺少需求确认。');
  else if (requirement.subject !== requirementsSubject(task)) issues.push('需求确认后需求正文、范围或验收条件已变化，需要重新确认。');
  if (requiresDesign(task)) {
    if (!task.design.trim()) issues.push('standard 开发任务需要填写“## 设计”并确认。');
    const design = [...task.confirmations].reverse().find(item => item.gate === 'design');
    if (!design) issues.push('缺少设计确认。');
    else if (design.subject !== designSubject(task)) issues.push('设计确认后需求或设计已变化，需要重新确认。');
  } else if (hasStage(task, 'design')) {
    const design = [...task.confirmations].reverse().find(item => item.gate === 'design');
    if (design && design.subject !== designSubject(task)) {
      issues.push('设计确认后需求或设计已变化，需要重新确认。');
    }
  }
  if (!historicalAccepted) {
    const specIssues = await specMountIssues(root, task);
    if (specIssues.length) issues.push(specOverflowMessage(specIssues, referencedSpecPaths(task)));
    const topicIssues = await specTopicLinkIssues(root, task);
    if (topicIssues.length) issues.push(specTopicUnlinkedMessage(topicIssues));
    const reqSyncIssue = specRequirementSyncIssue(task);
    if (reqSyncIssue) issues.push(reqSyncIssue);
  }
  issues.push(...await processHygieneIssues(root, id, task, historicalAccepted, snapshot));
  const library = await readCaseLibrary(root);
  issues.push(...library.issues);
  warnings.push(...library.warnings);
  let specModules: string[] = [];
  try {
    specModules = (await readdir(path.join(root, '.tiller/specs/modules'), { withFileTypes: true }))
      .filter(entry => entry.isDirectory()).map(entry => entry.name);
  } catch { /* Commit format checks do not require module specs to exist. */ }
  const status = await snapshotStatus(snapshot);
  if (!(task.meta.base !== 'no-git' && status.ok && status.head === task.meta.base)) {
    warnings.push(...await commitMessageWarnings(root, task.meta.base, specModules));
  }
  const branch = status.ok ? status.branch : null;
  const branchIssue = branch ? branchNameIssue(branch, id) : null;
  if (branchIssue) warnings.push(`${branchIssue}。`);
  const changed = await changedFiles(root, task.meta.base, context.commit, snapshot);
  let cachedBaseChangedCases: readonly GlobalCase[] | null = null;
  const getBaseChangedCases = async (): Promise<readonly GlobalCase[]> => {
    if (cachedBaseChangedCases === null) {
      cachedBaseChangedCases = await changedCasesSinceBase(root, task.meta.base, library.cases, changed, snapshot);
    }
    return cachedBaseChangedCases;
  };
  let matched = 0;
  const criteriaEvaluations: CriterionEvaluation[] = [];
  const criteria: FlowCheck['criteria'] = [];
  for (const item of task.criteria) {
    const evaluated = await evaluateCriterion(root, task, item, library, options, currentTree,
      historicalAccepted, task.verifications.length > 0, getBaseChangedCases, context.commit);
    criteriaEvaluations.push(evaluated);
    issues.push(...evaluated.issues);
    if (evaluated.covered) matched++;
    criteria.push({
      id: item.id, covered: evaluated.covered,
      ...(evaluated.test ? { test: evaluated.test } : {}),
      ...(evaluated.cases ? { cases: evaluated.cases } : {}),
      ...(evaluated.result ? { result: evaluated.result } : {}),
      ...(evaluated.commit ? { commit: evaluated.commit } : {}),
    });
  }
  const baseline = evaluateBaselineFail(task, currentTree, historicalAccepted);
  issues.push(...baseline.issues);
  const failureFirstValid = baseline.valid;
  if (!historicalAccepted && specSyncCodeType(task.meta) && task.meta.size === 'standard') {
    const designSync = await designSyncIssues(root, task, changed);
    warnings.push(...designSync.warnings);
    if (designSync.issues.length) issues.push(designSyncRequiredMessage(designSync.issues, designSync.targets));
  }
  if (!historicalAccepted && changed !== null) {
    const specs = changed.filter(relative => relative === '.tiller/specs' || relative.startsWith('.tiller/specs/'));
    if ((branch === 'main' || branch === 'master') && specs.length) {
      const shown = specs.slice(0, 5).join('、');
      issues.push(`过程卫生：当前检出位于默认分支 ${branch}，相对任务基线的变更触及 .tiller/specs/（${shown}${specs.length > 5 ? ` 等 ${specs.length} 项` : ''}）。请先 start 任务，在任务 worktree 修改 specs，并随任务 PR/MR 合入；请勿在默认分支直改或直推。`);
    }
  }
  const changedOutsideScope: string[] = [];
  if (changed === null) warnings.push('未检测到可用 Git 基线，范围检查已跳过。');
  else for (const relative of changed) {
    if (excludedPath(relative, id) || taskRecordPath(relative)) continue;
    if (task.meta.preExisting[relative] !== undefined) {
      if (await matchesPreExisting(root, task.meta.preExisting[relative]!, relative, context.commit)) continue;
    }
    if (!inScope(relative, task.meta.scope)) changedOutsideScope.push(relative);
  }
  const regression = regressionWarnings(library, changed ?? []);
  for (const module of library.uncovered) {
    if (!regression.some(item => item.startsWith(`本次改动涉及模块 ${module}：`))) continue;
    const generic = `模块 ${module} 未被任何场景覆盖；请按需补充端到端场景。`;
    const index = warnings.indexOf(generic);
    if (index >= 0) warnings.splice(index, 1);
  }
  warnings.push(...regression);
  warnings.push(...taskDesignThinWarnings(task));
  warnings.push(...businessScopeDeliveryPathWarnings(task));
  const decisionsWarning = await decisionsThinWarning(root);
  if (decisionsWarning) warnings.push(decisionsWarning);
  warnings.push(...await moduleDesignThinWarnings(root, changed ?? task.meta.scope, library));
  if (changed !== null && !requirementBackedBySpecs(task)
      && !changed.some(relative => relative.startsWith('.tiller/specs/') || relative.startsWith('.tiller/context/'))) {
    warnings.push(writebackWarning(task, changed, library));
  }
  if (changedOutsideScope.length) issues.push(`改动超出范围：${changedOutsideScope.join('、')}`);
  const weakened = await weakensTests(root, task.meta.base, context.commit, snapshot);
  issues.push(...weakened.issues);
  warnings.push(...weakened.warnings);
  if (!historicalAccepted) {
    const uncommitted = await scopedWorkingChanges(root, task.meta.scope, id, snapshot);
    if (uncommitted === null) warnings.push('未检测到可用 Git 提交，未提交改动检查已跳过。');
    else if (uncommitted.length) issues.push(`交付范围存在未提交改动：${uncommitted.join('、')}`);
  }
  const openBlockers = task.review?.findings.filter(item => item.blocking && !item.resolved).map(item => item.id) ?? [];
  if (stageRequired(task, 'review') && task.review === null) {
    issues.push(`缺少独立评审；请先运行 tiller review ${id}。`);
  }
  if (openBlockers.length) issues.push(`评审存在未清除阻塞项：${openBlockers.join(', ')}。`);
  const safetyIssues = [...recordSafety(task.content), ...recordSafety(task.stateContent)];
  issues.push(...safetyIssues);
  for (const stop of retryStops(task)) {
    issues.push(`任务记录 \`${task.statePath}\`：${retryStopMessage(stop)}`);
  }
  if (acceptance && !acceptanceConfirmed) warnings.push('交付验收后任务对象已变化，需要重新验收。');
  const release = await releaseChecklist(root, {
    id, accepted: acceptanceConfirmed,
    ...(acceptance?.commit ? { acceptanceCommit: acceptance.commit } : {}), scope: task.meta.scope,
  }, snapshot);
  const tracking = release.items.find(item => item.id === 'managed-entry-tracking');
  if (tracking?.status === 'fail') warnings.push(`${tracking.detail}（release 将阻断）`);
  const stages = applyStageFacts(task.stages, buildStageFacts(task, criteriaEvaluations, baseline, currentTree));
  const uniqueIssues = [...new Set(issues)];
  const uniqueWarnings = [...new Set(warnings)];
  const verifyRequired = stageRequired(task, 'verify');
  const casesRequired = stageRequired(task, 'cases');
  const reviewRequired = stageRequired(task, 'review');
  const selfCheck = [
    `- ${uniqueIssues.includes('缺少需求确认。') || uniqueIssues.some(item => item.startsWith('需求确认后')) ? '[ ]' : '[x]'} 需求确认有效`,
    `- ${requiresDesign(task) && uniqueIssues.some(item => item.includes('设计')) ? '[ ]' : '[x]'} ${requiresDesign(task) ? '设计确认有效' : '该任务无需设计确认'}`,
    ...(verifyRequired ? [
      `- ${criteria.every(item => item.covered) ? '[x]' : '[ ]'} 验收条件均有当前通过${casesRequired ? '且绑定全局用例' : ''}的测试引用`,
      ...(casesRequired ? [
        `- ${matched === task.criteria.length && task.criteria.length > 0 ? '[x]' : '[ ]'} 每条验收条件均映射到本次验证引用的全局用例`,
        `- ${criteria.every(item => item.covered) ? '[x]' : '[ ]'} 验收条件与用例通过 verify 的 AC→测试→CASE 记录关联`,
      ] : []),
      `- ${criteria.every(item => item.covered) ? '[x]' : '[ ]'} 验证命令已执行且测试输出已核实`,
    ] : ['- [x] 该任务类型无需单元测试验证']),
    ...(stageRequired(task, 'baseline-fail') ? [`- ${failureFirstValid ? '[x]' : '[ ]'} 缺陷修复包含基线失败与当前通过证据`] : []),
    `- ${library.issues.length ? '[ ]' : '[x]'} 全局用例结构与引用有效`,
    `- ${changedOutsideScope.length ? '[ ]' : '[x]'} 改动未超出范围`,
    `- ${weakened.issues.length ? '[ ]' : '[x]'} 未弱化仍存在的测试`,
    `- ${openBlockers.length || (reviewRequired && task.review === null) ? '[ ]' : '[x]'} ${reviewRequired ? '独立评审已通过且无未清除阻塞项' : '评审无未清除阻塞项'}`,
    `- ${safetyIssues.length ? '[ ]' : '[x]'} 记录不含密钥或本机绝对路径`,
    ...(uniqueIssues.length ? ['', '阻塞项：', ...uniqueIssues.map(item => `- ${item}`)] : []),
    ...(uniqueWarnings.length ? ['', '提示：', ...uniqueWarnings.map(item => `- ${item}`)] : []),
  ].join('\n');
  return {
    id, ready: uniqueIssues.length === 0, issues: uniqueIssues, warnings: uniqueWarnings, stages, criteria, confirmations: confirmationStates,
    acceptance: {
      confirmed: acceptanceConfirmed, ...(acceptance?.quote ? { quote: acceptance.quote } : {}),
      ...(acceptance?.by ? { by: acceptance.by } : {}), ...(acceptance ? { commit: acceptance.commit } : {}),
    },
    changedOutsideScope,
    cases: { count: library.cases.length, matched, modules: library.modules, scenarios: library.scenarios, uncovered: library.uncovered },
    review: { reviewed: task.review !== null, openBlockers },
    ...(task.timing ? { timing: task.timing } : {}),
    ...(task.effort ? { effort: task.effort } : {}),
    release, selfCheck,
  };
}

export async function inspectFlow(rootInput: string, id: string, options: FlowCheckOptions = {}): Promise<FlowCheck> {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  const task = await readTask(root, id);
  return evaluateFlow(root, id, task, options);
}

export async function checkFlow(rootInput: string, id: string, options: FlowCheckOptions = {}): Promise<FlowCheck> {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  return withProjectLock(root, async () => {
    const task = await readTask(root, id);
    return evaluateFlow(root, id, task, options);
  });
}
