import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  cli, failure, initializedFixture, put, read, success, taskRecordRoot,
} from './helpers.mjs';
import {
  DEFAULT_DAY_HOURS, DEFAULT_IDLE_GAP_MS, computeTaskEffort, computeTaskTiming, inspectFlow, parseComplexityInput,
  parseEstimateInput,
} from '../dist/flow.js';
import { recordSafety } from '../dist/flow-doc.js';
import { managedDigest, parseMetadata } from '../dist/core.js';

const repository = fileURLToPath(new URL('../', import.meta.url));

function git(root, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid', ...args], {
    cwd: root, encoding: 'utf8', timeout: 20_000,
  });
  assert.ifError(result.error && result.error.code !== 'EPERM' ? result.error : null);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function setupRepo(t, projectPatch = null) {
  const root = initializedFixture(t);
  if (projectPatch) {
    const meta = JSON.parse(read(root, '.tiller/project.json'));
    put(root, '.tiller/project.json', `${JSON.stringify({ ...meta, ...projectPatch }, null, 2)}\n`);
  }
  put(root, 'src/app.mjs', 'export const ok = true;\n');
  put(root, '.tiller/specs/modules/workflow/requirements.md', '# Workflow\n\n## 行为\n\n保持稳定。\n\n## 验收条件\n\n- AC-1: 行为稳定\n');
  put(root, '.tiller/specs/modules/workflow/design.md', '# Workflow design\n\n## 方案\n\n保持轻量。\n');
  put(root, '.tiller/specs/decisions.md', '# Decisions\n\n## 2026-11-29 决策\n\n- 保持轻量。\n');
  put(root, 'test/app.test.mjs', "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('CASE-001 app works', () => assert.equal(1, 1));\n");
  put(root, '.tiller/cases/modules/workflow/behavior.md', [
    '# workflow behavior',
    '',
    '## CASE-001 app works',
    '',
    '- 类型：behavior',
    '- 优先级：high',
    '- 模块：workflow',
    '- 关联 AC：AC-1',
    '- 需求：`.tiller/specs/modules/workflow/requirements.md`',
    '',
    '### 前置条件',
    '',
    '- 工程已初始化。',
    '',
    '### 步骤',
    '',
    '- 运行测试。',
    '',
    '### 输入',
    '',
    '- 默认输入。',
    '',
    '### 预期结果',
    '',
    '- 行为稳定。',
    '',
  ].join('\n'));
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'chore(workflow): 准备基线');
  return root;
}

function fillDesign(root, id) {
  const wt = taskRecordRoot(root, id);
  const rel = `.tiller/task/${id}/task.md`;
  const current = read(wt, rel);
  const next = current.replace(/## 设计[\s\S]*$/u, [
    '## 设计',
    '',
    '### 方案',
    '',
    '按统一事件切段与多维度工时模型实现。',
    '',
    '### 失败处理',
    '',
    '非法输入返回稳定错误码，缺失流水安全回退。',
    '',
    '### 取舍',
    '',
    '使用全 Agent 兼容的工作流事件切段，不耦合私有日志。',
    '',
    '### 影响与风险',
    '',
    '新增字段可选，保持历史状态文件完全兼容。',
    '',
    '### 验证入口',
    '',
    'node --test test/app.test.mjs',
    '',
  ].join('\n'));
  put(wt, rel, next);
}

test('CASE-384 verify 记录精确 durationMs 且 state.json 自动维护闭环 timing', t => {
  // 1. Pure closed-loop timing algebra with gate waits, idle breaks, >idleGap verify interval, and reopen.
  const t0 = Date.parse('2026-11-29T10:00:00.000Z');
  const min = 60_000;
  const reqAt = t0 + 42 * min;        // 2m active drafting + 40m human wait
  const designAt = t0 + 50 * min;     // 3m active design + 5m human wait
  const verifyStart = t0 + 175 * min; // 120m overnight/lunch idle gap after 5m coding, then 12m long verify (>10m idleGap)
  const verifyEnd = t0 + 187 * min;
  const acceptAt = t0 + 202 * min;    // 15m human acceptance wait
  const reopenAt = t0 + 232 * min;    // 30m idle gap before reopen
  const fixAt = t0 + 236 * min;       // 4m active rework after reopen
  const finalAcceptAt = t0 + 240 * min; // 4m human wait before final accept

  const timing = computeTaskTiming({
    createdAt: new Date(t0).toISOString(),
    endAt: new Date(finalAcceptAt).toISOString(),
    idleGapMs: DEFAULT_IDLE_GAP_MS,
    workPoints: [
      t0 + 2 * min,
      t0 + 45 * min,
      t0 + 55 * min,
      t0 + 175 * min,
      fixAt,
    ],
    verifyIntervals: [[verifyStart, verifyEnd]],
    gates: [
      { gate: 'requirements', at: reqAt },
      { gate: 'design', at: designAt },
      { gate: 'acceptance', at: acceptAt },
      { gate: 'acceptance', at: finalAcceptAt },
    ],
    reopens: [reopenAt],
    stageAt: ts => {
      if (ts <= reqAt) return 'requirements';
      if (ts <= designAt) return 'design';
      return 'verify';
    },
  });

  assert.equal(timing.mode, 'estimated');
  assert.equal(timing.idleGapMs, DEFAULT_IDLE_GAP_MS);
  assert.equal(timing.wallClockMs, 240 * min);
  // Active segments: [0,2] (2m) + [42,45] (3m) + [50,55] (5m) + [175,187] (12m verify) + [232,236] (4m) = 26m
  assert.equal(timing.activeMs, 26 * min);
  assert.equal(timing.verifyMs, 12 * min);
  // Human wait segments: [2,42] (40m) + [45,50] (5m) + [187,202] (15m) + [236,240] (4m) = 64m
  assert.equal(timing.humanWaitMs, 64 * min);
  // Idle segments: [55,175] (120m) + [202,232] (30m) = 150m
  assert.equal(timing.idleMs, 150 * min);
  assert.equal(timing.activeMs + timing.humanWaitMs + timing.idleMs, timing.wallClockMs);
  assert.ok(timing.verifyMs <= timing.activeMs);
  assert.equal(timing.byStage.requirements, 2 * min);
  assert.equal(timing.byStage.design, 3 * min);
  assert.equal(timing.byStage.verify, 21 * min);
  const stageSum = Object.values(timing.byStage).reduce((acc, value) => acc + value, 0);
  assert.equal(stageSum, timing.activeMs);

  // Clock skew resilience: endAt earlier than createdAt never yields negative durations.
  const skewed = computeTaskTiming({
    createdAt: new Date(t0 + 10_000).toISOString(),
    endAt: new Date(t0).toISOString(),
    workPoints: [t0 - 5000],
    verifyIntervals: [[t0 - 2000, t0 + 20_000]],
    gates: [],
    reopens: [],
    stageAt: () => 'requirements',
  });
  assert.equal(skewed.wallClockMs, 0);
  assert.equal(skewed.activeMs, 0);
  assert.equal(skewed.humanWaitMs, 0);
  assert.equal(skewed.idleMs, 0);

  // 2. End-to-end CLI flow records verification durationMs and closed-loop timing in state.json.
  const root = setupRepo(t);
  const id = '20261129-timing-e2e';
  success(cli(root, 'start', id, '--title', '计时验证', '--requirement', '记录执行耗时',
    '--criterion', 'AC-1=行为稳定', '--type', 'feature', '--size', 'standard', '--target', 'src', '--target', 'test'));
  const wt = taskRecordRoot(root, id);
  success(cli(wt, 'confirm', id, 'requirements', '--by', 'Alice', '--no-spec-change', '--spec-reason', '测试夹具不改全局规格'));
  fillDesign(root, id);
  success(cli(wt, 'confirm', id, 'design', '--by', 'Alice', '--no-design-sync', '--design-reason', '测试夹具不改模块设计'));
  put(wt, 'src/app.mjs', 'export const ok = true;\nexport const value = 42;\n');
  git(wt, 'add', 'src/app.mjs');
  git(wt, 'commit', '--quiet', '-m', 'feat(workflow): 更新实现');
  const verified = success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--case', 'CASE-001'));
  assert.equal(verified.result, 'passed');
  assert.equal(Number.isInteger(verified.entries[0].durationMs), true);
  assert.ok(verified.entries[0].durationMs >= 0);

  const accepted = success(cli(wt, 'accept', id, '--by', 'Alice'));
  assert.ok(accepted.timing);
  const state = JSON.parse(read(wt, `.tiller/task/${id}/state.json`));
  assert.equal(Number.isInteger(state.verifications[0].durationMs), true);
  assert.equal(state.timing.mode, 'estimated');
  assert.equal(
    state.timing.activeMs + state.timing.humanWaitMs + state.timing.idleMs,
    state.timing.wallClockMs,
  );
  assert.ok(state.timing.verifyMs <= state.timing.activeMs);
  assert.ok(existsSync(join(root, `.tiller/local/${id}/activity.jsonl`)));
  // Local activity log must live under primary .tiller/local and never dirty worktree git status.
  assert.equal(git(wt, 'status', '--short'), '');
});

test('CASE-385 多维度人工基线自动计算与 complexity/estimate 人工强制覆盖', t => {
  // 1. Unit calibration checks across distinct complexity & non-code engineering floor scenarios.
  assert.equal(parseEstimateInput('30m'), 30 * 60_000);
  assert.equal(parseEstimateInput('1.5h'), 90 * 60_000);
  assert.equal(parseEstimateInput('0.5d', DEFAULT_DAY_HOURS), 3 * 3_600_000);
  assert.equal(parseComplexityInput('VERY-HIGH'), 'very-high');
  assert.throws(() => parseEstimateInput('0h'));
  assert.throws(() => parseEstimateInput('abc'));
  assert.throws(() => parseComplexityInput('extreme'));

  const now = '2026-11-29T12:00:00.000Z';
  const smallBug = computeTaskEffort({
    type: 'bugfix', size: 'small', criteriaCount: 2, caseCount: 2, hasDesign: false, hasReview: false,
    explicitComplexity: 'low', now,
    diff: {
      gitAvailable: true, codeFiles: 2, codeAdded: 18, codeDeleted: 5,
      testFiles: 1, testAdded: 55, testDeleted: 0, docFiles: 1, docAdded: 25, docDeleted: 0,
      totalFiles: 3, modules: ['user'], repoCount: 1,
    },
  });
  const deadlockBug = computeTaskEffort({
    type: 'bugfix', size: 'small', criteriaCount: 2, caseCount: 2, hasDesign: false, hasReview: false,
    explicitComplexity: 'very-high', now,
    diff: {
      gitAvailable: true, codeFiles: 1, codeAdded: 15, codeDeleted: 8,
      testFiles: 1, testAdded: 90, testDeleted: 0, docFiles: 1, docAdded: 30, docDeleted: 0,
      totalFiles: 3, modules: ['lock'], repoCount: 1,
    },
  });
  const researchTask = computeTaskEffort({
    type: 'research', size: 'standard', criteriaCount: 3, caseCount: 0, hasDesign: true, hasReview: false,
    explicitComplexity: 'high', now,
    diff: {
      gitAvailable: true, codeFiles: 0, codeAdded: 0, codeDeleted: 0,
      testFiles: 0, testAdded: 0, testDeleted: 0, docFiles: 2, docAdded: 320, docDeleted: 0,
      totalFiles: 2, modules: ['sync'], repoCount: 1,
    },
  });
  const binlogSync = computeTaskEffort({
    type: 'feature', size: 'standard', criteriaCount: 10, caseCount: 12, hasDesign: true, hasReview: true,
    explicitComplexity: 'very-high', now,
    diff: {
      gitAvailable: true, codeFiles: 16, codeAdded: 2200, codeDeleted: 120,
      testFiles: 6, testAdded: 1400, testDeleted: 50, docFiles: 2, docAdded: 450, docDeleted: 20,
      totalFiles: 24, modules: ['m1', 'm2', 'm3', 'm4', 'm5'], repoCount: 2,
    },
  });

  // 1.5h for small bugfix, ~20h for very-high deadlock, ~19h for high POC research, ~89h for binlog sync
  assert.equal(smallBug.humanEstimateMs, 1.5 * 3_600_000);
  assert.ok(deadlockBug.humanEstimateMs >= 18 * 3_600_000 && deadlockBug.humanEstimateMs <= 24 * 3_600_000);
  assert.ok(researchTask.humanEstimateMs >= 16 * 3_600_000 && researchTask.humanEstimateMs <= 22 * 3_600_000);
  assert.ok(binlogSync.humanEstimateMs >= 80 * 3_600_000 && binlogSync.humanEstimateMs <= 100 * 3_600_000);
  assert.equal(smallBug.source, 'formula');
  assert.match(smallBug.basis, /bugfix\/small\/low/u);

  // 2. Project metadata config validation & custom override.
  const root = setupRepo(t, {
    timing: { idleGapMs: 300_000 },
    effort: { dayHours: 8, typeMultipliers: { feature: 2.0 } },
  });
  const parsedMeta = parseMetadata(read(root, '.tiller/project.json'));
  assert.equal(parsedMeta.timing?.idleGapMs, 300_000);
  assert.equal(parsedMeta.effort?.dayHours, 8);
  assert.throws(() => parseMetadata(JSON.stringify({ ...parsedMeta, timing: { idleGapMs: 10 } })));
  assert.throws(() => parseMetadata(JSON.stringify({ ...parsedMeta, effort: { dayHours: 0 } })));

  // 3. CLI end-to-end: formula default -> manual --estimate lock -> explicit re-override using custom dayHours=8.
  const id = '20261129-effort-override';
  const started = success(cli(root, 'start', id, '--title', '基线覆盖测试', '--requirement', '测试工时公式与覆盖',
    '--criterion', 'AC-1=行为稳定', '--type', 'feature', '--size', 'standard',
    '--complexity', 'high', '--target', 'src', '--target', 'test'));
  assert.equal(started.effort.source, 'formula');
  assert.equal(started.effort.complexity, 'high');
  assert.equal(started.effort.complexitySource, 'manual');
  assert.equal(started.timing.idleGapMs, 300_000);

  const wt = taskRecordRoot(root, id);
  // Invalid --estimate fails fast.
  const badEstimate = failure(cli(wt, 'confirm', id, 'requirements', '--estimate', '0h'));
  assert.equal(badEstimate.error.code, 'INVALID_ARGUMENT');

  // Force manual estimate during requirements confirmation.
  const confirmed = success(cli(wt, 'confirm', id, 'requirements', '--by', 'Bob', '--estimate', '4h', '--no-spec-change', '--spec-reason', '测试夹具不改全局规格'));
  assert.equal(confirmed.effort.source, 'manual');
  assert.equal(confirmed.effort.humanEstimateMs, 4 * 3_600_000);
  assert.equal(confirmed.effort.by, 'Bob');
  assert.ok(confirmed.effort.formulaMs > 0);
  assert.equal(confirmed.effort.complexity, 'high');

  // Subsequent design confirm & verify MUST NOT overwrite manual estimate, while still refreshing formulaMs.
  fillDesign(root, id);
  success(cli(wt, 'confirm', id, 'design', '--by', 'Bob', '--no-design-sync', '--design-reason', '测试夹具不改模块设计'));
  put(wt, 'src/app.mjs', `${'export const line = 1;\n'.repeat(250)}`);
  git(wt, 'add', 'src/app.mjs');
  git(wt, 'commit', '--quiet', '-m', 'feat(workflow): 扩充逻辑代码');
  success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--case', 'CASE-001'));

  const afterVerify = JSON.parse(read(wt, `.tiller/task/${id}/state.json`));
  assert.equal(afterVerify.effort.source, 'manual');
  assert.equal(afterVerify.effort.humanEstimateMs, 4 * 3_600_000);
  assert.equal(afterVerify.effort.complexity, 'high');
  assert.ok(afterVerify.effort.formulaMs > confirmed.effort.formulaMs);

  // Explicit --estimate 1d at accept overrides with project dayHours = 8 -> 8h.
  const accepted = success(cli(wt, 'accept', id, '--by', 'Bob', '--estimate', '1d'));
  assert.equal(accepted.effort.source, 'manual');
  assert.equal(accepted.effort.humanEstimateMs, 8 * 3_600_000);
});

test('CASE-386 check 严格只读且向后兼容历史 state.json 并满足记录安全', t => {
  const root = setupRepo(t);

  // 1. Legacy version: 2 state.json without timing, effort, or verification durationMs.
  const legacyId = '20261129-legacy-v2';
  put(root, `.tiller/task/${legacyId}/task.md`, [
    '# 历史状态文件兼容',
    '',
    '## 需求',
    '',
    '### 使用场景',
    '',
    '- 历史任务不含 timing 和 effort 字段。',
    '',
    '### 目标',
    '',
    '确保历史 version 2 state.json 正常读取。',
    '',
    '### 业务范围',
    '',
    '- 做：保持兼容。',
    '- 不做：不改历史文件。',
    '',
    '### 关键行为',
    '',
    '- AC-1：行为稳定',
    '',
    '### 异常与边界',
    '',
    '- 缺失新字段不报错。',
    '',
    '### 验收条件',
    '',
    '- AC-1: 行为稳定',
    '',
  ].join('\n'));
  put(root, `.tiller/task/${legacyId}/state.json`, `${JSON.stringify({
    version: 2,
    id: legacyId,
    title: '历史状态文件兼容',
    type: 'documentation',
    size: 'small',
    stage: '已开始',
    stageReason: '任务已建立，等待需求确认。',
    createdAt: '2026-11-28T08:00:00.000Z',
    updatedAt: '2026-11-28T08:00:00.000Z',
    base: git(root, 'rev-parse', 'HEAD'),
    scope: ['.'],
    format: 'structured',
    stages: [
      { id: 'requirements', name: '需求确认', required: true, status: 'pending', attempts: 0, updatedAt: '2026-11-28T08:00:00.000Z', summary: '待确认需求' },
      { id: 'review', name: '独立评审', required: false, status: 'skipped', attempts: 0, updatedAt: '2026-11-28T08:00:00.000Z', summary: '按需执行' },
      { id: 'acceptance', name: '交付验收', required: true, status: 'pending', attempts: 0, updatedAt: '2026-11-28T08:00:00.000Z', summary: '待交付验收' },
    ],
    confirmations: [],
    verifications: [],
    review: null,
    closures: [],
  }, null, 2)}\n`);
  const legacyResumed = success(cli(root, 'resume', legacyId));
  assert.equal(legacyResumed.id, legacyId);
  assert.equal(legacyResumed.timing, undefined);
  assert.equal(legacyResumed.effort, undefined);

  // 2. Active new task: verify check is strictly read-only and state.json passes recordSafety.
  const id = '20261129-readonly-safety';
  success(cli(root, 'start', id, '--title', '只读与安全', '--requirement', '校验 check 只读与安全',
    '--criterion', 'AC-1=行为稳定', '--type', 'feature', '--size', 'small'));
  const wt = taskRecordRoot(root, id);
  success(cli(wt, 'confirm', id, 'requirements', '--by', 'Alice', '--no-spec-change', '--spec-reason', '测试夹具不改全局规格'));
  success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--case', 'CASE-001'));

  const taskPath = join(wt, `.tiller/task/${id}/task.md`);
  const statePath = join(wt, `.tiller/task/${id}/state.json`);
  const activityPath = join(root, `.tiller/local/${id}/activity.jsonl`);
  const beforeTask = readFileSync(taskPath, 'utf8');
  const beforeState = readFileSync(statePath, 'utf8');
  const beforeActivity = readFileSync(activityPath, 'utf8');
  const beforeActivitySize = statSync(activityPath).size;
  const beforeStatus = git(wt, 'status', '--short');

  // State JSON must contain zero local absolute paths or secrets.
  assert.deepEqual(recordSafety(beforeState), []);

  const checked = success(cli(wt, 'check', id));
  assert.equal(checked.ready, true);
  assert.equal(readFileSync(taskPath, 'utf8'), beforeTask);
  assert.equal(readFileSync(statePath, 'utf8'), beforeState);
  assert.equal(readFileSync(activityPath, 'utf8'), beforeActivity);
  assert.equal(statSync(activityPath).size, beforeActivitySize);
  assert.equal(git(wt, 'status', '--short'), beforeStatus);
});

test('CASE-387 tiller stats 汇总耗时、人工基线、节省工时与执行加速比', t => {
  const root = setupRepo(t);
  const head = git(root, 'rev-parse', 'HEAD');

  const writeState = (id, state) => {
    put(root, `.tiller/task/${id}/task.md`, `# ${state.title}\n\n## 需求\n\n- AC-1: ok\n`);
    put(root, `.tiller/task/${id}/state.json`, `${JSON.stringify(state, null, 2)}\n`);
  };

  // Task 1: formula effort (2h) + timing (active 30m, verify 5m, wait 15m, idle 10m => wall 60m)
  writeState('20261129-stats-formula', {
    version: 2, id: '20261129-stats-formula', title: '公式任务', type: 'feature', size: 'small',
    stage: '已验收', stageReason: '交付验收有效。',
    createdAt: '2026-11-29T08:00:00.000Z', updatedAt: '2026-11-29T09:00:00.000Z',
    base: head, scope: ['.'], format: 'structured',
    stages: [{ id: 'requirements', name: '需求确认', required: true, status: 'passed', attempts: 1, summary: 'ok' }],
    timing: {
      mode: 'estimated', idleGapMs: 600_000, wallClockMs: 3_600_000, activeMs: 1_800_000,
      verifyMs: 300_000, humanWaitMs: 900_000, idleMs: 900_000, byStage: { verify: 1_800_000 }, samples: 4,
    },
    effort: {
      humanEstimateMs: 7_200_000, formulaMs: 7_200_000, source: 'formula', complexity: 'medium',
      complexitySource: 'auto', basis: 'feature/small/medium, 1 AC, 2 files', updatedAt: '2026-11-29T09:00:00.000Z',
    },
    confirmations: [], verifications: [], review: null, closures: [],
  });

  // Task 2: manual effort (6h) + timing (active 60m, verify 10m, wait 30m, idle 30m => wall 120m)
  writeState('20261129-stats-manual', {
    version: 2, id: '20261129-stats-manual', title: '人工覆盖任务', type: 'bugfix', size: 'standard',
    stage: '已验收', stageReason: '交付验收有效。',
    createdAt: '2026-11-29T10:00:00.000Z', updatedAt: '2026-11-29T12:00:00.000Z',
    base: head, scope: ['src'], format: 'structured',
    stages: [{ id: 'requirements', name: '需求确认', required: true, status: 'passed', attempts: 1, summary: 'ok' }],
    timing: {
      mode: 'estimated', idleGapMs: 600_000, wallClockMs: 7_200_000, activeMs: 3_600_000,
      verifyMs: 600_000, humanWaitMs: 1_800_000, idleMs: 1_800_000, byStage: { verify: 3_600_000 }, samples: 6,
    },
    effort: {
      humanEstimateMs: 21_600_000, formulaMs: 14_400_000, source: 'manual', complexity: 'high',
      complexitySource: 'manual', by: 'Alice', basis: 'bugfix/standard/high, 2 AC, 3 files',
      updatedAt: '2026-11-29T12:00:00.000Z',
    },
    confirmations: [], verifications: [], review: null, closures: [],
  });

  // Task 3: historical v2 task without timing or effort (must NOT pollute averages or ratios).
  writeState('20261129-stats-legacy', {
    version: 2, id: '20261129-stats-legacy', title: '历史无指标任务', type: 'documentation', size: 'small',
    stage: '已验收', stageReason: '交付验收有效。',
    createdAt: '2026-11-29T13:00:00.000Z', updatedAt: '2026-11-29T13:10:00.000Z',
    base: head, scope: ['.'], format: 'structured',
    stages: [{ id: 'requirements', name: '需求确认', required: true, status: 'passed', attempts: 1, summary: 'ok' }],
    confirmations: [], verifications: [], review: null, closures: [],
  });

  const report = success(cli(root, 'stats'));
  assert.equal(report.matched, 3);
  assert.equal(report.timing.measuredTasks, 2);
  assert.equal(report.timing.totalWallClockMs, 10_800_000);
  assert.equal(report.timing.totalActiveMs, 5_400_000);
  assert.equal(report.timing.totalVerifyMs, 900_000);
  assert.equal(report.timing.totalHumanWaitMs, 2_700_000);
  assert.equal(report.timing.avgActiveMs, 2_700_000);

  assert.equal(report.effort.estimatedTasks, 2);
  assert.equal(report.effort.manualCount, 1);
  assert.equal(report.effort.formulaCount, 1);
  assert.equal(report.effort.totalHumanEstimateMs, 28_800_000);
  assert.equal(report.effort.avgHumanEstimateMs, 14_400_000);

  // Saved = 28.8M - 5.4M = 23.4M; speedup = 28.8 / 5.4 = 5.33; cycleRatio = 28.8 / 10.8 = 2.67
  assert.equal(report.efficiency.pairedTasks, 2);
  assert.equal(report.efficiency.totalSavedMs, 23_400_000);
  assert.equal(report.efficiency.avgSavedMs, 11_700_000);
  assert.equal(report.efficiency.speedup, 5.33);
  assert.equal(report.efficiency.cycleRatio, 2.67);

  const legacySummary = report.tasks.find(item => item.id === '20261129-stats-legacy');
  assert.equal(legacySummary.timing, undefined);
  assert.equal(legacySummary.effort, undefined);

  // Zero activeMs filter guard: speedup returns null instead of Infinity/NaN.
  const onlyLegacy = success(cli(root, 'stats', '--type', 'documentation'));
  assert.equal(onlyLegacy.timing.measuredTasks, 0);
  assert.equal(onlyLegacy.timing.avgActiveMs, null);
  assert.equal(onlyLegacy.effort.estimatedTasks, 0);
  assert.equal(onlyLegacy.efficiency.speedup, null);
});

test('CASE-388 check 与 inspectFlow 回显 timing 与 effort 且保持只读与历史兼容', async t => {
  const root = setupRepo(t);
  const head = git(root, 'rev-parse', 'HEAD');

  // 1. New task: check & inspectFlow echo timing and effort while staying strictly read-only.
  const id = '20261129-check-echo';
  success(cli(root, 'start', id, '--title', '自检回显', '--requirement', '回显 timing 和 effort',
    '--criterion', 'AC-1=行为稳定', '--type', 'feature', '--size', 'small'));
  const wt = taskRecordRoot(root, id);
  success(cli(wt, 'confirm', id, 'requirements', '--by', 'Alice', '--no-spec-change', '--spec-reason', '测试夹具不改全局规格'));
  success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--case', 'CASE-001'));

  const statePath = join(wt, `.tiller/task/${id}/state.json`);
  const activityPath = join(root, `.tiller/local/${id}/activity.jsonl`);
  const beforeState = readFileSync(statePath, 'utf8');
  const beforeActivity = readFileSync(activityPath, 'utf8');
  const parsedState = JSON.parse(beforeState);

  const checked = success(cli(wt, 'check', id));
  assert.equal(checked.ready, true);
  assert.deepEqual(checked.timing, parsedState.timing);
  assert.deepEqual(checked.effort, parsedState.effort);
  assert.equal(readFileSync(statePath, 'utf8'), beforeState);
  assert.equal(readFileSync(activityPath, 'utf8'), beforeActivity);

  const inspected = await inspectFlow(wt, id);
  assert.deepEqual(inspected.timing, parsedState.timing);
  assert.deepEqual(inspected.effort, parsedState.effort);

  // 2. Historical version: 2 task without timing/effort: check omits them cleanly.
  const legacyId = '20261129-check-legacy';
  put(root, `.tiller/task/${legacyId}/task.md`, '# 历史检查\n\n## 需求\n\n### 使用场景\n\n- 兼容历史。\n\n### 目标\n\n保持兼容。\n\n### 业务范围\n\n- 做：保持兼容。\n- 不做：改旧文件。\n\n### 关键行为\n\n- AC-1：行为稳定\n\n### 异常与边界\n\n- 省略缺失字段。\n\n### 验收条件\n\n- AC-1: 行为稳定\n');
  put(root, `.tiller/task/${legacyId}/state.json`, `${JSON.stringify({
    version: 2, id: legacyId, title: '历史检查', type: 'documentation', size: 'small',
    stage: '已开始', stageReason: '任务已建立，等待需求确认。',
    createdAt: '2026-11-28T08:00:00.000Z', updatedAt: '2026-11-28T08:00:00.000Z',
    base: head, scope: ['.'], format: 'structured',
    stages: [
      { id: 'requirements', name: '需求确认', required: true, status: 'pending', attempts: 0, summary: '待确认需求' },
      { id: 'review', name: '独立评审', required: false, status: 'skipped', attempts: 0, summary: '按需执行' },
      { id: 'acceptance', name: '交付验收', required: true, status: 'pending', attempts: 0, summary: '待交付验收' },
    ],
    confirmations: [], verifications: [], review: null, closures: [],
  }, null, 2)}\n`);
  const legacyChecked = await inspectFlow(root, legacyId);
  assert.equal(Object.hasOwn(legacyChecked, 'timing'), false);
  assert.equal(Object.hasOwn(legacyChecked, 'effort'), false);
});

test('CASE-389 交付规则与入口指引明确验收顺带汇报 timing 与 effort 且不超字符预算', () => {
  const distDelivery = read(repository, 'resources/rules/activities/delivery.md');
  const localDelivery = read(repository, '.tiller/rules/activities/delivery.md');
  const distEntry = read(repository, 'resources/entry.md');
  const localAgents = read(repository, 'AGENTS.md');

  assert.equal(localDelivery.replace(/\r\n/gu, '\n'), distDelivery.replace(/\r\n/gu, '\n'));
  assert.ok(localAgents.replace(/\r\n/gu, '\n').includes(distEntry.replace(/\r\n/gu, '\n').trim()));

  for (const content of [distDelivery, distEntry]) {
    assert.match(content, /timing/u);
    assert.match(content, /effort/u);
    assert.match(content, /--estimate/u);
    assert.match(content, /--complexity/u);
  }
  assert.match(distDelivery, /不新增额外人工门禁/u);

  const meta = parseMetadata(read(repository, '.tiller/project.json'));
  assert.equal(meta.managedFiles['AGENTS.md'], managedDigest('AGENTS.md', localAgents));
  assert.equal(
    meta.managedFiles['.tiller/rules/activities/delivery.md'],
    managedDigest('.tiller/rules/activities/delivery.md', localDelivery),
  );

  const required = ['resources/entry.md', 'resources/usage.md', 'resources/rules/index.md', 'resources/rules/core.md'];
  const totalChars = required.reduce((sum, relative) => sum + read(repository, relative).length, 0);
  assert.ok(totalChars <= 8000, `required managed docs should stay <= 8000 chars, got ${totalChars}`);
});
