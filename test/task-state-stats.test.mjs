import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  cli, commitFixtures, failure, initializedFixture, put, read, success, taskRecordRoot,
} from './helpers.mjs';
import { STAGE_BLUEPRINTS } from '../dist/flow.js';

const repository = fileURLToPath(new URL('../', import.meta.url));

function git(root, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid', ...args], {
    cwd: root, encoding: 'utf8', timeout: 20_000,
  });
  assert.ifError(result.error && result.error.code !== 'EPERM' ? result.error : null);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function setupRepo(t) {
  const root = initializedFixture(t);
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
    '按声明式配置与纯分离状态文件实现。',
    '',
    '### 失败处理',
    '',
    '异常时返回稳定错误码并保留原文件。',
    '',
    '### 取舍',
    '',
    '保持零运行时依赖，不恢复重型状态机。',
    '',
    '### 影响与风险',
    '',
    '仅影响声明范围内的代码与记录。',
    '',
    '### 验证入口',
    '',
    'node --test test/app.test.mjs',
    '',
  ].join('\n'));
  put(wt, rel, next);
}

test('CASE-376 start 生成纯人读 task.md 与按 11 类任务冻结 stages 的 state.json', t => {
  const root = setupRepo(t);
  const expectedTypes = [
    'feature', 'bugfix', 'improvement', 'migration', 'operations',
    'validation', 'review', 'requirements', 'analysis', 'research', 'documentation',
  ];

  for (const type of expectedTypes) {
    for (const size of ['standard', 'small']) {
      const id = `20261129-${type}-${size}`;
      const args = [
        'start', id, '--title', `${type} ${size}`, '--requirement', `Verify ${type} ${size} blueprint.`,
        '--criterion', 'AC-1=行为稳定', '--type', type, '--size', size,
        ...(size === 'standard' ? ['--target', 'src', '--target', 'test'] : []),
      ];
      const started = success(cli(root, ...args));
      const wt = taskRecordRoot(root, id);
      const doc = read(wt, `.tiller/task/${id}/task.md`);
      const rawState = read(wt, `.tiller/task/${id}/state.json`);
      const state = JSON.parse(rawState);

      // Pure human-readable task.md: no HTML metadata comments and no confirmation/verification/review/self-check sections.
      assert.doesNotMatch(doc, /<!-- tiller-(?:task|confirm|verify):v1/u, id);
      assert.doesNotMatch(doc, /^## (?:确认|验证|评审|关闭|自检|规划)$/mu, id);
      assert.match(doc, /^## 需求$/mu, id);
      const expectsDesign = STAGE_BLUEPRINTS[type][size].some(entry => entry.id === 'design' && entry.required);
      assert.equal(/^## 设计$/mu.test(doc), expectsDesign, `${id}: design section presence`);

      // Formatted human-readable state.json with key order putting summary & stages upfront.
      assert.ok(rawState.includes('\n  "version": 2,\n'), `${id}: 2-space formatted JSON`);
      assert.ok(rawState.indexOf('"stages"') < rawState.indexOf('"verifications"'), `${id}: stages before verifications`);
      assert.equal(state.version, 2);
      assert.equal(state.id, id);
      assert.equal(state.type, type);
      assert.equal(state.size, size);
      assert.equal(state.stage, '已开始');
      assert.deepEqual(
        state.stages.map(entry => ({ id: entry.id, required: entry.required })),
        STAGE_BLUEPRINTS[type][size],
        `${id}: frozen stages blueprint`,
      );
      for (const stage of state.stages) {
        assert.equal(stage.status, stage.required ? 'pending' : 'skipped', `${id}:${stage.id}`);
        assert.equal(stage.attempts, 0, `${id}:${stage.id}`);
      }
      assert.equal(started.statePath, `.tiller/task/${id}/state.json`);
    }
  }
});

test('CASE-377 状态写操作只更新 state.json 且 check/resume 实时校验正文与代码防伪', t => {
  const root = setupRepo(t);
  const id = '20261129-pure-sep';
  success(cli(root, 'start', id, '--title', 'Pure separation', '--requirement', 'Keep task.md pure.',
    '--criterion', 'AC-1=行为稳定', '--type', 'feature', '--size', 'standard', '--target', 'src', '--target', 'test'));
  const wt = taskRecordRoot(root, id);
  const docPath = `.tiller/task/${id}/task.md`;
  const statePath = `.tiller/task/${id}/state.json`;

  const docAfterReqEdit = read(wt, docPath);
  success(cli(wt, 'confirm', id, 'requirements', '--by', 'Tester', '--no-spec-change', '--spec-reason', '状态分离夹具不改全局规格'));
  assert.equal(read(wt, docPath), docAfterReqEdit, 'confirm requirements must not modify task.md');

  fillDesign(root, id);
  const docAfterDesign = read(wt, docPath);
  success(cli(wt, 'confirm', id, 'design', '--by', 'Tester', '--no-design-sync', '--design-reason', '状态分离夹具不改模块设计'));
  assert.equal(read(wt, docPath), docAfterDesign, 'confirm design must not modify task.md');

  put(wt, 'src/app.mjs', 'export const ok = 2;\n');
  git(wt, 'add', 'src/app.mjs');
  git(wt, 'commit', '--quiet', '-m', 'feat(workflow): 更新实现');

  success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--test', 'test/app.test.mjs::CASE-001 app works'));
  assert.equal(read(wt, docPath), docAfterDesign, 'verify must not modify task.md');

  success(cli(wt, 'review', id, '--by', 'Reviewer'));
  assert.equal(read(wt, docPath), docAfterDesign, 'review must not modify task.md');

  success(cli(wt, 'accept', id, '--by', 'Approver'));
  assert.equal(read(wt, docPath), docAfterDesign, 'accept must not modify task.md');

  const acceptedState = JSON.parse(read(wt, statePath));
  assert.equal(acceptedState.stage, '已验收');
  assert.equal(acceptedState.stages.find(item => item.id === 'requirements').attempts, 1);
  assert.equal(acceptedState.stages.find(item => item.id === 'design').attempts, 1);
  assert.equal(acceptedState.stages.find(item => item.id === 'verify').attempts, 1);
  assert.equal(acceptedState.stages.find(item => item.id === 'review').attempts, 1);
  assert.equal(acceptedState.stages.find(item => item.id === 'acceptance').attempts, 1);
  assert.equal(acceptedState.stages.every(item => item.status === 'passed'), true);

  success(cli(wt, 'reopen', id, '--reason', '继续修改'));
  assert.equal(read(wt, docPath), docAfterDesign, 'reopen must not modify task.md');

  // Mutate task.md requirement without running confirm — check & resume must detect invalidated live without trusting static passed.
  const stateBeforeDrift = read(wt, statePath);
  put(wt, docPath, docAfterDesign.replace('Keep task.md pure.', 'Mutated requirement text.'));
  const checked = cli(wt, 'check', id);
  assert.equal(checked.status, 1);
  assert.equal(checked.data.stages.find(item => item.id === 'requirements').status, 'invalidated');
  assert.equal(checked.data.stages.find(item => item.id === 'design').status, 'invalidated');
  // check must remain strictly read-only.
  assert.equal(read(wt, statePath), stateBeforeDrift, 'check must not modify state.json');

  const resumed = success(cli(wt, 'resume', id));
  assert.equal(resumed.stage, '已开始');
  assert.equal(resumed.stages.find(item => item.id === 'requirements').status, 'invalidated');

  // Restore task.md and mutate code — verify stage must report invalidated live.
  put(wt, docPath, docAfterDesign);
  put(wt, 'src/app.mjs', 'export const ok = 3;\n');
  const codeDrift = cli(wt, 'check', id);
  assert.equal(codeDrift.status, 1);
  assert.equal(codeDrift.data.stages.find(item => item.id === 'verify').status, 'invalidated');
});

test('CASE-378 11 种任务类型按各自必需环节执行门禁与验收', t => {
  const root = setupRepo(t);

  // 1. Non-code types (documentation, requirements, analysis, research) do not require unit tests or global CASE.
  for (const type of ['documentation', 'requirements', 'analysis', 'research']) {
    const id = `20261129-noncode-${type}`;
    success(cli(root, 'start', id, '--title', `${type} task`, '--requirement', `Complete ${type} deliverable.`,
      '--criterion', 'AC-1=文档或结论完成', '--type', type, '--size', 'small', '--target', '.tiller/specs'));
    const wt = taskRecordRoot(root, id);
    success(cli(wt, 'confirm', id, 'requirements', '--by', 'Owner'));
    const checked = success(cli(wt, 'check', id));
    assert.equal(checked.ready, true, `${type}: ${checked.issues.join('; ')}`);
    const accepted = success(cli(wt, 'accept', id, '--by', 'Owner'));
    assert.equal(accepted.confirmed, true);
    const state = JSON.parse(read(wt, `.tiller/task/${id}/state.json`));
    assert.equal(state.stage, '已验收');
  }

  // 2. review type requires `review` stage with zero blockers, without requiring unit tests.
  {
    const id = '20261129-type-review';
    success(cli(root, 'start', id, '--title', 'Security review', '--requirement', 'Audit module boundaries.',
      '--criterion', 'AC-1=完成安全评审', '--type', 'review', '--size', 'small', '--target', 'src'));
    const wt = taskRecordRoot(root, id);
    success(cli(wt, 'confirm', id, 'requirements', '--by', 'Owner'));
    const missingReview = failure(cli(wt, 'check', id));
    assert.ok(missingReview.issues.some(item => item.includes('缺少独立评审')), missingReview.issues.join('\n'));
    const blocking = cli(wt, 'review', id, '--by', 'Auditor', '--blocking', '发现边界漏洞');
    assert.equal(blocking.status, 1);
    assert.equal(failure(cli(wt, 'accept', id, '--by', 'Owner')).error.code, 'NOT_READY');
    success(cli(wt, 'review', id, '--by', 'Auditor', '--resolve', 'REV-001'));
    assert.equal(success(cli(wt, 'check', id)).ready, true);
    assert.equal(success(cli(wt, 'accept', id, '--by', 'Owner')).confirmed, true);
  }

  // 3. operations (small) requires verify (--test) but does NOT require global CASE binding.
  {
    const id = '20261129-type-ops';
    success(cli(root, 'start', id, '--title', 'Ops check', '--requirement', 'Run ops script check.',
      '--criterion', 'AC-1=运维校验通过', '--type', 'operations', '--size', 'small', '--target', 'test'));
    const wt = taskRecordRoot(root, id);
    put(wt, 'test/ops-only.test.mjs', "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('ops check without case', () => assert.equal(1, 1));\n");
    git(wt, 'add', 'test/ops-only.test.mjs');
    git(wt, 'commit', '--quiet', '-m', 'test(workflow): 运维脚本校验');
    success(cli(wt, 'confirm', id, 'requirements', '--by', 'Ops'));
    success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--test', 'test/ops-only.test.mjs::ops check without case'));
    assert.equal(success(cli(wt, 'check', id)).ready, true);
    assert.equal(success(cli(wt, 'accept', id, '--by', 'Ops')).confirmed, true);
  }

  // 4. validation (standard) requires cases + verify, does NOT require design.
  {
    const id = '20261129-type-validation';
    success(cli(root, 'start', id, '--title', 'Regression validation', '--requirement', 'Validate regression suite.',
      '--criterion', 'AC-1=行为稳定', '--type', 'validation', '--size', 'standard', '--target', 'test'));
    const wt = taskRecordRoot(root, id);
    assert.doesNotMatch(read(wt, `.tiller/task/${id}/task.md`), /^## 设计$/mu);
    success(cli(wt, 'confirm', id, 'requirements', '--by', 'QA'));
    success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--test', 'test/app.test.mjs::CASE-001 app works'));
    assert.equal(success(cli(wt, 'check', id)).ready, true);
  }

  // 5. migration (standard) requires design + cases + verify + review.
  {
    const id = '20261129-type-migration';
    success(cli(root, 'start', id, '--title', 'Schema migration', '--requirement', 'Migrate storage schema.',
      '--criterion', 'AC-1=行为稳定', '--type', 'migration', '--size', 'standard', '--target', 'src', '--target', 'test'));
    const wt = taskRecordRoot(root, id);
    success(cli(wt, 'confirm', id, 'requirements', '--by', 'Owner', '--no-spec-change', '--spec-reason', '迁移测试夹具不改全局规格'));
    fillDesign(root, id);
    success(cli(wt, 'confirm', id, 'design', '--by', 'Owner', '--no-design-sync', '--design-reason', '迁移测试夹具不改模块设计'));
    success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--test', 'test/app.test.mjs::CASE-001 app works'));
    const beforeReview = failure(cli(wt, 'check', id));
    assert.ok(beforeReview.issues.some(item => item.includes('缺少独立评审')), beforeReview.issues.join('\n'));
    success(cli(wt, 'review', id, '--by', 'Reviewer'));
    assert.equal(success(cli(wt, 'check', id)).ready, true);
    assert.equal(success(cli(wt, 'accept', id, '--by', 'Owner')).confirmed, true);
  }

  // 6. bugfix (small) explicitly tracks baseline-fail stage.
  {
    const id = '20261129-type-bugfix';
    success(cli(root, 'start', id, '--title', 'Fix bug', '--requirement', 'Fix broken check.',
      '--criterion', 'AC-1=行为稳定', '--type', 'bugfix', '--size', 'small', '--target', 'src', '--target', 'test'));
    const wt = taskRecordRoot(root, id);
    success(cli(wt, 'confirm', id, 'requirements', '--by', 'Owner', '--no-spec-change', '--spec-reason', '缺陷测试夹具不改全局规格'));
    put(wt, 'test/bug.test.mjs', [
      "import assert from 'node:assert/strict';",
      "import test from 'node:test';",
      "import { ok } from '../src/app.mjs';",
      "test('CASE-001 bug reproduces on baseline', () => assert.equal(ok, 'fixed'));",
      '',
    ].join('\n'));
    const baselineRun = success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--expect-fail', '--test', 'test/bug.test.mjs::CASE-001 bug reproduces on baseline'));
    assert.equal(baselineRun.evidence, 'verified');
    const stateAfterBaseline = JSON.parse(read(wt, `.tiller/task/${id}/state.json`));
    const baselineStage = stateAfterBaseline.stages.find(item => item.id === 'baseline-fail');
    assert.equal(baselineStage.status, 'passed');
    assert.equal(baselineStage.attempts, 1);

    put(wt, 'src/app.mjs', "export const ok = 'fixed';\n");
    git(wt, 'add', 'src/app.mjs', 'test/bug.test.mjs');
    git(wt, 'commit', '--quiet', '-m', 'fix(workflow): 修复缺陷并补充基线回归');
    success(cli(wt, 'verify', id, '--criterion', 'AC-1', '--test', 'test/bug.test.mjs::CASE-001 bug reproduces on baseline'));
    assert.equal(success(cli(wt, 'check', id)).ready, true);
  }
});

test('CASE-380 resume 与 stats 消费 state.json、跳过旧目录并支持多维筛选与报错', t => {
  const root = setupRepo(t);

  // Plant two legacy comment-only tasks on primary without state.json.
  for (const legacyId of ['20261022-legacy-one', '20261022-legacy-two']) {
    put(root, `.tiller/task/${legacyId}/task.md`, [
      `# Legacy ${legacyId}`,
      `<!-- tiller-task:v1 {"version":1,"id":"${legacyId}","type":"feature","size":"small","created":"2026-10-22T00:00:00.000Z","base":"no-git","scope":["src"]} -->`,
      '',
      '## 需求',
      '',
      'Legacy content.',
      '',
    ].join('\n'));
  }

  // Explicit access to legacy task ID must fail with LEGACY_TASK_UNSUPPORTED.
  assert.equal(failure(cli(root, 'resume', '20261022-legacy-one')).error.code, 'LEGACY_TASK_UNSUPPORTED');
  assert.equal(failure(cli(root, 'check', '20261022-legacy-one')).error.code, 'LEGACY_TASK_UNSUPPORTED');

  // Create two current-format tasks: one accepted documentation task, one in-progress feature task with rework.
  const docId = '20261129-stats-doc';
  success(cli(root, 'start', docId, '--title', 'Stats doc', '--requirement', 'Update user guide.',
    '--criterion', 'AC-1=文档更新', '--type', 'documentation', '--size', 'small', '--target', '.tiller/specs'));
  const docWt = taskRecordRoot(root, docId);
  success(cli(docWt, 'confirm', docId, 'requirements', '--by', 'DocOwner'));
  success(cli(docWt, 'accept', docId, '--by', 'DocOwner'));

  const featId = '20261129-stats-feat';
  success(cli(root, 'start', featId, '--title', 'Stats feature', '--requirement', 'Add feature.',
    '--criterion', 'AC-1=行为稳定', '--type', 'feature', '--size', 'standard', '--target', 'src', '--target', 'test'));
  const featWt = taskRecordRoot(root, featId);
  success(cli(featWt, 'confirm', featId, 'requirements', '--by', 'Owner', '--no-spec-change', '--spec-reason', '统计测试夹具不改全局规格'));
  // Trigger rework on requirements to verify firstPassRate & avgAttempts.
  put(featWt, `.tiller/task/${featId}/task.md`, read(featWt, `.tiller/task/${featId}/task.md`).replace('Add feature.', 'Add refined feature.'));
  success(cli(featWt, 'confirm', featId, 'requirements', '--by', 'Owner', '--no-spec-change', '--spec-reason', '统计测试夹具不改全局规格'));

  // Adjust doc task createdAt to test --since / --until date range filtering.
  const docStatePath = `.tiller/task/${docId}/state.json`;
  const docState = JSON.parse(read(docWt, docStatePath));
  docState.createdAt = '2026-11-01T08:00:00.000Z';
  put(docWt, docStatePath, `${JSON.stringify(docState, null, 2)}\n`);

  const resumedList = success(cli(root, 'resume'));
  assert.deepEqual(resumedList.tasks.map(item => item.id).sort(), [docId, featId]);
  assert.ok(resumedList.tasks.every(item => Array.isArray(item.stages) && item.stages.length > 0));

  const allStats = success(cli(root, 'stats'));
  assert.equal(allStats.total, 2);
  assert.equal(allStats.matched, 2);
  assert.equal(allStats.skippedLegacy, 2);
  assert.deepEqual(allStats.byType, { documentation: 1, feature: 1 });
  assert.deepEqual(allStats.bySize, { small: 1, standard: 1 });
  assert.equal(allStats.byStage['已验收'], 1);
  assert.equal(allStats.byStage['需求已确认'], 1);

  const reqHealth = allStats.stageHealth.find(entry => entry.id === 'requirements');
  assert.equal(reqHealth.passed, 2);
  assert.equal(reqHealth.totalAttempts, 3);
  assert.equal(reqHealth.avgAttempts, 1.5);
  assert.equal(reqHealth.firstPassRate, 0.5);

  // Filter by --type, --size, --stage (both Chinese FlowStage and StageId), --since, --until.
  assert.deepEqual(success(cli(root, 'stats', '--type', 'documentation')).tasks.map(t => t.id), [docId]);
  assert.deepEqual(success(cli(root, 'stats', '--size', 'standard')).tasks.map(t => t.id), [featId]);
  assert.deepEqual(success(cli(root, 'stats', '--stage', '已验收')).tasks.map(t => t.id), [docId]);
  assert.deepEqual(success(cli(root, 'stats', '--stage', 'design')).tasks.map(t => t.id), [featId]);
  assert.deepEqual(success(cli(root, 'stats', '--since', '2026-11-15')).tasks.map(t => t.id), [featId]);
  assert.deepEqual(success(cli(root, 'stats', '--until', '2026-11-15')).tasks.map(t => t.id), [docId]);

  // Invalid filter arguments return INVALID_ARGUMENT with exit code 2.
  for (const badArgs of [
    ['stats', '--type', 'unknown-type'],
    ['stats', '--size', 'huge'],
    ['stats', '--stage', 'nonexistent'],
    ['stats', '--since', '2026-02-30'],
    ['stats', '--since', '2026-11-20', '--until', '2026-11-10'],
  ]) {
    const res = cli(root, ...badArgs);
    assert.equal(res.status, 2, badArgs.join(' '));
    assert.equal(res.data.error.code, 'INVALID_ARGUMENT');
  }
});

test('CASE-379 文档、受管资源与全量测试契约保持一致且版本维持 0.5.0', () => {
  const pkg = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));
  const projectMeta = JSON.parse(readFileSync(join(repository, '.tiller/project.json'), 'utf8'));
  assert.equal(pkg.version, '0.5.0');
  assert.equal(projectMeta.resourceVersion, '0.5.0');

  const suites = JSON.parse(readFileSync(join(repository, 'test/suites.json'), 'utf8'));
  assert.ok(suites.e2e.includes('task-state-stats.test.mjs'));

  assert.ok(existsSync(join(repository, '.tiller/specs/modules/workflow/task-state-stats.md')));
  assert.ok(existsSync(join(repository, '.tiller/specs/modules/workflow/task-state-stats-design.md')));
  const decisions = readFileSync(join(repository, '.tiller/specs/decisions.md'), 'utf8');
  assert.match(decisions, /state\.json/u);
  assert.match(decisions, /11 种/u);

  for (const relative of ['resources/entry.md', 'resources/usage.md', 'resources/rules/core.md', 'AGENTS.md', '.tiller/usage.md', '.tiller/rules/core.md']) {
    const content = readFileSync(join(repository, relative), 'utf8');
    assert.match(content, /state\.json/u, relative);
  }
  const usage = readFileSync(join(repository, 'resources/usage.md'), 'utf8');
  assert.match(usage, /tiller stats/u);
});
