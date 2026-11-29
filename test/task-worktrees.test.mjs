import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import test from 'node:test';
import { resolveTaskCheckout } from '../dist/project-root.js';
import { cli, cliPath, confirmTask, failure, fixture, initializedFixture, put, spawnCaptured, success, taskRecordRoot} from './helpers.mjs';
import { startPlatformMock } from './platform-api-mock.mjs';

function git(root, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid', ...args], {
    cwd: root, encoding: 'utf8', timeout: 30_000,
  });
  assert.ifError(result.error && result.error.code !== 'EPERM' ? result.error : null);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function commit(root, message) {
  git(root, 'add', '-A');
  git(root, 'commit', '--quiet', '--allow-empty', '-m', message);
}

function branchExists(root, branch) {
  return spawnSync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], {
    cwd: root, encoding: 'utf8', timeout: 20_000,
  }).status === 0;
}

function initializeGit(root) {
  git(root, 'init', '--quiet');
  commit(root, 'baseline');
}

function project(t) {
  const root = initializedFixture(t);
  commit(root, 'baseline');
  return root;
}

function workspace(t) {
  const root = fixture(t);
  initializeGit(root);
  for (const name of ['service-a', 'service-b']) {
    const repository = join(root, 'repositories', name);
    mkdirSync(repository, { recursive: true });
    initializeGit(repository);
  }
  success(cli(root, 'init', '--mode', 'workspace', '--repo', 'repositories/service-a', '--repo', 'repositories/service-b'));
  commit(root, 'workspace metadata');
  return root;
}

function startTask(root, id, extra = []) {
  return success(cli(root, 'start', id, '--title', `Task ${id}`, '--requirement', 'Create and clean task worktrees.',
    '--criterion', 'AC-1=Task worktree behavior is observable', '--size', 'small', '--target', '.', ...extra));
}

function acceptTask(primaryOrWorktree, id) {
  const primary = primaryOrWorktree.includes(`${sep}.tiller${sep}local${sep}`)
    ? primaryOrWorktree.slice(0, primaryOrWorktree.indexOf(`${sep}.tiller${sep}local${sep}`))
    : primaryOrWorktree;
  const worktree = join(primary, worktreePath(id));
  put(worktree, '.tiller/specs/modules/workflow/requirements.md', '# Workflow\n\n## Worktrees\n\nTask worktrees follow the lifecycle.\n\n## 验收条件\n\n- AC-1: Task worktrees follow the lifecycle.\n');
  put(worktree, '.tiller/specs/modules/workflow/design.md', '# Workflow design\n\nUse task-scoped worktrees and logs.\n');
  put(worktree, 'src/worktree-fixture.ts', 'export const worktreeFixture = true;\n');
  const added = success(cli(worktree, 'case', 'add', id, '--module', 'workflow', '--kind', 'behavior',
    '--title', `${id} worktree cleanup`, '--expected', 'The task can be accepted and closed.', '--criterion', 'AC-1'));
  const testFile = `test/${id}.test.mjs`;
  put(worktree, testFile, [
    "import test from 'node:test';",
    '',
    `test('${added.id} accepted task fixture', () => {});`,
    '',
  ].join('\n'));
  commit(worktree, `test: accept ${id}`);
  success(confirmTask(worktree, id, 'requirements'));
  success(cli(worktree, 'verify', id, '--criterion', 'AC-1', '--test', `${testFile}::${added.id} accepted task fixture`));
  success(cli(worktree, 'accept', id, '--by', 'Tiller Test'));
}

async function cliWithEnv(root, environment, ...args) {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args, '--json'], {
      cwd: root, env: { ...process.env, ...environment }, windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timeout = setTimeout(() => child.kill('SIGTERM'), 60_000);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('close', (status, signal) => {
      clearTimeout(timeout);
      assert.equal(signal, null, stderr || stdout);
      let data;
      try { data = JSON.parse(stdout); }
      catch { assert.fail(`Expected JSON output: ${stdout}\n${stderr}`); }
      resolve({ status, signal, stdout, stderr, data });
    });
  });
}

function worktreePath(id, relative = '') {
  return taskLocalPath(id, ['worktrees', relative].filter(Boolean).join('/'));
}

function taskLocalPath(id, relative = '') {
  return ['.tiller/local', id, relative].filter(Boolean).join('/');
}

test('CASE-196 CASE-209 CASE-287 project start creates a task-local worktree, sidecars and logs in one directory', async t => {
  const root = project(t);
  const id = '20261024-project-worktree';
  put(root, 'docs/pre-start.md', 'before the task\n');
  const started = startTask(root, id, ['--type', 'bugfix', '--slug', 'Fix Exit']);
  const relative = worktreePath(id);
  assert.equal(started.worktreeRoot, relative);
  assert.deepEqual(started.worktrees, [{ repository: 'management', path: relative, branch: `fix/${id}-fix-exit` }]);
  assert.ok(existsSync(join(root, relative)));
  assert.equal(git(join(root, relative), 'branch', '--show-current'), `fix/${id}-fix-exit`);
  assert.match(git(root, 'worktree', 'list', '--porcelain'), new RegExp(relative.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
  assert.equal(existsSync(join(root, `.tiller/task/${id}/task.md`)), false);
  assert.match(readFileSync(join(root, relative, `.tiller/task/${id}/task.md`), 'utf8'), new RegExp(id, 'u'));
  const state = JSON.parse(readFileSync(join(root, taskLocalPath(id, 'worktrees.json')), 'utf8'));
  assert.equal(state.root, relative);
  assert.deepEqual(state.worktrees.map(item => item.path), [relative]);
  assert.ok(existsSync(join(root, taskLocalPath(id, 'pre-existing.json'))));
  put(root, taskLocalPath(id, 'logs/run-1.log'), 'task log\n');
  assert.ok(existsSync(join(root, taskLocalPath(id, 'logs/run-1.log'))));
  assert.equal(state.id, id);
  assert.equal(state.branch, started.worktrees[0].branch);
  assert.equal(state.worktrees[0].repository, 'management');
});

test('CASE-197 CASE-210 CASE-287 workspace start keeps management and registered repositories under the task worktree root', async t => {
  const root = workspace(t);
  const id = '20261024-workspace-worktree';
  const started = startTask(root, id, ['--type', 'feature', '--slug', 'workspace-layout']);
  const branch = `feat/${id}-workspace-layout`;
  assert.equal(started.worktreeRoot, worktreePath(id));
  assert.deepEqual(started.worktrees.map(item => item.path).sort(), [
    worktreePath(id, 'management'),
    worktreePath(id, 'repositories/service-a'),
    worktreePath(id, 'repositories/service-b'),
  ].sort());
  for (const relative of ['', 'repositories/service-a', 'repositories/service-b']) {
    const repository = relative || 'management';
    const target = join(root, started.worktrees.find(item => item.repository === repository).path);
    assert.equal(git(target, 'branch', '--show-current'), branch);
  }
  assert.equal(existsSync(join(root, `.tiller/task/${id}/task.md`)), false);
  assert.ok(existsSync(join(root, worktreePath(id, 'management'), `.tiller/task/${id}/task.md`)));
  assert.ok(existsSync(join(root, worktreePath(id, 'management'), '.tiller/project.json')));
  const state = JSON.parse(readFileSync(join(root, taskLocalPath(id, 'worktrees.json')), 'utf8'));
  assert.equal(state.root, worktreePath(id));
  assert.deepEqual(state.worktrees.map(item => item.path).sort(), started.worktrees.map(item => item.path).sort());
  assert.equal(state.id, id);
  assert.equal(state.branch, branch);
  assert.ok(state.worktrees.some(item => item.repository === 'management'));
});

test('CASE-208 worktree branch and path use the task id once when slug is already its suffix', async t => {
  const root = project(t);
  const id = '20261024-slim-verify-render';
  const started = startTask(root, id, ['--type', 'feature', '--slug', 'slim-verify-render']);
  assert.equal(started.worktreeRoot, worktreePath(id));
  assert.deepEqual(started.worktrees.map(item => item.path), [worktreePath(id)]);
  assert.deepEqual(started.worktrees.map(item => item.branch), [`feat/${id}`]);
  assert.equal(git(join(root, worktreePath(id)), 'branch', '--show-current'), `feat/${id}`);
});

test('CASE-198 CASE-211 close and abandon remove the whole task-local directory and preserve other tasks', async t => {
  const root = project(t);
  const acceptedId = '20261024-close-worktree';
  const abandonedId = '20261024-abandon-worktree';
  const bystanderId = '20261024-open-worktree';
  startTask(root, acceptedId);
  startTask(root, abandonedId);
  put(root, worktreePath(acceptedId, 'dirty.txt'), 'uncommitted\n');
  put(root, taskLocalPath(acceptedId, 'logs/run-1.log'), 'accepted log\n');
  put(root, taskLocalPath(abandonedId, 'logs/run-1.log'), 'abandoned log\n');
  put(root, taskLocalPath(bystanderId, 'logs/run-1.log'), 'bystander log\n');
  acceptTask(root, acceptedId);
  assert.match(readFileSync(join(root, worktreePath(acceptedId), `.tiller/task/${acceptedId}/state.json`), 'utf8'), /"gate": "acceptance"/u);
  put(root, `.tiller/task/${acceptedId}/task.md`, readFileSync(join(taskRecordRoot(root, acceptedId), `.tiller/task/${acceptedId}/task.md`), 'utf8'));
  put(root, `.tiller/task/${acceptedId}/state.json`, readFileSync(join(taskRecordRoot(root, acceptedId), `.tiller/task/${acceptedId}/state.json`), 'utf8'));
  assert.match(readFileSync(join(root, `.tiller/task/${acceptedId}/state.json`), 'utf8'), /"gate": "acceptance"/u);
  put(root, `.tiller/task/${abandonedId}/task.md`, readFileSync(join(taskRecordRoot(root, abandonedId), `.tiller/task/${abandonedId}/task.md`), 'utf8'));
  put(root, `.tiller/task/${abandonedId}/state.json`, readFileSync(join(taskRecordRoot(root, abandonedId), `.tiller/task/${abandonedId}/state.json`), 'utf8'));
  commit(root, 'chore(workflow): 持久化收尾任务记录');

  const closed = success(cli(join(root, worktreePath(acceptedId)), 'close', acceptedId, '--reason', '交付完成'));
  assert.deepEqual(closed.worktrees, [worktreePath(acceptedId)]);
  assert.equal(closed.logsRemoved, true);
  assert.equal(existsSync(join(root, taskLocalPath(acceptedId))), false);
  assert.ok(existsSync(join(root, taskLocalPath(abandonedId, 'worktrees'))));
  assert.equal(existsSync(join(root, taskLocalPath(abandonedId, 'logs/run-1.log'))), true);
  assert.equal(existsSync(join(root, taskLocalPath(bystanderId, 'logs/run-1.log'))), true);

  const abandoned = success(cli(root, 'close', abandonedId, '--reason', '需求取消', '--abandon'));
  assert.deepEqual(abandoned.worktrees, [worktreePath(abandonedId)]);
  assert.equal(abandoned.logsRemoved, true);
  assert.equal(existsSync(join(root, taskLocalPath(abandonedId))), false);
  assert.equal(existsSync(join(root, taskLocalPath(bystanderId, 'logs/run-1.log'))), true);
});

test('CASE-328 cleanup reports logs removed when logs existed inside the task worktree', async t => {
  const root = project(t);
  const id = '20261028-worktree-local-logs';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  const branch = started.worktrees[0].branch;
  acceptTask(root, id);
  const nestedLog = join(worktree, taskLocalPath(id, 'logs/run-1.log'));
  put(worktree, taskLocalPath(id, 'logs/run-1.log'), 'verification log\n');
  assert.ok(existsSync(nestedLog));
  assert.equal(existsSync(join(root, taskLocalPath(id, 'logs'))), false);

  git(root, 'merge', '--quiet', '--no-edit', branch);
  const closed = success(cli(root, 'close', id, '--reason', '合入后清理'));
  assert.equal(closed.logsRemoved, true);
  assert.equal(existsSync(worktree), false);
  assert.equal(existsSync(join(root, taskLocalPath(id))), false);
});

test('CASE-280 worktree 根 close 可删本地任务分支', async t => {
  const root = project(t);
  const id = '20261027-worktree-root-close';
  const started = startTask(root, id);
  const branch = started.worktrees[0].branch;
  const worktree = join(root, started.worktreeRoot);
  acceptTask(worktree, id);
  // Simulate merge: the accepted record is tracked on primary before local cleanup.
  put(root, `.tiller/task/${id}/task.md`, readFileSync(join(worktree, `.tiller/task/${id}/task.md`), 'utf8'));
  put(root, `.tiller/task/${id}/state.json`, readFileSync(join(worktree, `.tiller/task/${id}/state.json`), 'utf8'));
  put(root, '.tiller/cases/modules/workflow/behavior.md',
    readFileSync(join(worktree, '.tiller/cases/modules/workflow/behavior.md'), 'utf8'));
  put(root, `test/${id}.test.mjs`, readFileSync(join(worktree, `test/${id}.test.mjs`), 'utf8'));
  put(root, '.tiller/specs/modules/workflow/requirements.md',
    readFileSync(join(worktree, '.tiller/specs/modules/workflow/requirements.md'), 'utf8'));
  put(root, '.tiller/specs/modules/workflow/design.md',
    readFileSync(join(worktree, '.tiller/specs/modules/workflow/design.md'), 'utf8'));
  commit(root, 'chore(workflow): 模拟合入关闭任务记录');
  const mock = await startPlatformMock(t, { platform: 'github' });
  mock.setMode('branch-delete-missing');
  git(root, 'remote', 'add', 'origin', `${mock.origin}/owner/repo.git`);
  const environment = { GITHUB_TOKEN: 'mock-token', GH_TOKEN: '', GITLAB_TOKEN: '', GL_TOKEN: '' };
  assert.ok(branchExists(root, branch));

  const closed = success(await cliWithEnv(worktree, environment, 'close', id, '--reason', '从任务 worktree 收尾'));
  assert.deepEqual(closed.worktrees, [started.worktreeRoot]);
  assert.equal(existsSync(worktree), false);
  assert.equal(branchExists(root, branch), false);
  assert.ok(mock.state.requests.some(item => item.method === 'DELETE' && item.path.includes(branch)));
  assert.ok(!closed.warnings?.some(warning => warning.includes('远端分支')), closed.warnings?.join('\n'));

  const repeated = success(await cliWithEnv(root, environment, 'close', id, '--reason', '重复收尾'));
  assert.equal(existsSync(join(root, `.tiller/local/${id}`)), false);
  assert.equal(branchExists(root, branch), false);
  assert.ok(!repeated.warnings?.some(warning => warning.includes('远端分支')), repeated.warnings?.join('\n'));
  assert.equal(repeated.stage, '已验收');
});

test('CASE-280 worktree 根 close 可读取仅存在于 worktree 的任务记录', async t => {
  const root = project(t);
  const id = '20261027-worktree-only-record-close';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  assert.equal(existsSync(join(root, `.tiller/task/${id}/task.md`)), false);
  assert.ok(existsSync(join(taskRecordRoot(worktree, id), `.tiller/task/${id}/task.md`)));

  acceptTask(root, id);
  const refused = failure(cli(worktree, 'close', id, '--reason', '从仅含任务记录的 worktree 收尾'));
  assert.equal(refused.error.code, 'CLOSE_MERGE_PROOF_MISSING');
  assert.ok(existsSync(worktree));
  assert.ok(branchExists(root, started.worktrees[0].branch));

  put(root, `.tiller/task/${id}/task.md`, readFileSync(join(taskRecordRoot(worktree, id), `.tiller/task/${id}/task.md`), 'utf8'));
  put(root, `.tiller/task/${id}/state.json`, readFileSync(join(taskRecordRoot(worktree, id), `.tiller/task/${id}/state.json`), 'utf8'));
  commit(root, 'chore(workflow): 模拟合入任务记录');
  const closed = success(cli(worktree, 'close', id, '--reason', '从仅含任务记录的 worktree 收尾'));
  assert.deepEqual(closed.worktrees, [started.worktreeRoot]);
  assert.equal(existsSync(worktree), false);
  assert.equal(branchExists(root, started.worktrees[0].branch), false);
});

test('CASE-283 CASE-309 合入后 close 不改共享 task.md 且重复 close 安全', async t => {
  const root = project(t);
  const id = '20261027-repeat-close';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  acceptTask(root, id);
  // Simulate merge: task record + cases land on primary from the task branch.
  const shared = readFileSync(join(worktree, `.tiller/task/${id}/task.md`), 'utf8');
  const sharedState = readFileSync(join(worktree, `.tiller/task/${id}/state.json`), 'utf8');
  put(root, `.tiller/task/${id}/task.md`, shared);
  put(root, `.tiller/task/${id}/state.json`, sharedState);
  put(root, '.tiller/cases/modules/workflow/behavior.md',
    readFileSync(join(worktree, '.tiller/cases/modules/workflow/behavior.md'), 'utf8'));
  put(root, `test/${id}.test.mjs`, readFileSync(join(worktree, `test/${id}.test.mjs`), 'utf8'));
  put(root, '.tiller/specs/modules/workflow/requirements.md',
    readFileSync(join(worktree, '.tiller/specs/modules/workflow/requirements.md'), 'utf8'));
  put(root, '.tiller/specs/modules/workflow/design.md',
    readFileSync(join(worktree, '.tiller/specs/modules/workflow/design.md'), 'utf8'));
  commit(root, 'chore(workflow): 固化交付验收');
  const taskPath = join(root, `.tiller/task/${id}/task.md`);
  const before = readFileSync(taskPath, 'utf8');

  const first = success(cli(root, 'close', id, '--reason', '合入后收尾'));
  assert.equal(first.stage, '已验收');
  assert.equal(first.worktrees.length, 1);
  assert.equal(existsSync(join(root, started.worktreeRoot)), false);
  const second = success(cli(root, 'close', id, '--reason', '重复收尾'));
  assert.equal(second.stage, '已验收');
  assert.equal(readFileSync(taskPath, 'utf8'), before);
  assert.ok(existsSync(taskPath), 'shared task.md stays after close');
});

test('CASE-199 tasks without worktrees still close or abandon and clear task-local logs', async t => {
  const root = project(t);
  const closedId = '20261024-old-close-worktree';
  const abandonedId = '20261024-old-abandon-worktree';
  startTask(root, closedId);
  startTask(root, abandonedId);
  acceptTask(root, closedId);
  // Preserve accepted delivery artifacts on primary before dismantling worktrees.
  const closedWorktree = join(root, worktreePath(closedId));
  put(root, '.tiller/cases/modules/workflow/behavior.md',
    readFileSync(join(closedWorktree, '.tiller/cases/modules/workflow/behavior.md'), 'utf8'));
  put(root, `test/${closedId}.test.mjs`, readFileSync(join(closedWorktree, `test/${closedId}.test.mjs`), 'utf8'));
  put(root, '.tiller/specs/modules/workflow/requirements.md',
    readFileSync(join(closedWorktree, '.tiller/specs/modules/workflow/requirements.md'), 'utf8'));
  put(root, '.tiller/specs/modules/workflow/design.md',
    readFileSync(join(closedWorktree, '.tiller/specs/modules/workflow/design.md'), 'utf8'));
  for (const id of [closedId, abandonedId]) {
    const worktree = join(root, worktreePath(id));
    mkdirSync(join(taskRecordRoot(root, id), `.tiller/task/${id}`), { recursive: true });
    put(root, `.tiller/task/${id}/task.md`, readFileSync(join(taskRecordRoot(worktree, id), `.tiller/task/${id}/task.md`), 'utf8'));
    put(root, `.tiller/task/${id}/state.json`, readFileSync(join(taskRecordRoot(worktree, id), `.tiller/task/${id}/state.json`), 'utf8'));
    git(root, 'worktree', 'remove', '--force', worktree);
    git(root, 'worktree', 'prune');
    rmSync(join(root, taskLocalPath(id, 'worktrees.json')), { force: true });
    put(root, taskLocalPath(id, 'logs/run-1.log'), `${id}\n`);
  }
  commit(root, 'chore(workflow): 保留旧任务记录');

  const closed = success(cli(root, 'close', closedId, '--reason', '旧任务收尾'));
  assert.ok(closed.missingWorktrees.includes(worktreePath(closedId)));
  assert.equal(closed.logsRemoved, true);
  assert.equal(existsSync(join(root, taskLocalPath(closedId))), false);

  const abandoned = success(cli(root, 'close', abandonedId, '--reason', '旧任务放弃', '--abandon'));
  assert.ok(abandoned.missingWorktrees.includes(worktreePath(abandonedId)));
  assert.equal(abandoned.logsRemoved, true);
  assert.equal(existsSync(join(root, taskLocalPath(abandonedId))), false);
});

test('CASE-316 close reports no executable reopen when only platform merge evidence survives', async t => {
  const root = project(t);
  const id = '20261027-platform-proof-close';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  const branch = started.worktrees[0].branch;
  acceptTask(root, id);

  const refused = failure(cli(worktree, 'close', id, '--reason', '尚无合入证明'));
  assert.equal(refused.error.code, 'CLOSE_MERGE_PROOF_MISSING');
  assert.ok(existsSync(worktree));
  assert.ok(branchExists(root, branch));

  const mock = await startPlatformMock(t, { platform: 'github' });
  mock.setMergedHeads(branch, [git(root, 'rev-parse', branch)]);
  git(root, 'remote', 'add', 'origin', `${mock.origin}/owner/repo.git`);
  const environment = { GITHUB_TOKEN: 'mock-token', GH_TOKEN: '', GITLAB_TOKEN: '', GL_TOKEN: '' };
  const closed = success(await cliWithEnv(worktree, environment, 'close', id, '--reason', '平台已合入'));
  assert.deepEqual(closed.worktrees, [started.worktreeRoot]);
  assert.equal(existsSync(join(root, `.tiller/task/${id}`)), false);
  assert.doesNotMatch(closed.next, /tiller reopen/u);
  assert.ok(mock.state.requests.some(item => item.method === 'GET' && item.path.endsWith('/pulls')));
});

test('CASE-318 close rejects historical same-branch merges until the current tip matches', async t => {
  const root = project(t);
  const id = '20261027-reused-branch-proof';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  const branch = started.worktrees[0].branch;
  acceptTask(root, id);
  const currentTip = git(root, 'rev-parse', branch);

  const mock = await startPlatformMock(t, { platform: 'github' });
  mock.setMergedHeads(branch, ['2'.repeat(40), '3'.repeat(40)]);
  git(root, 'remote', 'add', 'origin', `${mock.origin}/owner/repo.git`);
  const environment = { GITHUB_TOKEN: 'mock-token', GH_TOKEN: '', GITLAB_TOKEN: '', GL_TOKEN: '' };

  const refused = failure(await cliWithEnv(worktree, environment, 'close', id, '--reason', '历史同名分支不应放行'));
  assert.equal(refused.error.code, 'CLOSE_MERGE_PROOF_MISSING');
  assert.ok(existsSync(worktree));
  assert.ok(existsSync(join(root, taskLocalPath(id))));
  assert.ok(branchExists(root, branch));

  mock.setMergedHeads(branch, ['2'.repeat(40), currentTip]);
  const closed = success(await cliWithEnv(worktree, environment, 'close', id, '--reason', '当前 tip 已合入'));
  assert.deepEqual(closed.worktrees, [started.worktreeRoot]);
  assert.equal(existsSync(worktree), false);
  assert.equal(branchExists(root, branch), false);
});

test('CASE-317 CASE-356 accepted abandon from a worktree subdirectory rejects before cleanup and succeeds after retry from primary', async t => {
  const root = project(t);
  const id = '20261027-abandon-durability';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  const branch = started.worktrees[0].branch;
  acceptTask(root, id);
  const nested = join(worktree, 'nested', 'working-directory');
  mkdirSync(nested, { recursive: true });
  const before = git(root, 'rev-parse', 'HEAD');

  const blockedAtRoot = failure(cli(worktree, 'close', id, '--reason', '需求取消', '--abandon'));
  assert.equal(blockedAtRoot.error.code, 'TASK_CLEANUP_FAILED');
  assert.ok(blockedAtRoot.error.message.includes(worktree), blockedAtRoot.error.message);
  assert.ok(existsSync(join(worktree, `.tiller/task/${id}/task.md`)));

  const blocked = failure(cli(nested, 'close', id, '--reason', '需求取消', '--abandon'));
  assert.equal(blocked.error.code, 'TASK_CLEANUP_FAILED');
  assert.match(blocked.error.message, /cwd/u);
  assert.ok(blocked.error.message.includes(nested), blocked.error.message);
  assert.ok(existsSync(join(worktree, `.tiller/task/${id}/task.md`)));
  assert.equal(branchExists(root, branch), true);

  const abandoned = success(cli(root, 'close', id, '--reason', '需求取消', '--abandon'));
  assert.equal(abandoned.stage, '已放弃');
  assert.doesNotMatch(abandoned.next, /reopen/u);
  assert.equal(abandoned.persistedCommit, undefined);
  assert.equal(git(root, 'rev-parse', 'HEAD'), before);
  assert.equal(existsSync(join(root, `.tiller/task/${id}/task.md`)), false);
  assert.equal(existsSync(worktree), false);
  assert.equal(existsSync(join(root, taskLocalPath(id))), false);
  assert.equal(branchExists(root, branch), false);
  assert.equal(failure(cli(root, 'reopen', id, '--reason', '记录已清理')).error.code, 'TASK_NOT_FOUND');
});

test('CASE-322 accepted but unmerged task abandons from primary by cleaning only local facts', async t => {
  const root = project(t);
  const id = '20261028-accepted-abandon';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  const branch = started.worktrees[0].branch;
  acceptTask(root, id);
  const before = git(root, 'rev-parse', 'HEAD');

  const abandoned = success(cli(root, 'close', id, '--reason', 'PR 被拒，放弃交付', '--abandon'));
  assert.equal(abandoned.stage, '已放弃');
  assert.equal(abandoned.persistedCommit, undefined);
  assert.equal(git(root, 'rev-parse', 'HEAD'), before);
  assert.equal(existsSync(join(root, `.tiller/task/${id}/task.md`)), false);
  assert.doesNotMatch(abandoned.next, /reopen/u);
  assert.equal(existsSync(worktree), false);
  assert.equal(existsSync(join(root, taskLocalPath(id))), false);
  assert.equal(branchExists(root, branch), false);

  assert.equal(failure(cli(root, 'reopen', id, '--reason', '重新评估被拒方案')).error.code, 'TASK_NOT_FOUND');
});

test('CASE-355 CASE-356 abandon 清理中途失败保留恢复记录并可重试', async t => {
  const root = project(t);
  const id = '20261029-abandon-cleanup-failure';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  const branch = started.worktrees[0].branch;
  acceptTask(root, id);
  const lock = join(root, '.git/refs/heads', `${branch}.lock`);
  mkdirSync(join(lock, '..'), { recursive: true });
  writeFileSync(lock, 'locked\n');

  const failed = failure(cli(root, 'close', id, '--reason', '本机清理失败不得假成功', '--abandon'));
  assert.equal(failed.error.code, 'TASK_CLEANUP_FAILED');
  assert.equal(failed.stage, undefined);
  assert.equal(existsSync(join(root, `.tiller/task/${id}/task.md`)), false);
  assert.equal(existsSync(worktree), false);
  assert.ok(existsSync(join(root, taskLocalPath(id, 'recovery'), `.tiller/task/${id}/task.md`)));
  assert.equal(branchExists(root, branch), true);

  rmSync(lock, { force: true });
  const retried = success(cli(root, 'close', id, '--reason', '解除占用后重试', '--abandon'));
  assert.equal(retried.stage, '已放弃');
  assert.equal(existsSync(worktree), false);
  assert.equal(existsSync(join(root, taskLocalPath(id))), false);
  assert.equal(branchExists(root, branch), false);
  assert.equal(existsSync(join(root, `.tiller/task/${id}/task.md`)), false);
});

test('CASE-361 case add --input-file preserves literal double quotes without subcommand confusion', async t => {
  const root = project(t);
  const id = '20261029-case-input-file';
  const started = startTask(root, id);
  const worktree = join(root, started.worktreeRoot);
  const spec = '.tiller/specs/modules/workflow/requirements.md';
  put(worktree, spec, '# Workflow\n\n## 验收条件\n\n- AC-1: Input text is preserved.\n');
  put(worktree, '.tiller/local/quoted-input.txt', 'say "hi" --flag with spaces\n');

  const added = success(cli(worktree, 'case', 'add', id, '--module', 'workflow', '--kind', 'behavior',
    '--title', 'Quoted input', '--expected', 'The quoted text is preserved.', '--criterion', 'AC-1',
    '--spec', spec, '--input-file', '.tiller/local/quoted-input.txt'));
  const caseFile = readFileSync(join(worktree, added.path), 'utf8');
  assert.match(caseFile, /say "hi" --flag with spaces/u);

  const missing = failure(cli(worktree, 'case', 'add', id, '--module', 'workflow', '--kind', 'behavior',
    '--title', 'Missing input', '--expected', 'Missing input fails clearly.', '--criterion', 'AC-1',
    '--spec', spec, '--input-file', '.tiller/local/missing-input.txt'));
  assert.equal(missing.error.code, 'CASE_INPUT_FILE_NOT_FOUND');
  assert.doesNotMatch(missing.error.message, /case 支持 add|子命令/u);
});

test('CASE-200 start failures leave no task record or partially created worktree', async t => {
  const projectRoot = project(t);
  const occupiedId = '20261024-occupied-worktree';
  put(projectRoot, `${worktreePath(occupiedId)}/sentinel.txt`, 'occupied\n');
  const occupied = failure(cli(projectRoot, 'start', occupiedId, '--title', 'Occupied', '--requirement', 'Reject occupied worktree paths.',
    '--criterion', 'AC-1=Path conflict fails', '--size', 'small', '--target', '.'));
  assert.equal(occupied.error.code, 'WORKTREE_PATH_EXISTS');
  assert.equal(existsSync(join(taskRecordRoot(projectRoot, occupiedId), `.tiller/task/${occupiedId}/task.md`)), false);
  assert.equal(readFileSync(join(projectRoot, worktreePath(occupiedId, 'sentinel.txt')), 'utf8'), 'occupied\n');

  const workspaceRoot = workspace(t);
  const id = '20261024-invalid-repository-worktree';
  rmSync(join(workspaceRoot, 'repositories/service-b/.git'), { recursive: true, force: true });
  const rejected = failure(cli(workspaceRoot, 'start', id, '--title', 'Invalid repo', '--requirement', 'Reject a business path that is not Git.',
    '--criterion', 'AC-2=Every repository must be Git', '--size', 'small', '--target', '.'));
  assert.equal(rejected.error.code, 'WORKTREE_NOT_GIT_REPOSITORY');
  assert.equal(existsSync(join(taskRecordRoot(workspaceRoot, id), `.tiller/task/${id}/task.md`)), false);
  assert.equal(existsSync(join(workspaceRoot, worktreePath(id, 'management'))), false);

  const rollbackRoot = workspace(t);
  const rollbackId = '20261024-rollback-worktree';
  const branch = `feat/${rollbackId}`;
  git(join(rollbackRoot, 'repositories/service-b'), 'checkout', '--quiet', '-b', branch);
  const rolledBack = failure(cli(rollbackRoot, 'start', rollbackId, '--title', 'Rollback partial worktrees',
    '--requirement', 'Fail while creating a later repository worktree.', '--criterion', 'AC-2=No partial worktree remains',
    '--size', 'small', '--target', '.'));
  assert.equal(rolledBack.error.code, 'WORKTREE_ADD_FAILED');
  assert.equal(existsSync(join(taskRecordRoot(rollbackRoot, rollbackId), `.tiller/task/${rollbackId}/task.md`)), false);
  assert.equal(existsSync(join(rollbackRoot, worktreePath(rollbackId))), false);

  const noGitId = '20261024-no-git-worktree';
  const noGit = spawnCaptured(process.execPath, [cliPath, 'start', noGitId, '--title', 'No Git',
    '--requirement', 'Fail when Git is unavailable.', '--criterion', 'AC-1=Git is required', '--size', 'small',
    '--target', '.', '--json'], { cwd: projectRoot, env: { PATH: '' }, timeout: 20_000 });
  assert.equal(noGit.status, 1, noGit.stderr);
  assert.equal(JSON.parse(noGit.stdout).error.code, 'GIT_UNAVAILABLE');
  assert.equal(existsSync(join(taskRecordRoot(projectRoot, noGitId), `.tiller/task/${noGitId}/task.md`)), false);
  assert.equal(existsSync(join(projectRoot, worktreePath(noGitId))), false);
});

test('CASE-381 workspace start 仅在管理仓 worktree 创建任务记录且不污染业务仓', async t => {
  const root = workspace(t);
  const id = '20261129-ws-single-record';
  startTask(root, id, ['--type', 'feature', '--slug', 'single-record']);
  const management = join(root, worktreePath(id, 'management'));
  assert.equal(existsSync(join(root, `.tiller/task/${id}`)), false);
  assert.equal(existsSync(join(management, `.tiller/task/${id}/task.md`)), true);
  assert.equal(existsSync(join(management, `.tiller/task/${id}/state.json`)), true);

  for (const repo of ['repositories/service-a', 'repositories/service-b']) {
    const repoWorktree = join(root, worktreePath(id, repo));
    assert.equal(existsSync(join(repoWorktree, `.tiller/task/${id}`)), false, `${repo} must not receive task records`);
    assert.equal(git(repoWorktree, 'status', '--porcelain'), '', `${repo} worktree must remain clean`);
  }
});

test('CASE-382 workspace 状态写操作仅刷新管理仓 worktree 不向业务仓同步 state.json', async t => {
  const root = workspace(t);
  const id = '20261129-ws-state-only-mgmt';
  startTask(root, id, ['--type', 'feature', '--slug', 'state-only-mgmt']);
  const management = join(root, worktreePath(id, 'management'));
  const serviceA = join(root, worktreePath(id, 'repositories/service-a'));
  const serviceB = join(root, worktreePath(id, 'repositories/service-b'));
  const sentinel = '{"sentinel":"stale"}\n';
  put(serviceA, `.tiller/task/${id}/state.json`, sentinel);

  success(confirmTask(management, id, 'requirements'));
  const managementState = JSON.parse(readFileSync(join(management, `.tiller/task/${id}/state.json`), 'utf8'));
  assert.equal(managementState.confirmations.some(item => item.gate === 'requirements'), true);
  assert.equal(readFileSync(join(serviceA, `.tiller/task/${id}/state.json`), 'utf8'), sentinel,
    'business repo stray state.json must not be overwritten');
  assert.equal(existsSync(join(serviceB, `.tiller/task/${id}/state.json`)), false,
    'business repo without state.json must remain untouched');
});

test('CASE-383 workspace 业务仓 worktree 目录内执行命令稳定解析回管理仓 worktree', async t => {
  const root = workspace(t);
  const id = '20261129-ws-resolve-mgmt';
  startTask(root, id, ['--type', 'feature', '--slug', 'resolve-mgmt']);
  const management = join(root, worktreePath(id, 'management'));
  const serviceA = join(root, worktreePath(id, 'repositories/service-a'));
  const nested = join(serviceA, 'src', 'sub');
  mkdirSync(nested, { recursive: true });
  put(serviceA, `.tiller/task/${id}/task.md`, '# STRAY BUSINESS RECORD\n');

  const fromRepo = await resolveTaskCheckout(serviceA, id);
  assert.equal(realpathSync.native(fromRepo.primary), realpathSync.native(root));
  assert.equal(realpathSync.native(fromRepo.taskRoot), realpathSync.native(management));

  const fromNested = await resolveTaskCheckout(nested, id);
  assert.equal(realpathSync.native(fromNested.taskRoot), realpathSync.native(management));

  const resumed = success(cli(nested, 'resume', id));
  assert.equal(resumed.id, id);
  assert.equal(resumed.title, `Task ${id}`);

  rmSync(join(root, taskLocalPath(id, 'worktrees.json')), { force: true });
  const fallback = await resolveTaskCheckout(nested, id);
  assert.equal(realpathSync.native(fallback.taskRoot), realpathSync.native(management));
});
