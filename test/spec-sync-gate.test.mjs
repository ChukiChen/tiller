import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { inspectFlow } from '../dist/flow.js';
import {
  cli, commitFixtures, completeDesign, completeRequirement, failure, fixture, initializeSettled,
  put, read, success, taskRecordRoot,
} from './helpers.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));
const taskPath = id => `.tiller/task/${id}/task.md`;
const taskStatePath = id => `.tiller/task/${id}/state.json`;

function git(root, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid', ...args], {
    cwd: root, encoding: 'utf8', timeout: 20_000,
  });
  assert.ifError(result.error && result.error.code !== 'EPERM' ? result.error : null);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function baseline(root) {
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'baseline');
}

function topicSpec(acLine = '- AC-1: 模块专题需求可确认') {
  return [
    '# 专题规格',
    '',
    '## 使用场景',
    '',
    '开发者按专题规格推进模块变更。',
    '',
    '## 目标',
    '',
    '让任务挂载稳定专题规格。',
    '',
    '## 业务范围',
    '',
    '- 做：落实专题规格行为。',
    '- 不做：脱离全局规格私增验收点。',
    '- 假设与待确认：无。',
    '',
    '## 关键行为',
    '',
    '专题规格需挂链到模块主需求。',
    '',
    '## 异常与边界',
    '',
    '未挂链时阻断确认。',
    '',
    '## 验收条件',
    '',
    acLine,
    '',
  ].join('\n');
}

async function setupProject(t) {
  const root = fixture(t);
  await initializeSettled({ root });
  put(root, 'src/value.mjs', 'export const value = 1;\n');
  baseline(root);
  return root;
}

test('CASE-390 代码任务需求规格同步强门禁与显式豁免', async t => {
  const root = await setupProject(t);

  // start on code task without specs or exemption succeeds (never blocks new module creation) and emits a reminder warning
  const id = '20261129-code-spec-required';
  const started = success(cli(root, 'start', id, '--title', '新增模块代码任务', '--requirement', '新增模块并实现核心能力',
    '--criterion', 'AC-1=核心能力可运行', '--type', 'feature', '--size', 'small', '--target', 'src'));
  assert.ok(started.warnings.some(item => item.includes('尚未关联全局 specs') && item.includes('--no-spec-change')),
    started.warnings.join('\n'));

  completeRequirement(root, id);
  const blockedConfirm = failure(cli(root, 'confirm', id, 'requirements', '--by', 'Tiller Test'));
  assert.equal(blockedConfirm.error.code, 'SPEC_SYNC_REQUIRED');
  assert.match(blockedConfirm.error.message, /--no-spec-change --spec-reason/u);

  const blockedCheck = cli(root, 'check', id);
  assert.notEqual(blockedCheck.status, 0);
  assert.ok(blockedCheck.data.issues.some(item => item.includes('缺少全局需求规格关联或豁免声明')),
    blockedCheck.data.issues.join('\n'));

  const blockedAccept = failure(cli(root, 'accept', id, '--by', 'Tiller Test'));
  assert.equal(blockedAccept.error.code, 'SPEC_SYNC_REQUIRED');

  // Invalid paired flags
  assert.equal(failure(cli(root, 'confirm', id, 'requirements', '--no-spec-change')).error.code, 'INVALID_FLOW_INPUT');
  assert.equal(failure(cli(root, 'confirm', id, 'requirements', '--spec-reason', '缺开关')).error.code, 'INVALID_FLOW_INPUT');

  // Explicit exemption unblocks confirm requirements
  const confirmed = success(cli(root, 'confirm', id, 'requirements', '--by', 'Tiller Test',
    '--no-spec-change', '--spec-reason', '纯内部实现收敛，现行规格已完整覆盖'));
  assert.equal(confirmed.confirmed, true);
  assert.deepEqual(confirmed.specSync?.requirements, { exempt: true, reason: '纯内部实现收敛，现行规格已完整覆盖' });

  // Non-code and validation tasks are not blocked by SPEC_SYNC_REQUIRED
  for (const [taskId, type] of [['20261129-doc-exempt', 'documentation'], ['20261129-val-exempt', 'validation']]) {
    const res = success(cli(root, 'start', taskId, '--title', `${type} 任务`, '--requirement', '非代码或验证任务无需强挂 specs',
      '--criterion', 'AC-1=可确认', '--type', type, '--size', 'small', '--target', 'src'));
    assert.ok(!res.warnings.some(item => item.includes('尚未关联全局 specs')), res.warnings.join('\n'));
    completeRequirement(root, taskId);
    success(cli(root, 'confirm', taskId, 'requirements', '--by', 'Tiller Test'));
  }

  // Conflicting --requirement-file + --no-spec-change rejected on start
  put(root, '.tiller/specs/modules/workflow/requirements.md', '# 工作流需求\n\n- [direct-topic.md](direct-topic.md)\n');
  put(root, '.tiller/specs/modules/workflow/direct-topic.md', topicSpec());
  baseline(root);
  const conflict = failure(cli(root, 'start', '20261129-conflict', '--title', '冲突参数',
    '--requirement-file', '.tiller/specs/modules/workflow/direct-topic.md',
    '--no-spec-change', '--spec-reason', '冲突理由', '--size', 'small', '--target', 'src'));
  assert.equal(conflict.error.code, 'INVALID_FLOW_INPUT');

  // Upgrading from start exemption to mounted spec clears stale exemption on confirm
  const upgradeId = '20261129-upgrade-to-spec';
  success(cli(root, 'start', upgradeId, '--title', '豁免转规格', '--requirement', '初始豁免后补挂规格',
    '--criterion', 'AC-1=模块专题需求可确认', '--type', 'bugfix', '--size', 'small',
    '--no-spec-change', '--spec-reason', '暂定内部修复', '--target', 'src', '--target', '.tiller/specs'));
  const checkout = taskRecordRoot(root, upgradeId);
  const content = read(checkout, taskPath(upgradeId));
  put(checkout, taskPath(upgradeId), content.replace('## 需求\n', '## 需求\n\n需求来源：`.tiller/specs/modules/workflow/direct-topic.md`\n'));
  completeRequirement(root, upgradeId);
  const upgraded = success(cli(root, 'confirm', upgradeId, 'requirements', '--by', 'Tiller Test'));
  assert.equal(upgraded.specSync, undefined);
});

test('CASE-391 模块专题规格须在模块主 requirements.md 挂链', async t => {
  const root = await setupProject(t);
  const topicPath = '.tiller/specs/modules/billing/invoice-flow.md';
  const mainReqPath = '.tiller/specs/modules/billing/requirements.md';
  put(root, topicPath, topicSpec('- AC-1: 发票流程专题规格生效'));
  baseline(root);

  const id = '20261129-topic-link-gate';
  success(cli(root, 'start', id, '--title', '专题挂链门禁', '--requirement-file', topicPath,
    '--size', 'small', '--target', 'src', '--target', '.tiller/specs'));

  // Missing main requirements.md -> SPEC_TOPIC_UNLINKED on confirm/check/accept
  const missingMain = failure(cli(root, 'confirm', id, 'requirements', '--by', 'Tiller Test'));
  assert.equal(missingMain.error.code, 'SPEC_TOPIC_UNLINKED');
  assert.match(missingMain.error.message, /\.tiller\/specs\/modules\/billing\/requirements\.md/u);

  const checkedMissing = cli(root, 'check', id);
  assert.notEqual(checkedMissing.status, 0);
  assert.ok(checkedMissing.data.issues.some(item => item.includes('专题规格未挂链') && item.includes('requirements.md')),
    checkedMissing.data.issues.join('\n'));

  const acceptedMissing = failure(cli(root, 'accept', id, '--by', 'Tiller Test'));
  assert.equal(acceptedMissing.error.code, 'SPEC_TOPIC_UNLINKED');

  // Main requirements.md exists but does not reference invoice-flow.md -> still blocked
  const checkout = taskRecordRoot(root, id);
  put(checkout, mainReqPath, '# 计费模块需求\n\n## 总览\n\n计费能力总览，但尚未链接专题。\n');
  const unlinked = failure(cli(checkout, 'confirm', id, 'requirements', '--by', 'Tiller Test'));
  assert.equal(unlinked.error.code, 'SPEC_TOPIC_UNLINKED');
  assert.match(unlinked.error.message, /invoice-flow\.md/u);

  // Add link in module main requirements.md -> confirm passes
  put(checkout, mainReqPath, '# 计费模块需求\n\n## 专题索引\n\n- [发票流程](invoice-flow.md)\n');
  const ok = success(cli(checkout, 'confirm', id, 'requirements', '--by', 'Tiller Test'));
  assert.equal(ok.confirmed, true);
});

test('CASE-392 standard 代码任务模块主 design.md 同步强门禁与豁免失效', async t => {
  const root = await setupProject(t);
  const topicPath = '.tiller/specs/modules/workflow/design-gate-topic.md';
  const mainReqPath = '.tiller/specs/modules/workflow/requirements.md';
  const mainDesignPath = '.tiller/specs/modules/workflow/design.md';
  put(root, topicPath, topicSpec('- AC-1: standard 模块主设计同步校验'));
  put(root, mainReqPath, '# 工作流需求\n\n- [设计门禁专题](design-gate-topic.md)\n');
  put(root, mainDesignPath, '# 工作流设计\n\n## 现有方案\n\n已存在的模块主设计。\n');
  baseline(root);

  const id = '20261129-design-sync-gate';
  success(cli(root, 'start', id, '--title', '模块主设计同步门禁', '--requirement-file', topicPath,
    '--type', 'feature', '--size', 'standard', '--target', 'src', '--target', '.tiller/specs'));
  success(cli(root, 'confirm', id, 'requirements', '--by', 'Tiller Test'));
  completeDesign(root, id);

  // Unmodified baseline design.md -> DESIGN_SYNC_REQUIRED on confirm design, check and accept
  const checkout = taskRecordRoot(root, id);
  const unmodified = failure(cli(checkout, 'confirm', id, 'design', '--by', 'Tiller Test'));
  assert.equal(unmodified.error.code, 'DESIGN_SYNC_REQUIRED');
  assert.match(unmodified.error.message, /\.tiller\/specs\/modules\/workflow\/design\.md/u);
  assert.match(unmodified.error.message, /--no-design-sync --design-reason/u);

  const checkedUnmodified = cli(checkout, 'check', id);
  assert.notEqual(checkedUnmodified.status, 0);
  assert.ok(checkedUnmodified.data.issues.some(item => item.includes('模块设计未同步') && item.includes('design.md')),
    checkedUnmodified.data.issues.join('\n'));

  const acceptedUnmodified = failure(cli(checkout, 'accept', id, '--by', 'Tiller Test'));
  assert.equal(acceptedUnmodified.error.code, 'DESIGN_SYNC_REQUIRED');

  // Thin/placeholder-only design.md -> still blocked
  put(checkout, mainDesignPath, '# 工作流设计\n\n## 方案\n\nTODO\n');
  const thin = failure(cli(checkout, 'confirm', id, 'design', '--by', 'Tiller Test'));
  assert.equal(thin.error.code, 'DESIGN_SYNC_REQUIRED');
  assert.match(thin.error.message, /仅有标题或占位/u);

  // Updating module main design.md with substantive content -> confirm design succeeds
  put(checkout, mainDesignPath, '# 工作流设计\n\n## 现有方案\n\n已存在的模块主设计。\n\n## 新增同步门禁\n\n补充模块主设计校验与豁免机制。\n');
  const synced = success(cli(checkout, 'confirm', id, 'design', '--by', 'Tiller Test'));
  assert.equal(synced.confirmed, true);
  assert.equal(synced.specSync, undefined);

  // Explicit design exemption flow + invalidation when reason changes
  const exemptId = '20261129-design-exempt-invalidation';
  success(cli(root, 'start', exemptId, '--title', '设计豁免与失效', '--requirement-file', topicPath,
    '--type', 'improvement', '--size', 'standard', '--target', 'src', '--target', '.tiller/specs'));
  success(cli(root, 'confirm', exemptId, 'requirements', '--by', 'Tiller Test'));
  completeDesign(root, exemptId);
  const exempted = success(cli(root, 'confirm', exemptId, 'design', '--by', 'Tiller Test',
    '--no-design-sync', '--design-reason', '仅调整内部辅助函数，不改变模块级设计'));
  assert.deepEqual(exempted.specSync?.design, { exempt: true, reason: '仅调整内部辅助函数，不改变模块级设计' });

  const exemptCheckout = taskRecordRoot(root, exemptId);
  const state = JSON.parse(read(exemptCheckout, taskStatePath(exemptId)));
  state.specSync.design.reason = '修改后的豁免理由';
  writeFileSync(join(exemptCheckout, taskStatePath(exemptId)), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  const invalidated = cli(root, 'check', exemptId);
  assert.notEqual(invalidated.status, 0);
  assert.ok(invalidated.data.issues.some(item => item.includes('设计确认后需求或设计已变化')),
    invalidated.data.issues.join('\n'));
});

test('CASE-393 规格同步豁免状态持久化、check 只读、安全校验与历史兼容', async t => {
  const root = await setupProject(t);
  const topicPath = '.tiller/specs/modules/workflow/compat-topic.md';
  const mainReqPath = '.tiller/specs/modules/workflow/requirements.md';
  const mainDesignPath = '.tiller/specs/modules/workflow/design.md';
  put(root, topicPath, topicSpec('- AC-1: 历史兼容与只读检查'));
  put(root, mainReqPath, '# 工作流需求\n\n- [兼容专题](compat-topic.md)\n');
  put(root, mainDesignPath, '# 工作流设计\n\n## 现有方案\n\n已有工作流主设计。\n');
  put(root, 'test/compat.test.mjs', [
    "import assert from 'node:assert/strict';",
    "import test from 'node:test';",
    "test('CASE-001 历史已验收兼容测试', () => assert.equal(1, 1));",
    '',
  ].join('\n'));
  baseline(root);

  // Unsafe exemption reasons (secret token / local absolute path) rejected
  const unsafeId = '20261129-unsafe-exempt';
  success(cli(root, 'start', unsafeId, '--title', '安全豁免校验', '--requirement', '拒绝敏感豁免理由',
    '--criterion', 'AC-1=拦截不安全理由', '--size', 'small', '--target', 'src'));
  completeRequirement(root, unsafeId);
  const secretReject = failure(cli(root, 'confirm', unsafeId, 'requirements', '--by', 'Tiller Test',
    '--no-spec-change', '--spec-reason', '使用 ghp_1234567890abcdefghijklmnopqrstuv 调试'));
  assert.equal(secretReject.error.code, 'UNSAFE_RECORD');
  const pathReject = failure(cli(root, 'confirm', unsafeId, 'requirements', '--by', 'Tiller Test',
    '--no-spec-change', '--spec-reason', '参考 C:\\Users\\secret\\notes.md'));
  assert.equal(pathReject.error.code, 'UNSAFE_RECORD');

  // Standard task with --requirement-file + --no-design-sync still gets precise writeback warning when no specs/context changed, and check stays strictly read-only
  const roId = '20261129-readonly-writeback';
  success(cli(root, 'start', roId, '--title', '只读与精准回写提示', '--requirement-file', topicPath,
    '--type', 'feature', '--size', 'standard', '--target', 'src'));
  success(cli(root, 'confirm', roId, 'requirements', '--by', 'Tiller Test'));
  completeDesign(root, roId);
  success(cli(root, 'confirm', roId, 'design', '--by', 'Tiller Test',
    '--no-design-sync', '--design-reason', '本次未调整模块架构设计'));
  const roCheckout = taskRecordRoot(root, roId);
  const beforeDoc = read(roCheckout, taskPath(roId));
  const beforeState = read(roCheckout, taskStatePath(roId));
  const checkedRo = cli(root, 'check', roId);
  assert.equal(read(roCheckout, taskPath(roId)), beforeDoc);
  assert.equal(read(roCheckout, taskStatePath(roId)), beforeState);
  assert.ok(checkedRo.data.warnings.some(item => item.includes('未检测到任务基线后') && item.includes('回写')),
    checkedRo.data.warnings.join('\n'));
  const parsedRoState = JSON.parse(beforeState);
  assert.deepEqual(parsedRoState.specSync, { design: { exempt: true, reason: '本次未调整模块架构设计' } });

  // Historical accepted task without specSync field stays green without retroactive SPEC_SYNC_REQUIRED
  const histId = '20261129-historical-accepted';
  success(cli(root, 'start', histId, '--title', '历史已验收任务', '--requirement', '历史已验收无需追溯新门禁',
    '--criterion', 'AC-1=历史已验收保持可读', '--size', 'small', '--target', 'src', '--target', 'test', '--target', '.tiller/cases',
    '--no-spec-change', '--spec-reason', '临时夹具准备'));
  completeRequirement(root, histId);
  success(cli(root, 'confirm', histId, 'requirements', '--by', 'Tiller Test'));
  success(cli(root, 'case', 'add', histId, '--module', 'workflow', '--kind', 'behavior', '--title', '历史兼容行为',
    '--expected', '通过', '--criterion', 'AC-1', '--spec', topicPath));
  const histCheckout = taskRecordRoot(root, histId);
  put(histCheckout, 'test/compat.test.mjs', [
    "import assert from 'node:assert/strict';",
    "import test from 'node:test';",
    "test('CASE-001 历史已验收兼容测试', () => assert.equal(1, 1));",
    '',
  ].join('\n'));
  commitFixtures(root, 'test(workflow): 历史夹具用例提交');
  success(cli(root, 'verify', histId, '--criterion', 'AC-1', '--case', 'CASE-001'));
  commitFixtures(root, 'chore(workflow): 提交验证记录');
  success(cli(root, 'accept', histId, '--by', 'Tiller Test'));

  // Real historical accepted version 2 task in repository (without specSync) remains valid and is not retroactively blocked
  const repoHistoricalCheck = await inspectFlow(repository, '20261129-acceptance-effort-prompt');
  assert.equal(repoHistoricalCheck.ready, true, repoHistoricalCheck.issues.join('\n'));
  assert.ok(!repoHistoricalCheck.issues.some(item => item.includes('SPEC_SYNC_REQUIRED') || item.includes('缺少全局需求规格')));

  // Newly accepted task with specSync also passes check cleanly
  const acceptedCheck = success(cli(root, 'check', histId));
  assert.equal(acceptedCheck.ready, true);
  const histState = JSON.parse(read(histCheckout, taskStatePath(histId)));
  assert.equal(histState.version, 2);
  assert.deepEqual(histState.specSync, { requirements: { exempt: true, reason: '临时夹具准备' } });
});

test('CASE-394 受管规则前置告知、专题挂链约定、必读预算与 0.5.0 契约', () => {
  const readRepo = relative => readFileSync(join(repository, relative), 'utf8');
  const entry = readRepo('resources/entry.md');
  const usage = readRepo('resources/usage.md');
  const index = readRepo('resources/rules/index.md');
  const core = readRepo('resources/rules/core.md');
  const reqRule = readRepo('resources/rules/activities/requirements.md');
  const designRule = readRepo('resources/rules/activities/design.md');

  assert.match(entry, /确认前先核对全局 specs\/cases 并主动提示拟更新清单/u);
  assert.match(entry, /专题回链模块主需求/u);
  assert.match(usage, /--no-spec-change --spec-reason/u);
  assert.match(usage, /--no-design-sync --design-reason/u);
  assert.match(usage, /专题回链主 `requirements\.md`/u);
  assert.match(core, /主动提示拟新建或更新的 specs\/design\/cases 清单/u);
  assert.match(core, /--no-spec-change --spec-reason/u);
  assert.match(core, /--no-design-sync --design-reason/u);
  assert.match(reqRule, /全局事实核对与前置告知/u);
  assert.match(reqRule, /模块主 `requirements\.md`/u);
  assert.match(designRule, /模块主设计同步与前置告知/u);
  assert.match(designRule, /--no-design-sync --design-reason/u);

  const total = entry.length + usage.length + index.length + core.length;
  assert.ok(total <= 8000, `required reading budget exceeded: ${total}`);
  assert.ok(core.length < 4000, `core rules too long: ${core.length}`);

  const help = success(cli(repository, '--help')).help;
  assert.match(help, /--no-spec-change --spec-reason/u);
  assert.match(help, /--no-design-sync --design-reason/u);
  assert.match(help, /专题 specs 须在同模块主 requirements\.md 挂链/u);

  for (const [src, dst] of [
    ['resources/usage.md', '.tiller/usage.md'],
    ['resources/rules/core.md', '.tiller/rules/core.md'],
    ['resources/rules/activities/requirements.md', '.tiller/rules/activities/requirements.md'],
    ['resources/rules/activities/design.md', '.tiller/rules/activities/design.md'],
  ]) {
    assert.equal(readRepo(src).replace(/\r\n/gu, '\n'), readRepo(dst).replace(/\r\n/gu, '\n'), `${src} == ${dst}`);
  }
  assert.equal(JSON.parse(readRepo('package.json')).version, '0.5.0');
  assert.equal(JSON.parse(readRepo('.tiller/project.json')).resourceVersion, '0.5.0');
});
