import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { cleanupTaskBranches } from './branch-cleanup.js';
import { normalizeBranchSlug } from './branch-conventions.js';
import { resolveConfirmer } from './confirmer.js';
import { readProjectMetadata } from './core.js';
import { fail } from './errors.js';
import {
  applyChanges, assertSafePath, inspectSafePaths, readTextIfExists, validateRelativePath, withProjectLock,
  type ResolvedInputPath,
} from './files.js';
import { assertGitIdentity, assertInitBaselineReady, isInitBaselineId, proveInitBaselineMerged } from './init-baseline.js';
import { planItemForAttachment, readPlanItem } from './plans.js';
import { resolveProjectRoot, resolveTaskCheckout } from './project-root.js';
import { releaseChecklist } from './release.js';
import { taskIdWarnings, validateTaskId } from './task-id.js';
import {
  cleanupTaskWorktrees, createTaskWorktrees, finalizeTaskCleanup, managementWorktreePath, rollbackTaskWorktrees,
  taskBranchName, writeTaskWorktreeState,
} from './task-worktrees.js';
import { evaluateFlow, evaluateTaskStages, latestAcceptance, taskStageForTask } from './flow-check.js';
import {
  assertTaskOpen, criteriaList, designFieldIssues, designSyncIssues, designSyncRequiredMessage, discoverTaskIds,
  emptyDesignTemplate, excludedPath, expectedSubject, flowSize, flowType, importedCriteria, normalizeLine,
  normalizeSpecSync, parseRequirementFile, parseSpecExemptionInput, readTask, recordSafety, referencedSpecPaths,
  renderStructuredRequirement, renderTaskDocument, renderTaskState, requirementFieldIssues, requirementsSubject,
  safeInput, scopeValues, specMountIssues, specOverflowMessage, specRequirementSyncIssue, specSyncCodeType,
  specTopicLinkIssues, specTopicUnlinkedMessage, taskPath, taskStatePath, terminalStage, text, writePreExisting,
  writeTaskState,
} from './flow-doc.js';
import {
  changedFiles, commitTaskRecords, createFlowGitSnapshot, currentCommit, fileDigestsBatch,
  mirrorPrimaryDirtyIntoWorktree, proveTaskMerged, readGitStatus,
} from './flow-git.js';
import {
  appendTaskActivity, buildTaskMetrics, createInitialTaskMetrics, parseComplexityInput, parseEstimateInput,
  recordAndBuildTaskMetrics, snapshotDirtyFileMtimes,
} from './flow-metrics.js';
import { bumpStageAttempt, createInitialStages, stageRequired } from './flow-stages.js';
import {
  CONFIRMATION_GATES, CONFIRMATION_OBJECTS, HISTORICAL_TASK_DIRECTORY, STABLE_REQUIREMENT_PREFIX, STATE_VERSION,
  TASK_DIRECTORY,
  type FlowCheckOptions, type FlowClosure, type FlowConfirmInput, type FlowConfirmation, type FlowGate,
  type FlowReview, type FlowReviewFinding, type FlowReviewInput, type FlowStartInput, type FlowTask,
  type TaskComplexity,
} from './flow-types.js';

export type {
  EffortSource, FlowCheck, FlowCheckOptions, FlowCloseStatus, FlowClosure, FlowConfirmInput, FlowConfirmation,
  FlowCriterion, FlowGate, FlowMeta, FlowResult, FlowReview, FlowReviewFinding, FlowReviewInput, FlowSize, FlowStage,
  FlowStartInput, FlowTask, FlowType, FlowVerification, FlowVerifyInput, StageEvidence, StageId, StageStatus,
  TaskComplexity, TaskEffort, TaskSpecSync, TaskSpecSyncExemption, TaskStage, TaskStageRecord, TaskState, TaskTiming,
} from './flow-types.js';
export {
  discoverLegacyTaskIds, discoverTaskIds, readTask, readTaskStateIfPresent, renderTaskDocument, renderTaskState,
  taskPath, taskStatePath,
} from './flow-doc.js';
export { STAGE_BLUEPRINTS, STAGE_NAMES, createInitialStages, hasStage, stageBlueprint, stageRequired } from './flow-stages.js';
export {
  DEFAULT_DAY_HOURS, DEFAULT_IDLE_GAP_MS, computeTaskEffort, computeTaskTiming, inferTaskComplexity,
  parseComplexityInput, parseEstimateInput,
} from './flow-metrics.js';
export { treeDigest } from './flow-git.js';
export { checkFlow, evaluateTaskStages, inspectFlow, taskStage } from './flow-check.js';
export { verifyFlow } from './flow-verify.js';

const CONFIRM_COMMIT_MESSAGES: Record<FlowGate, string> = {
  requirements: 'chore: 需求确认',
  design: 'chore: 设计确认',
  acceptance: 'chore: 验收确认',
};

async function persistTaskState(
  root: string,
  id: string,
  previousStateContent: string,
  draft: FlowTask,
  options: FlowCheckOptions & { explicitComplexity?: TaskComplexity; explicitEstimateMs?: number; explicitBy?: string } = {},
): Promise<FlowTask> {
  const [live, primary, metadata] = await Promise.all([
    evaluateTaskStages(root, id, draft, options),
    resolveProjectRoot(root),
    readProjectMetadata(root),
  ]);
  const metrics = await buildTaskMetrics({
    primaryRoot: primary, taskRoot: root, metadata, task: { ...draft, stages: live.stages }, now: draft.updatedAt,
    ...(options.explicitComplexity ? { explicitComplexity: options.explicitComplexity } : {}),
    ...(options.explicitEstimateMs !== undefined ? { explicitEstimateMs: options.explicitEstimateMs } : {}),
    ...(options.explicitBy ? { explicitBy: options.explicitBy } : {}),
  });
  const next: FlowTask = {
    ...draft, stages: live.stages, timing: metrics.timing, effort: metrics.effort,
    snapshotStage: live.stage.stage, snapshotStageReason: live.stage.reason,
  };
  const afterState = renderTaskState(next);
  await writeTaskState(root, id, previousStateContent, afterState, next.meta.preExisting);
  return { ...next, stateContent: afterState };
}

export async function startFlow(rootInput: string, idInput: string, input: FlowStartInput) {
  const root = path.resolve(rootInput);
  validateTaskId(idInput);
  const warnings = taskIdWarnings(idInput);
  const requestedCriteria = input.criteria ?? [];
  const title = safeInput(text(input.title, '标题', 200), '标题');
  if ((input.requirement === undefined) === (input.requirementFile === undefined)) {
    fail('INVALID_FLOW_INPUT', 'start 需要 --requirement 或 --requirement-file，两者只能选一个。');
  }
  if (input.requirement !== undefined && /[\r\n]/u.test(input.requirement)) {
    fail('INVALID_FLOW_INPUT', '--requirement 仅接受短目标单行；完整需求正文与 AC-n 请使用 --requirement-file（必须位于 .tiller/specs/）。');
  }
  const type = flowType(input.type);
  const slug = input.slug === undefined ? undefined : normalizeBranchSlug(input.slug);
  if (input.slug !== undefined && !slug) fail('INVALID_FLOW_INPUT', '--slug 必须是 1-64 位英文、数字或连字符组成的简短描述。');
  const summary = input.summary === undefined ? undefined : safeInput(text(input.summary, '任务摘要', 200), '任务摘要');
  if ((input.plan === undefined) !== (input.item === undefined)) fail('INVALID_FLOW_INPUT', '--plan 和 --item 必须同时提供。');
  const reqExemption = parseSpecExemptionInput(
    input.noSpecChange, input.specReason, '--no-spec-change', '--spec-reason', '需求规格豁免理由',
  );
  const designExemption = parseSpecExemptionInput(
    input.noDesignSync, input.designReason, '--no-design-sync', '--design-reason', '模块设计豁免理由',
  );
  if (input.requirementFile !== undefined && reqExemption) {
    fail('INVALID_FLOW_INPUT', '--requirement-file 与 --no-spec-change 不能同时使用。');
  }
  const specSync = normalizeSpecSync({
    ...(reqExemption ? { requirements: reqExemption } : {}),
    ...(designExemption ? { design: designExemption } : {}),
  });
  const relative = taskPath(idInput);
  const stateRelative = taskStatePath(idInput);
  await assertGitIdentity(root);
  return withProjectLock(root, async () => {
    const metadata = await readProjectMetadata(root);
    const explicitComplexity = input.complexity !== undefined ? parseComplexityInput(input.complexity) : undefined;
    const explicitEstimateMs = input.estimate !== undefined
      ? parseEstimateInput(input.estimate, metadata.effort?.dayHours)
      : undefined;
    const explicitBy = explicitEstimateMs !== undefined
      ? safeInput(await resolveConfirmer(root), '工时评估人')
      : undefined;
    if (input.skipInitGate) warnings.push('已通过 --skip-init-gate 跳过初始化基线门禁。');
    else await assertInitBaselineReady(root, metadata);
    if (await readTextIfExists(root, relative) !== null || await readTextIfExists(root, stateRelative) !== null) {
      fail('TASK_EXISTS', `任务 ${idInput} 已存在，不能覆盖。`);
    }
    let requirementFile: string | undefined;
    let requirement: string;
    let requirementContent: string | undefined;
    if (input.requirementFile !== undefined) {
      try { validateRelativePath(input.requirementFile); }
      catch { fail('INVALID_REQUIREMENT_FILE', `需求文件必须是工程内相对路径：${input.requirementFile}`); }
      requirementFile = input.requirementFile;
      if (!requirementFile.startsWith(STABLE_REQUIREMENT_PREFIX)) {
        fail('REQUIREMENT_FILE_NOT_STABLE', `需求文件必须位于 ${STABLE_REQUIREMENT_PREFIX} 下稳定路径：${requirementFile}。请先写入或拷贝到 .tiller/specs/ 再引用，不能使用 .tiller/local/ 或其它临时路径。`);
      }
      let resolved: ResolvedInputPath;
      try { resolved = (await inspectSafePaths(root, [requirementFile]))[0]!; }
      catch { fail('INVALID_REQUIREMENT_FILE', `需求文件路径无效或不安全：${requirementFile}`); }
      if (resolved.stat === null) fail('REQUIREMENT_FILE_NOT_FOUND', `需求文件不存在：${requirementFile}`);
      if (!resolved.stat.isFile()) fail('INVALID_REQUIREMENT_FILE', `需求文件不是普通文件：${requirementFile}`);
      const raw = await readFile(resolved.target, 'utf8');
      if (!raw.trim()) fail('EMPTY_REQUIREMENT_FILE', `需求文件为空：${requirementFile}`);
      if (raw.length > 50_000) fail('REQUIREMENT_FILE_TOO_LARGE', `需求文件不能超过 50000 字符：${requirementFile}`);
      requirementContent = safeInput(raw.replace(/\r\n?/gu, '\n').trim(), '需求文件内容');
      requirement = requirementContent;
    } else {
      requirement = safeInput(text(input.requirement, '需求正文'), '需求正文');
    }
    const imported = requirementContent === undefined ? [] : parseRequirementFile(requirementContent).criteria;
    const criteria = (imported.length ? importedCriteria(imported) : criteriaList(requestedCriteria))
      .map(item => ({ ...item, text: safeInput(item.text, `${item.id} 验收条件`) }));
    if (imported.length && requestedCriteria.length) {
      warnings.push('已按需求文件中的 AC-n 导入验收条件，忽略命令行 --criterion。');
    }
    let plan: string | undefined;
    let item: string | undefined;
    let size = flowSize(input.size);
    if (input.plan !== undefined && input.item !== undefined) {
      const planned = await readPlanItem(root, input.plan, input.item);
      if (input.size !== undefined && flowSize(input.size) !== planned.item.size) {
        fail('PLAN_SIZE_MISMATCH', `任务规模 ${input.size} 与规划条目 ${input.item} 的 ${planned.item.size} 不一致。`);
      }
      size = planned.item.size;
      plan = input.plan;
      item = input.item;
    }
    const scope = scopeValues(input.targets, size);
    const initialStatus = await readGitStatus(root);
    const base = initialStatus.ok && initialStatus.head ? initialStatus.head : 'no-git';
    const initialDirty = initialStatus.ok && initialStatus.head
      ? [...new Set([...initialStatus.trackedFromHead, ...initialStatus.untracked])]
      : [];
    const preExistingPaths = initialDirty.filter(changed =>
      !excludedPath(changed, idInput)
      && !changed.startsWith(`${TASK_DIRECTORY}/`)
      && !changed.startsWith(`${HISTORICAL_TASK_DIRECTORY}/`),
    );
    const preExisting: Record<string, string> = {};
    if (preExistingPaths.length) {
      const digests = await fileDigestsBatch(root, preExistingPaths);
      for (const changed of preExistingPaths) {
        const digest = digests.get(changed);
        if (digest !== undefined) preExisting[changed] = digest;
      }
    }
    const created = new Date().toISOString();
    const stages = createInitialStages(type, size, created);
    const needsDesignTemplate = stageRequired({ stages }, 'design');
    const structuredRequirement = renderStructuredRequirement(requirement, criteria, requirementFile, requirementContent);
    const { timing: initialTiming, effort: initialEffort } = createInitialTaskMetrics({
      type, size, base, created, criteriaCount: criteria.length, stages, metadata,
      ...(explicitComplexity ? { explicitComplexity } : {}),
      ...(explicitEstimateMs !== undefined ? { explicitEstimateMs } : {}),
      ...(explicitBy ? { explicitBy } : {}),
    });
    const task: Omit<FlowTask, 'content' | 'path' | 'stateContent' | 'statePath'> = {
      meta: {
        version: STATE_VERSION, id: idInput, type, size, created, base, scope, preExisting,
        format: 'structured',
        ...(plan && item ? { plan, item } : {}), ...(slug ? { slug } : {}), ...(summary ? { summary } : {}),
        ...(requirementFile ? { requirementFile } : {}),
        ...(specSync ? { specSync } : {}),
      },
      title,
      requirement: structuredRequirement,
      design: needsDesignTemplate ? emptyDesignTemplate() : '',
      criteria,
      stages,
      timing: initialTiming,
      effort: initialEffort,
      confirmations: [],
      verifications: [],
      closures: [],
      review: null,
      updatedAt: created,
      snapshotStage: '已开始',
      snapshotStageReason: '任务已建立，等待需求确认。',
    };
    if (specSyncCodeType(task.meta) && !referencedSpecPaths(task).length && !specSync?.requirements) {
      warnings.push('代码任务尚未关联全局 specs：若涉及新增模块或变更需求，请在任务 worktree 中新建/补充 `.tiller/specs/...` 并通过“需求来源”引用；若确认不涉及需求规格变化，请在 `confirm requirements` 时提供 `--no-spec-change --spec-reason "<理由>"`。');
    }
    const docContent = renderTaskDocument(task);
    const stateContent = renderTaskState(task);
    const worktrees = await createTaskWorktrees(root, metadata, { id: idInput, type, ...(slug ? { slug } : {}) });
    const recordRoot = managementWorktreePath(root, worktrees);
    try {
      await writePreExisting(root, idInput, preExisting);
      await mkdir(path.dirname(path.join(recordRoot, relative)), { recursive: true });
      await applyChanges(recordRoot, [
        { path: relative, before: null, after: docContent },
        { path: stateRelative, before: null, after: stateContent },
      ]);
      await mirrorPrimaryDirtyIntoWorktree(root, recordRoot, idInput, initialDirty);
    } catch (error) {
      await rollbackTaskWorktrees(root, worktrees);
      try { await rm(await assertSafePath(root, `${TASK_DIRECTORY}/${idInput}`), { recursive: true, force: true }); }
      catch { /* Preserve the original start failure; primary must not keep a seed. */ }
      try { await rm(await assertSafePath(recordRoot, `${TASK_DIRECTORY}/${idInput}`), { recursive: true, force: true }); }
      catch { /* Worktree may already be removed by rollback. */ }
      throw error;
    }
    try { await writeTaskWorktreeState(root, worktrees); }
    catch (error) { warnings.push(`任务 worktree 已创建，但本机清单写入失败；close 将按约定布局清理：${(error as Error).message}`); }
    try { await appendTaskActivity(root, idInput, [{ at: created, kind: 'start', stage: 'requirements' }]); }
    catch { /* Best-effort local activity tracking; never fail start. */ }
    return {
      id: idInput, path: relative, statePath: stateRelative, type, size, base, scope, criteria, stages,
      timing: initialTiming, effort: initialEffort,
      worktreeRoot: worktrees.root,
      worktrees: worktrees.worktrees.map(item => ({ repository: item.repository, path: item.path, branch: item.branch })),
      warnings, ...(plan && item ? { plan, item } : {}),
      ...(slug ? { slug } : {}), ...(summary ? { summary } : {}),
      ...(requirementFile ? { requirementFile } : {}),
      ...(specSync ? { specSync } : {}),
      next: `核对结构化需求正文后确认：tiller confirm ${idInput} requirements [--by "<确认人>"]`,
    };
  });
}

export async function attachFlowTask(rootInput: string, id: string, plan: string, item: string) {
  validateTaskId(id);
  validateTaskId(plan);
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  return withProjectLock(root, async () => {
    const task = await readTask(root, id);
    const planned = await planItemForAttachment(root, plan, item);
    if (task.meta.plan || task.meta.item) {
      if (task.meta.plan === plan && task.meta.item === item) {
        return {
          id, path: task.path, statePath: task.statePath, plan, item, size: task.meta.size, changed: false,
          next: `tiller plan status ${plan}`,
        };
      }
      fail('TASK_PLAN_CONFLICT', `任务 ${id} 已挂到 ${task.meta.plan}/${task.meta.item}；不会静默改挂，请先人工核对。`);
    }
    const at = new Date().toISOString();
    const draft: FlowTask = { ...task, meta: { ...task.meta, plan, item }, updatedAt: at };
    await writeTaskState(root, id, task.stateContent, renderTaskState(draft), draft.meta.preExisting);
    const warnings = task.meta.size === planned.item.size
      ? []
      : [`任务规模 ${task.meta.size} 与规划条目 ${item} 的 ${planned.item.size} 不同；已保留任务记录，仅报告差异。`];
    return {
      id, path: task.path, statePath: task.statePath, plan, item, size: task.meta.size, changed: true,
      ...(warnings.length ? { warnings } : {}), next: `tiller plan status ${plan}`,
    };
  });
}

export async function resumeFlow(rootInput: string, id?: string) {
  const root = id ? (await resolveTaskCheckout(rootInput, id)).taskRoot : await resolveProjectRoot(rootInput);
  await readProjectMetadata(root);
  if (id) {
    const task = await readTask(root, id);
    const { stages, stage } = await evaluateTaskStages(root, id, task);
    return {
      id, title: task.title, type: task.meta.type, size: task.meta.size, scope: task.meta.scope,
      path: task.path, statePath: task.statePath,
      ...(task.meta.plan && task.meta.item ? { plan: task.meta.plan, item: task.meta.item } : {}),
      ...(task.meta.slug ? { slug: task.meta.slug } : {}), ...(task.meta.summary ? { summary: task.meta.summary } : {}),
      ...(task.meta.requirementFile ? { requirementFile: task.meta.requirementFile } : {}),
      ...(task.meta.specSync ? { specSync: task.meta.specSync } : {}),
      stage: stage.stage, stageReason: stage.reason, stages,
      ...(task.timing ? { timing: task.timing } : {}),
      ...(task.effort ? { effort: task.effort } : {}),
      requirement: task.requirement, criteria: task.criteria, confirmations: task.confirmations, verifications: task.verifications,
      closures: task.closures, review: task.review,
    };
  }
  const primary = await resolveProjectRoot(rootInput);
  const tasks = [];
  for (const taskId of await discoverTaskIds(primary)) {
    try {
      const checkout = (await resolveTaskCheckout(rootInput, taskId)).taskRoot;
      const task = await readTask(checkout, taskId);
      const { stages, stage } = await evaluateTaskStages(checkout, taskId, task);
      tasks.push({
        id: taskId, title: task.title, type: task.meta.type, size: task.meta.size,
        path: task.path, statePath: task.statePath,
        ...(task.meta.plan && task.meta.item ? { plan: task.meta.plan, item: task.meta.item } : {}),
        ...(task.meta.slug ? { slug: task.meta.slug } : {}), ...(task.meta.summary ? { summary: task.meta.summary } : {}),
        stage: stage.stage, stageReason: stage.reason,
        stages: stages.map(entry => ({ id: entry.id, name: entry.name, required: entry.required, status: entry.status })),
        confirmed: task.confirmations.length, verified: task.verifications.length,
      });
    } catch { /* Legacy or unreadable task directories are skipped in the list index. */ }
  }
  return { tasks };
}

async function confirmFlowWithRoot(root: string, id: string, gateInput: string, input: FlowConfirmInput = {}) {
  return withProjectLock(root, async () => {
    const [task, primary, metadata] = await Promise.all([
      readTask(root, id),
      resolveProjectRoot(root),
      readProjectMetadata(root),
    ]);
    assertTaskOpen(task);
    if (!CONFIRMATION_GATES.includes(gateInput as FlowGate)) fail('INVALID_CONFIRMATION_GATE', `确认节点必须是：${CONFIRMATION_GATES.join(', ')}。`);
    const gate = gateInput as FlowGate;
    if ((input.noSpecChange || input.specReason !== undefined) && gate !== 'requirements') {
      fail('INVALID_FLOW_INPUT', '--no-spec-change 与 --spec-reason 仅适用于 confirm requirements。');
    }
    if ((input.noDesignSync || input.designReason !== undefined) && gate !== 'design') {
      fail('INVALID_FLOW_INPUT', '--no-design-sync 与 --design-reason 仅适用于 confirm design。');
    }
    const reqExemption = parseSpecExemptionInput(
      input.noSpecChange, input.specReason, '--no-spec-change', '--spec-reason', '需求规格豁免理由',
    );
    const designExemption = parseSpecExemptionInput(
      input.noDesignSync, input.designReason, '--no-design-sync', '--design-reason', '模块设计豁免理由',
    );
    const explicitComplexity = input.complexity !== undefined ? parseComplexityInput(input.complexity) : undefined;
    const explicitEstimateMs = input.estimate !== undefined
      ? parseEstimateInput(input.estimate, metadata.effort?.dayHours)
      : undefined;
    const quote = input.quote === undefined ? '' : safeInput(text(input.quote, '用户原话', 4000), '用户原话');
    const by = safeInput(await resolveConfirmer(root, input.by), '确认人');
    const warnings: string[] = [];
    const nextSpecSync = { ...(task.meta.specSync ?? {}) };
    if (gate === 'requirements') {
      if (reqExemption) {
        if (referencedSpecPaths(task).length > 0) {
          fail('INVALID_FLOW_INPUT', '任务已引用全局 specs，不能同时声明 --no-spec-change。');
        }
        nextSpecSync.requirements = reqExemption;
      } else if (referencedSpecPaths(task).length > 0 && nextSpecSync.requirements) {
        delete nextSpecSync.requirements;
      }
    }
    if (gate === 'design' && designExemption) {
      nextSpecSync.design = designExemption;
    }
    let normalizedSpecSync = normalizeSpecSync(nextSpecSync);
    const buildWorkingTask = (specSyncValue: typeof normalizedSpecSync): FlowTask => {
      const nextMeta = { ...task.meta };
      if (specSyncValue) nextMeta.specSync = specSyncValue;
      else delete nextMeta.specSync;
      return { ...task, meta: nextMeta };
    };
    let workingTask = buildWorkingTask(normalizedSpecSync);
    const specIssues = await specMountIssues(root, workingTask);
    if (specIssues.length) fail('SPEC_OVERFLOW', specOverflowMessage(specIssues, referencedSpecPaths(workingTask)));
    const topicIssues = await specTopicLinkIssues(root, workingTask);
    if (topicIssues.length) fail('SPEC_TOPIC_UNLINKED', specTopicUnlinkedMessage(topicIssues));
    if (gate === 'requirements') {
      const missing = requirementFieldIssues(workingTask);
      if (missing.length) fail('MISSING_REQUIREMENTS', `需求正文缺少可执行内容：${missing.join('、')}；请补齐后再确认。`);
      if (!workingTask.criteria.length) fail('MISSING_REQUIREMENTS', '没有可确认的验收条件。');
      const safety = recordSafety(workingTask.requirement);
      if (safety.length) fail('UNSAFE_RECORD', `需求正文${safety.join('；')}`);
    }
    const reqSyncIssue = specRequirementSyncIssue(workingTask);
    if (reqSyncIssue) fail('SPEC_SYNC_REQUIRED', reqSyncIssue);
    if (gate === 'design') {
      const requirements = [...workingTask.confirmations].reverse().find(item => item.gate === 'requirements');
      if (!requirements || requirements.subject !== requirementsSubject(workingTask)) fail('MISSING_REQUIREMENTS', '确认设计前需要当前有效的需求确认。');
      const fields = designFieldIssues(workingTask);
      if (fields.missing.length) fail('MISSING_DESIGN', `设计正文缺少可执行内容：${fields.missing.join('、')}；请补齐后再确认。`);
      if (fields.tradeoffsMissing) warnings.push('设计“取舍”为空；如有备选方案，请补充选择理由。');
      const safety = recordSafety(workingTask.design);
      if (safety.length) fail('UNSAFE_RECORD', `设计正文${safety.join('；')}`);
      if (specSyncCodeType(workingTask.meta) && workingTask.meta.size === 'standard') {
        const changed = await changedFiles(root, workingTask.meta.base, undefined, createFlowGitSnapshot(root, workingTask.meta.base, undefined, id));
        if (!designExemption && workingTask.meta.specSync?.design) {
          const withoutDesignExempt = buildWorkingTask(normalizeSpecSync(
            workingTask.meta.specSync.requirements ? { requirements: workingTask.meta.specSync.requirements } : undefined,
          ));
          const probe = await designSyncIssues(root, withoutDesignExempt, changed);
          if (!probe.issues.length) {
            normalizedSpecSync = withoutDesignExempt.meta.specSync;
            workingTask = withoutDesignExempt;
          }
        }
        const designSync = await designSyncIssues(root, workingTask, changed);
        warnings.push(...designSync.warnings);
        if (designSync.issues.length) fail('DESIGN_SYNC_REQUIRED', designSyncRequiredMessage(designSync.issues, designSync.targets));
      }
    }
    let checkedForAcceptance: Awaited<ReturnType<typeof evaluateFlow>> | undefined;
    if (gate === 'acceptance') {
      if (specSyncCodeType(workingTask.meta) && workingTask.meta.size === 'standard' && !workingTask.meta.specSync?.design) {
        const changed = await changedFiles(root, workingTask.meta.base, undefined, createFlowGitSnapshot(root, workingTask.meta.base, undefined, id));
        const designSync = await designSyncIssues(root, workingTask, changed);
        if (designSync.issues.length) fail('DESIGN_SYNC_REQUIRED', designSyncRequiredMessage(designSync.issues, designSync.targets));
      }
      checkedForAcceptance = await evaluateFlow(root, id, workingTask, {
        allowReported: input.allowReported === true,
        ignoreAcceptance: true,
      });
      if (!checkedForAcceptance.ready) fail('NOT_READY', `技术自检未通过：${checkedForAcceptance.issues.join('；')}`);
    }
    const commit = await currentCommit(root, input.commit);
    const subject = expectedSubject(workingTask, gate, commit);
    const object = CONFIRMATION_OBJECTS[gate];
    const at = new Date().toISOString();
    const confirmation: FlowConfirmation = { gate, object, quote: normalizeLine(quote), by, commit, subject, at };
    const nextConfirmations = [...workingTask.confirmations.filter(item => item.gate !== gate), confirmation];
    const gateEvent = { at, kind: gate === 'acceptance' ? 'accept' as const : 'confirm' as const, stage: gate };
    const effortOverrides = {
      ...(explicitComplexity ? { explicitComplexity } : {}),
      ...(explicitEstimateMs !== undefined ? { explicitEstimateMs, explicitBy: by } : {}),
    };
    let computedMetrics: Awaited<ReturnType<typeof buildTaskMetrics>> | undefined;
    if (gate === 'acceptance' && checkedForAcceptance) {
      const stages = bumpStageAttempt(checkedForAcceptance.stages, 'acceptance', at).map(entry => entry.id === 'acceptance'
        ? { ...entry, status: 'passed' as const, updatedAt: at, completedAt: at, summary: `${by} 已验收（${commit.slice(0, 12)}）`, evidence: { by, commit, subject } }
        : entry);
      const draftNext: FlowTask = {
        ...workingTask, stages, confirmations: nextConfirmations, updatedAt: at,
        snapshotStage: '已验收', snapshotStageReason: '交付验收有效。',
      };
      computedMetrics = await recordAndBuildTaskMetrics({
        primaryRoot: primary, taskRoot: root, metadata, task: draftNext, now: at, event: gateEvent,
        ...effortOverrides, ...(commit !== 'no-git' ? { refCommit: commit } : {}),
      });
      await writeTaskState(root, id, task.stateContent, renderTaskState({ ...draftNext, ...computedMetrics }), draftNext.meta.preExisting);
    } else if (workingTask.verifications.length === 0) {
      const summary = `${by} 已确认（${commit.slice(0, 12)}）`;
      const stages = bumpStageAttempt(workingTask.stages, gate, at).map(entry => entry.id === gate
        ? { ...entry, status: 'passed' as const, updatedAt: at, completedAt: at, summary, evidence: { by, commit, subject } }
        : entry);
      const snapshotStage = gate === 'design' ? '设计已确认' as const : '需求已确认' as const;
      const snapshotStageReason = gate === 'requirements'
        ? (stageRequired({ stages }, 'design')
          ? (workingTask.design.trim() ? '需求确认有效，等待设计确认。' : '需求确认有效，等待填写设计。')
          : stageRequired({ stages }, 'verify') ? '需求确认有效，等待验证。'
            : stageRequired({ stages }, 'review') ? '需求确认有效，等待完成独立评审。' : '需求确认有效，等待交付验收。')
        : (stageRequired({ stages }, 'verify') ? '设计确认有效，等待验证。' : '设计确认有效，等待交付验收。');
      const draftNext: FlowTask = {
        ...workingTask, stages, confirmations: nextConfirmations, updatedAt: at, snapshotStage, snapshotStageReason,
      };
      computedMetrics = await recordAndBuildTaskMetrics({
        primaryRoot: primary, taskRoot: root, metadata, task: draftNext, now: at, event: gateEvent, ...effortOverrides,
      });
      await writeTaskState(root, id, task.stateContent, renderTaskState({ ...draftNext, ...computedMetrics }), draftNext.meta.preExisting);
    } else {
      const dirtyMtimes = await snapshotDirtyFileMtimes(root, Date.parse(workingTask.meta.created), Date.parse(at));
      await appendTaskActivity(primary, id, [...dirtyMtimes, gateEvent]);
      const draft: FlowTask = {
        ...workingTask, stages: bumpStageAttempt(workingTask.stages, gate, at), confirmations: nextConfirmations, updatedAt: at,
      };
      const persisted = await persistTaskState(root, id, task.stateContent, draft, {
        allowReported: input.allowReported === true, ...effortOverrides,
      });
      if (persisted.timing && persisted.effort) computedMetrics = { timing: persisted.timing, effort: persisted.effort };
    }
    const committed = await commitTaskRecords(root, id, CONFIRM_COMMIT_MESSAGES[gate]);
    if (committed.warning) warnings.push(committed.warning);
    return {
      id, gate, confirmed: true, object, by, ...(confirmation.quote ? { quote: confirmation.quote } : {}),
      commit, subject, path: workingTask.path, statePath: workingTask.statePath,
      ...(workingTask.meta.specSync ? { specSync: workingTask.meta.specSync } : {}),
      ...(computedMetrics ? { timing: computedMetrics.timing, effort: computedMetrics.effort } : {}),
      ...(committed.commit ? { recordsCommit: committed.commit } : {}),
      ...(warnings.length ? { warnings } : {}),
    };
  });
}

export async function confirmFlow(rootInput: string, id: string, gateInput: string, input: FlowConfirmInput = {}) {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  return confirmFlowWithRoot(root, id, gateInput, input);
}

export async function acceptFlow(rootInput: string, id: string, input: FlowConfirmInput = {}) {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  return confirmFlowWithRoot(root, id, 'acceptance', input);
}

export async function reviewFlow(rootInput: string, id: string, input: FlowReviewInput = {}) {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  return withProjectLock(root, async () => {
    const task = await readTask(root, id);
    assertTaskOpen(task);
    const by = safeInput(await resolveConfirmer(root, input.by), '评审人');
    const at = new Date().toISOString();
    const findings = (task.review?.findings ?? []).map(item => ({ ...item }));
    const warnings: string[] = [];
    for (const raw of input.resolve ?? []) {
      const findingId = raw.trim();
      if (!/^REV-\d+$/u.test(findingId)) fail('INVALID_REVIEW_FINDING', `评审发现编号格式为 REV-NNN：${raw}`);
      const finding = findings.find(item => item.id === findingId);
      if (!finding) fail('UNKNOWN_REVIEW_FINDING', `评审发现不存在：${findingId}`);
      if (finding.resolved) warnings.push(`评审发现 ${findingId} 已经解决。`);
      else Object.assign(finding, { resolved: true, resolvedBy: by, resolvedAt: at });
    }
    let next = findings.reduce((maximum, item) => Math.max(maximum, Number(item.id.slice(4))), 0) + 1;
    const append = (values: string[] | undefined, blocking: boolean): void => {
      for (const raw of values ?? []) {
        const findingText = safeInput(text(raw, '评审发现', 4000), '评审发现');
        const finding: FlowReviewFinding = {
          id: `REV-${String(next).padStart(3, '0')}`, text: findingText,
          blocking, resolved: false, by, at,
        };
        findings.push(finding);
        next += 1;
      }
    };
    append(input.findings, false);
    append(input.blocking, true);
    const review: FlowReview = { by, at, findings };
    const primary = await resolveProjectRoot(root);
    const dirtyMtimes = await snapshotDirtyFileMtimes(root, Date.parse(task.meta.created), Date.parse(at));
    await appendTaskActivity(primary, id, [...dirtyMtimes, { at, kind: 'review', stage: 'review' }]);
    const bumpedStages = bumpStageAttempt(task.stages, 'review', at);
    const draft: FlowTask = { ...task, stages: bumpedStages, review, updatedAt: at };
    await persistTaskState(root, id, task.stateContent, draft);
    const openBlockers = findings.filter(item => item.blocking && !item.resolved);
    return {
      id, path: task.path, statePath: task.statePath, by, at, reviewed: true, ready: openBlockers.length === 0,
      findings, openBlockers: openBlockers.map(item => item.id), warnings,
      next: openBlockers.length ? `修复后用 --resolve 清除阻塞项，再运行 tiller check ${id}` : `运行 tiller check ${id} 后验收`,
    };
  });
}

export async function releaseFlow(rootInput: string, id: string) {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  const task = await readTask(root, id);
  const stage = await taskStageForTask(root, id, task);
  const acceptance = latestAcceptance(task);
  const checklist = await releaseChecklist(root, {
    id, accepted: stage.stage === '已验收' || stage.stage === '已关闭',
    ...(acceptance?.commit ? { acceptanceCommit: acceptance.commit } : {}), scope: task.meta.scope,
  });
  return {
    id, path: task.path, statePath: task.statePath, stage: stage.stage, stageReason: stage.reason,
    ...(acceptance?.commit ? { acceptanceCommit: acceptance.commit } : {}), ...checklist,
  };
}

export async function closeFlow(rootInput: string, id: string, reasonInput: string, abandon = false,
  options: { keepBranch?: boolean; merged?: boolean } = {}) {
  const { primary: root, taskRoot } = await resolveTaskCheckout(rootInput, id);
  const reason = safeInput(text(reasonInput, '关闭原因', 4000), '关闭原因');
  return withProjectLock(root, async () => {
    const metadata = await readProjectMetadata(taskRoot);
    const runCleanup = async (branch: string, failLabel: string, opts: { abandon?: boolean } = {}) => {
      const cleanup = await cleanupTaskWorktrees(root, id, metadata, { ...opts, taskRoot });
      const branchCleanup = await cleanupTaskBranches(root, metadata, branch, options);
      if (branchCleanup.failures.length) fail('TASK_CLEANUP_FAILED', `${failLabel}：${branchCleanup.failures.join('；')}。`);
      await finalizeTaskCleanup(root, id);
      return { cleanup, branchCleanup, warnings: [...cleanup.warnings, ...branchCleanup.warnings] };
    };
    if (isInitBaselineId(id)) {
      if (abandon) fail('INIT_BASELINE_CLOSE', '初始化基线不是任务，不能使用 --abandon；直接 close 只清理本机目录。');
      if (!metadata.initBaseline || metadata.initBaseline.id !== id) fail('INIT_BASELINE_NOT_FOUND', `工程元信息中没有初始化基线 ${id}。`);
      const proof = await proveInitBaselineMerged(root, metadata);
      if (!proof.merged) fail('INIT_BASELINE_PENDING', `初始化基线 ${id} 尚未确认合入：${proof.detail}。本机初始化事实未清理。`);
      const { cleanup, branchCleanup, warnings } = await runCleanup(metadata.initBaseline.branch, '初始化基线本机分支清理失败');
      return {
        id, stage: '已关闭', stageReason: '初始化基线本机清理完成；共享记录未改写。', reason,
        at: new Date().toISOString(), worktrees: cleanup.removedWorktrees, missingWorktrees: cleanup.missingWorktrees,
        logsRemoved: cleanup.logsRemoved, branch: branchCleanup, ...(warnings.length ? { warnings } : {}), proof,
        next: '初始化基线已证明合入，本机目录已清理；共享 task 记录不受影响。',
      };
    }
    const task = await readTask(taskRoot, id);
    const ended = terminalStage(task);
    if (ended) fail('TASK_ENDED', `任务当前阶段为${ended.stage}；如需继续，先执行 reopen。`);
    const current = await taskStageForTask(taskRoot, id, task);
    if (current.stage !== '已验收' && !abandon) fail('NOT_ACCEPTED', `任务当前阶段为${current.stage}；只有已验收任务可以 close，未验收终止请使用 --abandon。`);
    if (!abandon) {
      const proof = options.merged === true ? { merged: true, detail: '平台 API 已确认本次合入成功。' }
        : await proveTaskMerged(root, taskRoot, id, metadata, task);
      if (!proof.merged) fail('CLOSE_MERGE_PROOF_MISSING', `任务 ${id} 尚无合入证明：${proof.detail}。先合入任务分支或更新默认分支后重试 close；本机任务事实未清理。`);
      const at = new Date().toISOString();
      // Do not materialize `.tiller/task/<id>/` onto primary; merged history arrives via ff/pull.
      const { cleanup, branchCleanup, warnings } = await runCleanup(taskBranchName(task.meta), '任务本机分支清理失败，未完成关闭');
      const recordAvailable = await readTextIfExists(root, taskStatePath(id)) !== null;
      return {
        id, stage: current.stage, stageReason: '交付验收有效；本机清理完成。', reason, at, path: task.path, statePath: task.statePath,
        worktrees: cleanup.removedWorktrees, missingWorktrees: cleanup.missingWorktrees, logsRemoved: cleanup.logsRemoved,
        branch: branchCleanup, ...(warnings.length ? { warnings } : {}),
        next: recordAvailable ? `任务已交付；如需继续修改，执行 tiller reopen ${id} --reason "<原因>".`
          : '任务已交付并清理；当前检出没有可读取任务记录，不能直接 reopen。',
      };
    }
    const at = new Date().toISOString();
    const { cleanup, branchCleanup, warnings } = await runCleanup(taskBranchName(task.meta), '任务本机分支清理失败，未完成放弃', { abandon: true });
    return {
      id, stage: '已放弃', stageReason: '任务已放弃；本机任务事实已清理。', reason, at, path: task.path, statePath: task.statePath,
      worktrees: cleanup.removedWorktrees, missingWorktrees: cleanup.missingWorktrees, logsRemoved: cleanup.logsRemoved,
      branch: branchCleanup, ...(warnings.length ? { warnings } : {}),
      next: '任务已放弃；本机 task/worktree/分支已清理，共享任务记录未改写。',
    };
  });
}

export async function reopenFlow(rootInput: string, id: string, reasonInput: string) {
  const root = (await resolveTaskCheckout(rootInput, id)).taskRoot;
  const reason = safeInput(text(reasonInput, '重开原因', 4000), '重开原因');
  return withProjectLock(root, async () => {
    const task = await readTask(root, id);
    if (!terminalStage(task) && (await taskStageForTask(root, id, task)).stage !== '已验收') {
      fail('TASK_NOT_CLOSED', '任务尚未进入已验收或终止阶段，不能 reopen。');
    }
    const at = new Date().toISOString();
    const event: FlowClosure = { action: 'reopen', reason, at };
    const primary = await resolveProjectRoot(root);
    await appendTaskActivity(primary, id, [{ at, kind: 'reopen' }]);
    const draft: FlowTask = { ...task, closures: [...task.closures, event], updatedAt: at };
    const persisted = await persistTaskState(root, id, task.stateContent, draft);
    return {
      id, stage: persisted.snapshotStage, stageReason: persisted.snapshotStageReason,
      reason, at: event.at, path: task.path, statePath: task.statePath,
      next: persisted.snapshotStage === '已验收' ? `tiller close ${id} --reason "<原因>"` : `tiller resume ${id}`,
    };
  });
}
