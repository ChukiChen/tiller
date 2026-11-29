import { spawn } from 'node:child_process';
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { casesForTest, fallbackTestReference, readCaseLibrary, type GlobalCase } from './cases.js';
import { readProjectMetadata } from './core.js';
import { fail } from './errors.js';
import { withProjectLock } from './files.js';
import { runGit } from './git.js';
import { resolveTaskCheckout } from './project-root.js';
import { taskLocalRoot } from './task-worktrees.js';
import {
  namePattern, platformProcessInvocation, resolveVerifyTarget, runnerFor,
  type TestEvidence, type TestReference,
} from './test-output.js';
import type { ProjectMetadata } from './types.js';
import {
  assertTaskOpen, designSubject, flowResult, readTask, renderTaskState, requiresDesign, retryStopMessage, retryStops,
  safeInput, testLabel, testReference, text, writeTaskState,
} from './flow-doc.js';
import { evaluateTaskStages } from './flow-check.js';
import { commitTaskRecords, createFlowGitSnapshot, readGitStatus, testExists, treeDigest } from './flow-git.js';
import {
  appendTaskActivity, buildTaskMetrics, snapshotDirtyFileMtimes, type ActivityEvent,
} from './flow-metrics.js';
import { bumpStageAttempt } from './flow-stages.js';
import type { FlowResult, FlowTask, FlowVerification, FlowVerifyInput } from './flow-types.js';

interface ProcessRun { exitCode: number | null; timedOut: boolean }
interface TestObservation {
  command: string; result: FlowResult; exitCode: number | null; evidence: 'verified' | 'unverified'; log: string;
  startedAt: string; finishedAt: string; durationMs: number;
}

function displayCommand(executable: string, args: string[]): string {
  return [executable, ...args].join(' ');
}

async function runProcess(cwd: string, executable: string, args: string[], label: string, log: string[], verbose: boolean): Promise<ProcessRun> {
  const environment: NodeJS.ProcessEnv = { ...process.env, LC_ALL: 'C', FORCE_COLOR: '0' };
  delete environment.NODE_TEST_CONTEXT;
  const invocation = platformProcessInvocation(executable, args);
  log.push(`\n[tiller] command: ${label}\n[tiller] started: ${new Date().toISOString()}\n`);
  return await new Promise<ProcessRun>((resolve, reject) => {
    let timedOut = false;
    const child = spawn(invocation.executable, invocation.args, {
      cwd, stdio: ['inherit', 'pipe', 'pipe'], env: environment, windowsHide: true,
      ...(invocation.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
    });
    const forward = (chunk: Buffer): void => {
      const value = chunk.toString('utf8');
      log.push(value);
      if (verbose) process.stderr.write(value);
    };
    child.stdout?.on('data', forward);
    child.stderr?.on('data', forward);
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, 30 * 60 * 1000);
    child.once('error', error => {
      clearTimeout(timer);
      log.push(`\n[tiller] error: ${error.message}\n[tiller] finished: ${new Date().toISOString()}\n`);
      reject(error);
    });
    child.once('close', code => {
      clearTimeout(timer);
      log.push(`\n[tiller] exit: ${code === null ? 'none' : code}${timedOut ? ' (timeout)' : ''}\n[tiller] finished: ${new Date().toISOString()}\n`);
      resolve({ exitCode: code, timedOut });
    });
  });
}

async function nextLogPath(root: string, id: string, previousRuns: number): Promise<string> {
  const relativeDirectory = `${taskLocalRoot(id)}/logs`;
  await mkdir(path.join(root, relativeDirectory), { recursive: true });
  let maximum = previousRuns;
  try {
    for (const name of await readdir(path.join(root, relativeDirectory))) {
      const match = /^run-(\d+)\.log$/u.exec(name);
      if (match) maximum = Math.max(maximum, Number(match[1]));
    }
  } catch { /* The directory was just created; a missing directory means start at one. */ }
  return `${relativeDirectory}/run-${maximum + 1}.log`;
}

function nextRunNumber(task: Pick<FlowTask, 'verifications'>): number {
  let maximum = 0;
  for (const run of task.verifications) {
    const match = /^run-(\d+)$/u.exec(run.id);
    if (match) maximum = Math.max(maximum, Number(match[1]));
  }
  return maximum + 1;
}

function posixRelative(from: string, to: string): string {
  return path.relative(from, to).split(path.sep).join('/');
}

async function runAdapterTest(
  workspace: string,
  projectRoot: string,
  metadata: ProjectMetadata,
  reference: TestReference,
  logPath: string,
  verbose: boolean,
): Promise<TestObservation> {
  const target = resolveVerifyTarget(metadata, reference);
  const runner = runnerFor(target.runner);
  const cwd = path.resolve(workspace, target.cwd);
  const log: string[] = [];
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  await mkdir(path.join(workspace, '.tiller/local'), { recursive: true });
  const reportDirectory = await mkdtemp(path.join(workspace, '.tiller/local/verify-'));
  const reportAbsolute = path.join(reportDirectory, 'report.jsonl');
  const reporterAbsolute = path.join(reportDirectory, 'reporter.mjs');
  const reportRelative = posixRelative(cwd, reportAbsolute);
  const reporterRelative = `./${posixRelative(cwd, reporterAbsolute)}`;
  let command = '';
  let evidence: TestEvidence = { verified: false, reason: '私有报告不存在。' };
  try {
    await copyFile(fileURLToPath(new URL('./test-reporter.js', import.meta.url)), reporterAbsolute);
    if (target.prepare?.length) {
      const [executable, ...args] = target.prepare;
      const prepare = await runProcess(cwd, executable!, args, displayCommand(executable!, args), log, verbose);
      if (prepare.exitCode !== 0) fail('VERIFY_PREPARE_FAILED', `验证准备步骤失败（退出码 ${prepare.exitCode ?? '无'}）。`);
    }
    const run = async (pattern: string | undefined): Promise<TestObservation> => {
      await rm(reportAbsolute, { force: true });
      const built = runner.build(target.reference, { reporter: reporterRelative, report: reportRelative }, pattern);
      for (const file of built.files ?? []) {
        if (file.name !== 'junit-gradle.init.gradle') fail('VERIFY_RUNNER_FAILED', '运行器声明了非预期的报告文件。');
        await writeFile(path.join(reportDirectory, file.name), file.content, 'utf8');
      }
      command = target.cwd === '.' ? built.display : `${target.cwd}$ ${built.display}`;
      for (const relative of built.freshDirectories ?? []) {
        const output = path.resolve(cwd, relative);
        const fromCwd = path.relative(cwd, output);
        if (!fromCwd || fromCwd === '..' || fromCwd.startsWith(`..${path.sep}`) || path.isAbsolute(fromCwd)) {
          fail('VERIFY_RUNNER_FAILED', `运行器输出目录越出仓库根：${relative}`);
        }
        await rm(output, { recursive: true, force: true });
      }
      const processRun = await runProcess(cwd, built.executable, built.args, command, log, verbose);
      let reportText = '';
      try {
        reportText = runner.loadReport
          ? await runner.loadReport(reportAbsolute, reportDirectory, cwd)
          : await readFile(reportAbsolute, 'utf8');
      } catch { /* Missing reports are unverified, never passed. */ }
      evidence = runner.parse(reportText, target.reference, path.resolve(workspace, reference.path));
      const result: FlowResult = evidence.outcome === 'failed' ? 'failed' : processRun.exitCode === 0 ? 'passed' : 'failed';
      if (processRun.timedOut) log.push('\n[tiller] 验证命令超时。\n');
      const finishedAtMs = Date.now();
      const finishedAt = new Date(finishedAtMs).toISOString();
      const durationMs = Math.max(0, finishedAtMs - startedAtMs);
      return {
        command, result, exitCode: processRun.exitCode, evidence: evidence.verified ? 'verified' : 'unverified',
        log: logPath, startedAt, finishedAt, durationMs,
      };
    };
    return await run(namePattern(target.reference));
  } finally {
    await mkdir(path.dirname(path.join(projectRoot, logPath)), { recursive: true });
    await writeFile(path.join(projectRoot, logPath), log.join(''), 'utf8');
    await rm(reportDirectory, { recursive: true, force: true });
  }
}

async function executeBaseline(
  root: string,
  base: string,
  metadata: ProjectMetadata,
  reference: TestReference,
  logPath: string,
  verbose: boolean,
): Promise<TestObservation> {
  if (base === 'no-git') fail('BASELINE_UNAVAILABLE', '失败先行验证需要 Git 基线，当前任务没有可用提交。');
  const holder = await mkdtemp(path.join(tmpdir(), 'tiller-baseline-'));
  const worktree = path.join(holder, 'worktree');
  let added = false;
  try {
    const created = await runGit(root, ['worktree', 'add', '--detach', worktree, base]);
    if (!created.ok) fail('BASELINE_WORKTREE_FAILED', `无法创建基线工作树：${created.stderr.trim()}`);
    added = true;
    await mkdir(path.dirname(path.join(worktree, reference.path)), { recursive: true });
    await copyFile(path.join(root, reference.path), path.join(worktree, reference.path));
    try {
      const dependencies = await lstat(path.join(root, 'node_modules'));
      if (dependencies.isDirectory()) await symlink(path.join(root, 'node_modules'), path.join(worktree, 'node_modules'), 'junction');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    return await runAdapterTest(worktree, root, metadata, reference, logPath, verbose);
  } finally {
    if (added) await runGit(root, ['worktree', 'remove', '--force', worktree]);
    await runGit(root, ['worktree', 'prune']);
    await rm(holder, { recursive: true, force: true });
  }
}

export async function verifyFlow(rootInput: string, id: string, input: FlowVerifyInput) {
  const { primary, taskRoot: root } = await resolveTaskCheckout(rootInput, id);
  return withProjectLock(root, async () => {
    const task = await readTask(root, id);
    assertTaskOpen(task);
    if (input.clearPremature) {
      if (input.test || input.case || input.reported || input.expectFail || (input.criteria?.length ?? 0)) {
        fail('INVALID_FLOW_INPUT', '--clear-premature 不能与 --test/--case/--criterion/--reported/--expect-fail 同用。');
      }
      const design = requiresDesign(task)
        ? [...task.confirmations].reverse().find(item => item.gate === 'design' && item.subject === designSubject(task))
        : undefined;
      const kept = design
        ? task.verifications.filter(run => Date.parse(run.at) >= Date.parse(design.at))
        : [];
      const removed = task.verifications.length - kept.length;
      if (!removed) {
        return { ok: true, id, cleared: 0, path: task.path, next: '没有可清除的过早 verify 段。' };
      }
      const at = new Date().toISOString();
      const draft: FlowTask = { ...task, verifications: kept, updatedAt: at };
      const live = await evaluateTaskStages(root, id, draft);
      const next: FlowTask = {
        ...draft, stages: live.stages, snapshotStage: live.stage.stage, snapshotStageReason: live.stage.reason,
      };
      await writeTaskState(root, id, task.stateContent, renderTaskState(next), next.meta.preExisting);
      const committed = await commitTaskRecords(root, id, 'chore: 清除过早验证');
      return {
        ok: true, id, cleared: removed, path: task.path, statePath: task.statePath,
        ...(committed.commit ? { recordsCommit: committed.commit } : {}),
        ...(committed.warning ? { warnings: [committed.warning] } : {}),
        next: `已清除 ${removed} 条设计确认前的 verify 段；可继续 confirm design 或按序重新 verify。`,
      };
    }
    if (requiresDesign(task)) {
      const design = [...task.confirmations].reverse().find(item => item.gate === 'design' && item.subject === designSubject(task));
      if (!design) {
        fail('VERIFY_BEFORE_DESIGN',
          `standard 任务须先确认设计再 verify；请运行 tiller confirm ${id} design。若历史已有错序 verify 段，可用 tiller verify ${id} --clear-premature 清除。`);
      }
    }
    const library = await readCaseLibrary(root);
    const requested = [...new Set((input.criteria ?? []).map(value => value.trim()).filter(Boolean))];
    if (Boolean(input.test) === Boolean(input.case)) fail('INVALID_FLOW_INPUT', 'verify 需要 --test "<文件::测试名>" 或 --case CASE-xxx，两者只能选一个。');
    let criteria: string[];
    let references: TestReference[] = [];
    let selectedCase: GlobalCase | undefined;
    if (input.case) {
      if (!/^CASE-\d+$/u.test(input.case.trim())) fail('INVALID_CASE_ID', '用例编号格式为 CASE-NNN。');
      selectedCase = library.cases.find(item => item.id === input.case!.trim());
      if (!selectedCase) fail('UNKNOWN_CASE', `全局用例不存在：${input.case}`);
      if (input.reported) fail('INVALID_FLOW_INPUT', '外部报告只接受 --test；--case 必须由 tiller 执行覆盖测试。');
      if (!selectedCase.tests.length) fail('CASE_PENDING', `用例 ${selectedCase.id} 待实现：尚无测试名引用该用例。先在测试名中加入 ${selectedCase.id}。`);
      const linkedCriteria = selectedCase.criteria.filter(value => value.startsWith(`${id}#`)).map(value => value.split('#')[1]!);
      criteria = requested.length ? requested : linkedCriteria;
      if (!criteria.length) fail('UNKNOWN_CRITERION', `用例 ${selectedCase.id} 不再内嵌任务 AC；请用 --criterion 指定本次验收条件。`);
      references = selectedCase.tests.map(reference => ({ ...reference }));
    } else {
      if (!input.test) fail('INVALID_FLOW_INPUT', 'verify 需要 --test "<文件::测试名>" 或 --case CASE-xxx。');
      const test = testReference(input.test);
      const reference = fallbackTestReference(test);
      if (!reference) fail('INVALID_TEST_REFERENCE', `测试引用无效：${test}`);
      for (const match of test.matchAll(/\bCASE-\d+\b/gu)) {
        if (!library.cases.some(item => item.id === match[0])) fail('UNKNOWN_CASE', `测试引用了不存在的用例 ${match[0]}：${test}`);
      }
      references = [reference];
      criteria = requested;
      if (!criteria.length) fail('INVALID_FLOW_INPUT', '至少提供一个 --criterion。');
    }
    for (const criterion of criteria) {
      if (!task.criteria.some(item => item.id === criterion)) fail('UNKNOWN_CRITERION', `验收条件不存在：${criterion}`);
    }
    if (input.test) {
      const test = references[0]!;
      if (!(await testExists(root, testLabel(test)))) fail('TEST_NOT_FOUND', `测试引用不存在：${testLabel(test)}`);
    }
    for (const reference of references) {
      if (!(await testExists(root, reference.path))) fail('TEST_NOT_FOUND', `测试文件不存在：${reference.path}`);
    }
    const expectFail = input.expectFail === true;
    if (expectFail && task.meta.type !== 'bugfix') fail('INVALID_EXPECT_FAIL', '--expect-fail 仅适用于 bugfix 任务。');
    if (expectFail && references.length !== 1) fail('INVALID_EXPECT_FAIL', '失败先行验证只能引用一个具名测试；请用 --test 指定。');
    if (expectFail && !references[0]!.name) fail('INVALID_EXPECT_FAIL', '失败先行验证必须引用具名测试（文件::测试名）。');
    const metadata = await readProjectMetadata(root);
    const entries: FlowVerification[] = [];
    const verifyActivityEvents: ActivityEvent[] = [];
    const status = await readGitStatus(root, { skipDotMVerify: true });
    const commit = status.ok && status.head ? status.head : 'no-git';
    const snapshot = createFlowGitSnapshot(root, task.meta.base, undefined, id);
    snapshot.status = status;
    const tree = await treeDigest(root, task.meta.scope, id, snapshot);
    const firstRunNumber = nextRunNumber(task);
    for (const [index, reference] of references.entries()) {
      const test = testLabel(reference);
      let command: string;
      let result: FlowResult;
      let exitCode: number | null = null;
      let source: FlowVerification['source'];
      let evidence: FlowVerification['evidence'];
      let reason: string | undefined;
      let logPath: string | undefined;
      let durationMs: number | undefined;
      let runAt = new Date().toISOString();
      if (!input.reported) {
        logPath = await nextLogPath(root, id, firstRunNumber - 1 + index);
        const observation = expectFail
          ? await executeBaseline(root, task.meta.base, metadata, reference, logPath, input.verbose === true)
          : await runAdapterTest(root, root, metadata, reference, logPath, input.verbose === true);
        command = observation.command;
        result = observation.result;
        exitCode = observation.exitCode;
        evidence = observation.evidence;
        durationMs = observation.durationMs;
        runAt = observation.finishedAt;
        source = 'executed';
        verifyActivityEvents.push({
          at: observation.finishedAt,
          kind: 'verify',
          stage: expectFail ? 'baseline-fail' : 'verify',
          startedAt: observation.startedAt,
          durationMs: observation.durationMs,
        });
        if (expectFail && evidence === 'verified' && result !== 'failed') {
          fail('EXPECTED_FAILURE_NOT_OBSERVED', `基线运行未出现具名测试失败：${reference.name}。`);
        }
      } else {
        if (expectFail) fail('INVALID_EXPECT_FAIL', '--expect-fail 必须由 tiller 在基线工作树中自主执行。');
        if (input.result === undefined) fail('INVALID_FLOW_INPUT', '外部报告必须提供 --result。');
        command = safeInput(text(input.command ?? '', '验证命令', 4000), '验证命令');
        reason = safeInput(text(input.reason ?? '', '外部报告理由', 1000), '外部报告理由');
        result = flowResult(input.result);
        source = 'reported';
        evidence = 'not-run';
        verifyActivityEvents.push({
          at: runAt,
          kind: 'verify',
          stage: 'verify',
        });
      }
      const caseIds = input.case ? [selectedCase!.id] : casesForTest(library, test).map(item => item.id);
      entries.push({
        id: `run-${firstRunNumber + index}`,
        criterion: criteria[0]!, test, cases: caseIds, command, result, exitCode, commit, at: runAt, tree, source, evidence,
        ...(reason ? { reason } : {}), ...(expectFail ? { expectFail: true, baseline: task.meta.base } : {}),
        ...(logPath ? { log: logPath } : {}),
        ...(durationMs !== undefined ? { durationMs } : {}),
      });
    }
    const at = new Date().toISOString();
    const nextEntries: FlowVerification[] = [];
    for (const [criterionIndex, criterion] of criteria.entries()) {
      for (const [entryIndex, entry] of entries.entries()) {
        nextEntries.push({
          ...entry, criterion,
          id: `run-${firstRunNumber + criterionIndex * entries.length + entryIndex}`,
        });
      }
    }
    const dirtyMtimes = await snapshotDirtyFileMtimes(root, Date.parse(task.meta.created), Date.parse(at), status);
    await appendTaskActivity(primary, id, [...dirtyMtimes, ...verifyActivityEvents]);
    const bumpedStages = bumpStageAttempt(task.stages, expectFail ? 'baseline-fail' : 'verify', at);
    const draft: FlowTask = {
      ...task, stages: bumpedStages, verifications: [...task.verifications, ...nextEntries], updatedAt: at,
    };
    const live = await evaluateTaskStages(root, id, draft, { allowReported: input.reported === true }, { tree, snapshot });
    const metrics = await buildTaskMetrics({
      primaryRoot: primary,
      taskRoot: root,
      metadata,
      task: { ...draft, stages: live.stages },
      now: at,
      status,
    });
    const next: FlowTask = {
      ...draft, stages: live.stages, timing: metrics.timing, effort: metrics.effort,
      snapshotStage: live.stage.stage, snapshotStageReason: live.stage.reason,
    };
    await writeTaskState(root, id, task.stateContent, renderTaskState(next), next.meta.preExisting);
    const ready = expectFail
      ? nextEntries.every(entry => entry.evidence === 'verified' && entry.result === 'failed')
      : nextEntries.every(entry => entry.result === 'passed');
    const result: FlowResult = expectFail ? 'failed' : ready ? 'passed' : 'failed';
    const evidence = nextEntries.every(entry => entry.evidence === 'verified') ? 'verified'
      : nextEntries.every(entry => entry.evidence === 'not-run') ? 'not-run' : 'unverified';
    const tests = entries.map(entry => entry.test);
    const logs = nextEntries.flatMap(entry => entry.log ? [entry.log] : []);
    const touchedKeys = new Set(nextEntries.flatMap(entry => [
      `AC:${entry.criterion}`,
      ...entry.cases.map(caseId => `CASE:${caseId}`),
    ]));
    const stops = retryStops(next).filter(stop => touchedKeys.has(stop.key));
    const nextCommand = stops.length
      ? stops.map(retryStopMessage).join(' ')
      : expectFail
        ? `修复后在当前代码运行：tiller verify ${id} --criterion ${criteria[0]} --test "${entries[0]!.test}"`
        : evidence === 'unverified' ? `check 将阻断未核实记录：tiller check ${id}`
          : ready ? `tiller check ${id}` : '修复后重新运行验证';
    return {
      id, result, ready, cases: [...new Set(entries.flatMap(entry => entry.cases))], tests,
      commit, tree, evidence, ...(logs[0] ? { log: logs[0] } : {}), ...(logs.length > 1 ? { logs } : {}),
      ...(stops.length ? { stop: true, retryStops: stops } : {}), entries: nextEntries, next: nextCommand,
    };
  });
}
