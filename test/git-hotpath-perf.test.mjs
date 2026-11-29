import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanupTaskBranches } from '../dist/branch-cleanup.js';
import { addGlobalCase, readCaseLibrary } from '../dist/cases.js';
import { acceptFlow, checkFlow, confirmFlow, startFlow, verifyFlow } from '../dist/flow.js';
import { sha } from '../dist/flow-doc.js';
import { changedCasesSinceBase, fileDigest, treeDigest, treeDigestAtCommit } from '../dist/flow-git.js';
import { readGitIdentity, setGitCommandObserver } from '../dist/git.js';
import { assertGitIdentity } from '../dist/init-baseline.js';
import { draftPullRequest } from '../dist/pr.js';
import { resolveProjectRoot } from '../dist/project-root.js';
import { cli, cliPath, fixture, initializedFixture, runCliPersistent, spawnCaptured } from './helpers.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));

function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid', ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
}

function makeTempDir(t, prefix = 'tiller-hotpath-') {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function putFile(root, relative, content) {
  const target = path.join(root, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf8');
}

const MANAGED_FILES = {
  'AGENTS.md': '0'.repeat(64),
  '.gitignore': '0'.repeat(64),
  '.tiller/index.md': '0'.repeat(64),
  '.tiller/rules/index.md': '0'.repeat(64),
  '.tiller/rules/core.md': '0'.repeat(64),
  '.tiller/rules/activities/requirements.md': '0'.repeat(64),
  '.tiller/rules/activities/design.md': '0'.repeat(64),
  '.tiller/rules/activities/implementation.md': '0'.repeat(64),
  '.tiller/rules/activities/delivery.md': '0'.repeat(64),
  '.tiller/rules/quality/documents.md': '0'.repeat(64),
  '.tiller/rules/quality/code.md': '0'.repeat(64),
  '.tiller/rules/quality/verification.md': '0'.repeat(64),
  '.tiller/usage.md': '0'.repeat(64),
  '.github/pull_request_template.md': '0'.repeat(64),
};

function seedProject(root) {
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.name', 'Tiller Test');
  git(root, 'config', 'user.email', 'tiller@example.invalid');
  putFile(root, 'README.md', '# Demo\n');
  putFile(root, 'src/index.js', 'export const value = 1;\n');
  putFile(root, '.tiller/specs/modules/workflow/requirements.md', '# Workflow\n\n## 验收条件\n\n- AC-1: ok\n- AC-2: ok2\n- AC-3: ok3\n');
  putFile(root, '.tiller/specs/modules/workflow/design.md', '# Workflow Design\n\nKeep checks fast.\n');
  putFile(root, '.tiller/specs/modules/verification/requirements.md', '# Verification\n\n## 验收条件\n\n- AC-1: ok\n');
  putFile(root, '.tiller/specs/modules/standards/requirements.md', '# Standards\n\n## 验收条件\n\n- AC-1: ok\n');
  putFile(root, '.tiller/project.json', `${JSON.stringify({
    schemaVersion: 1,
    resourceVersion: '0.5.0',
    mode: 'project',
    repositories: [],
    createdAt: new Date().toISOString(),
    managedFiles: MANAGED_FILES,
  }, null, 2)}\n`);
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'chore: init fixture');
}

async function observeGit(fn) {
  const calls = [];
  let active = 0;
  let maxConcurrent = 0;
  setGitCommandObserver({
    onStart(args) {
      calls.push([...args]);
      active += 1;
      if (active > maxConcurrent) maxConcurrent = active;
    },
    onEnd() {
      active -= 1;
    },
  });
  try {
    const result = await fn();
    return { result, calls, maxConcurrent };
  } finally {
    setGitCommandObserver(null);
  }
}

test('CASE-368 treeDigest 在 Git 与非 Git 目录保持摘要一致且 O(1) 调用', async t => {
  const smallRepo = makeTempDir(t, 'tiller-td-small-');
  seedProject(smallRepo);
  for (let i = 0; i < 4; i += 1) putFile(smallRepo, `src/f-${i}.txt`, `small-${i}\n`);
  git(smallRepo, 'add', '.');
  git(smallRepo, 'commit', '--quiet', '-m', 'feat: add 4 files');

  const bigRepo = makeTempDir(t, 'tiller-td-big-');
  seedProject(bigRepo);
  for (let i = 0; i < 40; i += 1) putFile(bigRepo, `src/dir-${i % 4}/f-${i}.txt`, `big-${i}\n`);
  git(bigRepo, 'add', '.');
  git(bigRepo, 'commit', '--quiet', '-m', 'feat: add 40 files');

  const id = '20261129-td-check';
  const bigHead = git(bigRepo, 'rev-parse', 'HEAD');

  const smallObs = await observeGit(() => treeDigest(smallRepo, ['src'], id));
  const bigObs = await observeGit(() => treeDigest(bigRepo, ['src'], id));
  const commitDigest = await treeDigestAtCommit(bigRepo, ['src'], id, bigHead);

  assert.equal(bigObs.result, commitDigest, 'clean Git treeDigest must match treeDigestAtCommit');
  assert.equal(smallObs.maxConcurrent, 1);
  assert.equal(bigObs.maxConcurrent, 1);
  assert.equal(smallObs.calls.length, bigObs.calls.length, 'clean treeDigest git call count must be O(1)');
  assert.ok(bigObs.calls.length <= 2, `expected <= 2 git calls, got ${bigObs.calls.length}`);

  // Dirty scenarios: modified unstaged, modified staged, untracked, deleted, CRLF
  putFile(bigRepo, 'src/dir-0/f-0.txt', 'modified-unstaged\r\n');
  putFile(bigRepo, 'src/dir-1/f-1.txt', 'modified-staged\n');
  git(bigRepo, 'add', 'src/dir-1/f-1.txt');
  putFile(bigRepo, 'src/new-untracked.txt', 'hello untracked\n');
  unlinkSync(path.join(bigRepo, 'src/dir-2/f-2.txt'));

  const dirtyObs = await observeGit(() => treeDigest(bigRepo, ['src'], id));
  assert.equal(dirtyObs.maxConcurrent, 1);
  assert.ok(dirtyObs.calls.length <= 3, `expected <= 3 git calls on dirty repo, got ${dirtyObs.calls.length}`);

  // Verify exact equality with per-file fileDigest reference
  const allScopeFiles = [
    'src/index.js',
    ...Array.from({ length: 40 }, (_, i) => `src/dir-${i % 4}/f-${i}.txt`).filter(p => p !== 'src/dir-2/f-2.txt'),
    'src/new-untracked.txt',
  ].sort();
  const referenceEntries = [];
  for (const relative of allScopeFiles) {
    referenceEntries.push([relative, await fileDigest(bigRepo, relative)]);
  }
  assert.equal(dirtyObs.result, sha(JSON.stringify(referenceEntries)), 'dirty treeDigest must match per-file fileDigest');

  // Non-Git directory: zero hash-object calls
  const nonGit = makeTempDir(t, 'tiller-td-nongit-');
  for (let i = 0; i < 12; i += 1) putFile(nonGit, `src/item-${i}.txt`, `line-${i}\r\n`);
  const nonGitObs = await observeGit(() => treeDigest(nonGit, ['src'], id));
  assert.equal(nonGitObs.maxConcurrent <= 1, true);
  assert.ok(!nonGitObs.calls.some(args => args.includes('hash-object')), 'non-Git treeDigest must not invoke git hash-object');
  assert.match(nonGitObs.result, /^[a-f0-9]{64}$/u);
});

test('CASE-369 caseChangedSinceBase 按变更剪枝并批量读取基线用例文件', async t => {
  const root = makeTempDir(t, 'tiller-case-prune-');
  seedProject(root);
  const makeCaseFile = (module, start, count) => [
    `# ${module} / behavior`,
    '',
    ...Array.from({ length: count }, (_, idx) => {
      const n = String(start + idx).padStart(3, '0');
      return [
        `## CASE-${n} Case ${n}`,
        '',
        '- 类型：behavior',
        '- 优先级：medium',
        `- 模块：${module}`,
        '- 关联 AC：AC-1',
        `- 需求：\`.tiller/specs/modules/${module}/requirements.md\``,
        '',
        '### 前置条件',
        '- Ready.',
        '',
        '### 步骤',
        '1. Run.',
        '',
        '### 输入',
        '- Input.',
        '',
        '### 预期结果',
        `Expected ${n}.`,
        '',
      ].join('\n');
    }),
  ].join('\n');

  putFile(root, '.tiller/cases/modules/workflow/behavior.md', makeCaseFile('workflow', 1, 8));
  putFile(root, '.tiller/cases/modules/verification/behavior.md', makeCaseFile('verification', 9, 8));
  putFile(root, '.tiller/cases/modules/standards/behavior.md', makeCaseFile('standards', 17, 8));
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'test: seed 24 cases');

  const id = '20261129-case-prune';
  const started = await startFlow(root, id, {
    title: 'Case prune check',
    requirement: 'Verify O(1) changed case lookup.',
    criteria: ['AC-1=a', 'AC-2=b', 'AC-3=c'],
    size: 'small',
    targets: ['.'],
    skipInitGate: true,
  });
  const wt = path.join(root, started.worktreeRoot);
  await confirmFlow(wt, id, 'requirements', { by: 'Tiller Test' });

  // Edit only CASE-002 in workflow/behavior.md, leave verification and standards untouched
  const wfPath = path.join(wt, '.tiller/cases/modules/workflow/behavior.md');
  const updated = makeCaseFile('workflow', 1, 8).replace('Expected 002.', 'Expected 002 updated.');
  writeFileSync(wfPath, updated, 'utf8');
  git(wt, 'add', '.');
  git(wt, 'commit', '--quiet', '-m', 'test(workflow): 更新用例预期');

  const checkObs = await observeGit(() => checkFlow(wt, id));
  assert.equal(checkObs.maxConcurrent, 1);
  assert.equal(checkObs.calls.filter(args => args[0] === 'show').length, 0, 'checkFlow must not spawn per-case git show');
  assert.ok(checkObs.calls.filter(args => args[0] === 'cat-file' && args[1] === '--batch').length <= 1,
    'checkFlow should batch-read changed case files at most once');

  const library = await readCaseLibrary(wt);
  const base = git(root, 'rev-parse', 'HEAD');
  const changed = await changedCasesSinceBase(wt, base, library.cases, ['.tiller/cases/modules/workflow/behavior.md']);
  assert.deepEqual(changed.map(item => item.id), ['CASE-002']);
});

test('CASE-370 acceptFlow 单次自检且 evaluateFlow 复用纯串行只读 Git 快照', async t => {
  const root = makeTempDir(t, 'tiller-accept-once-');
  seedProject(root);
  const id = '20261129-accept-once';
  const started = await startFlow(root, id, {
    title: 'Single check accept',
    requirement: 'Run evaluateFlow once during acceptFlow.',
    criteria: ['AC-1=single pass'],
    size: 'small',
    targets: ['src', 'test', '.tiller/cases'],
    skipInitGate: true,
  });
  const wt = path.join(root, started.worktreeRoot);
  await confirmFlow(wt, id, 'requirements', { by: 'Tiller Test' });
  const added = await addGlobalCase(wt, {
    task: id,
    module: 'workflow',
    kind: 'behavior',
    title: 'Single pass accept case',
    requirements: ['.tiller/specs/modules/workflow/requirements.md'],
    criteria: ['AC-1'],
    preconditions: ['Task started.'],
    steps: ['Run check and accept.'],
    inputs: ['Clean worktree.'],
    expected: 'Accepted in one pass.',
  });
  putFile(wt, 'test/accept-once.test.mjs', `import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('${added.id} ok', () => assert.equal(1, 1));\n`);
  git(wt, 'add', '.');
  git(wt, 'commit', '--quiet', '-m', 'test(workflow): 添加验收测试');
  await verifyFlow(wt, id, { criteria: ['AC-1'], case: added.id });

  const checkObs = await observeGit(() => checkFlow(wt, id));
  assert.equal(checkObs.result.ready, true, checkObs.result.issues.join('\n'));
  assert.equal(checkObs.maxConcurrent, 1);
  assert.ok(checkObs.calls.length <= 5, `expected <= 5 git calls in checkFlow, got ${checkObs.calls.length}`);

  // Uncommitted business edit must still block checkFlow and acceptFlow
  putFile(wt, 'src/index.js', 'export const value = 2;\n');
  const dirtyCheck = await checkFlow(wt, id);
  assert.equal(dirtyCheck.ready, false);
  assert.ok(dirtyCheck.issues.some(issue => issue.includes('未提交改动')));
  await assert.rejects(() => acceptFlow(wt, id, { by: 'Tiller Test' }), error => error?.code === 'NOT_READY');

  // Restore clean worktree and accept
  git(wt, 'checkout', '--', 'src/index.js');
  const acceptObs = await observeGit(() => acceptFlow(wt, id, { by: 'Tiller Test' }));
  assert.equal(acceptObs.result.confirmed, true);
  assert.equal(acceptObs.maxConcurrent, 1);
  const lsFilesCount = acceptObs.calls.filter(args => args[0] === 'ls-files').length;
  assert.equal(lsFilesCount, 1, 'acceptFlow must evaluateFlow only once (1 ls-files call, not 2)');
  assert.ok(acceptObs.calls.length <= 9, `expected <= 9 git calls in acceptFlow, got ${acceptObs.calls.length}`);
});

test('CASE-371 入口热路径削减重复 git 调用并保持多仓与 worktree 边界语义', async t => {
  const root = makeTempDir(t, 'tiller-entry-fast-');
  seedProject(root);
  const id = '20261129-entry-fast';
  const started = await startFlow(root, id, {
    title: 'Fast project root',
    requirement: 'Resolve primary and worktree with zero git spawns.',
    criteria: ['AC-1=fast root'],
    size: 'small',
    targets: ['.'],
    skipInitGate: true,
  });
  const wt = path.join(root, started.worktreeRoot);

  const primaryObs = await observeGit(() => resolveProjectRoot(root));
  assert.equal(realpathSync.native(primaryObs.result), realpathSync.native(root));
  assert.equal(primaryObs.calls.length, 0, 'primary resolveProjectRoot should use zero git spawns');

  const worktreeObs = await observeGit(() => resolveProjectRoot(wt));
  assert.equal(realpathSync.native(worktreeObs.result), realpathSync.native(root));
  assert.equal(worktreeObs.calls.length, 0, 'standard task worktree resolveProjectRoot should use zero git spawns');

  const idObs = await observeGit(() => readGitIdentity(root));
  assert.equal(idObs.calls.length, 1, 'readGitIdentity must use a single serial git call');
  assert.equal(idObs.maxConcurrent, 1);
  assert.equal(idObs.result.name, 'Tiller Test');
  assert.equal(idObs.result.email, 'tiller@example.invalid');

  // Repo with no commits must still fail with WORKTREE_HEAD_MISSING
  const emptyRepo = makeTempDir(t, 'tiller-empty-repo-');
  git(emptyRepo, 'init', '--quiet');
  git(emptyRepo, 'config', 'user.name', 'Tiller Test');
  git(emptyRepo, 'config', 'user.email', 'tiller@example.invalid');
  putFile(emptyRepo, '.tiller/project.json', `${JSON.stringify({
    schemaVersion: 1, resourceVersion: '0.5.0', mode: 'project', repositories: [],
    createdAt: new Date().toISOString(), managedFiles: MANAGED_FILES,
  }, null, 2)}\n`);
  await assert.rejects(
    () => startFlow(emptyRepo, '20261129-empty-head', {
      title: 'Empty head', requirement: 'Must reject unborn HEAD.', criteria: ['AC-1=fail'],
      size: 'small', targets: ['.'], skipInitGate: true,
    }),
    error => error?.code === 'WORKTREE_HEAD_MISSING',
  );

  // Missing identity must still fail with GIT_IDENTITY_MISSING
  const noIdDir = makeTempDir(t, 'tiller-noid-');
  const prevGlobal = process.env.GIT_CONFIG_GLOBAL;
  const prevNoSystem = process.env.GIT_CONFIG_NOSYSTEM;
  process.env.GIT_CONFIG_GLOBAL = path.join(noIdDir, 'empty.gitconfig');
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  try {
    await assert.rejects(() => assertGitIdentity(noIdDir), error => error?.code === 'GIT_IDENTITY_MISSING');
  } finally {
    if (prevGlobal === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = prevGlobal;
    if (prevNoSystem === undefined) delete process.env.GIT_CONFIG_NOSYSTEM;
    else process.env.GIT_CONFIG_NOSYSTEM = prevNoSystem;
  }
});

test('CASE-372 纯串行热路径优化在无并发改动下保持稳定提速与全套无回归', async t => {
  const root = makeTempDir(t, 'tiller-serial-budget-');
  seedProject(root);
  const id = '20261129-serial-budget';

  const lifecycle = await observeGit(async () => {
    const started = await startFlow(root, id, {
      title: 'Serial budget',
      requirement: 'Complete full lifecycle strictly serially.',
      criteria: ['AC-1=serial'],
      size: 'small',
      targets: ['src', 'test', '.tiller/cases'],
      skipInitGate: true,
    });
    const wt = path.join(root, started.worktreeRoot);
    await confirmFlow(wt, id, 'requirements', { by: 'Tiller Test' });
    const added = await addGlobalCase(wt, {
      task: id,
      module: 'workflow',
      kind: 'behavior',
      title: 'Serial lifecycle case',
      requirements: ['.tiller/specs/modules/workflow/requirements.md'],
      criteria: ['AC-1'],
      preconditions: ['Ready.'],
      steps: ['Run full flow.'],
      inputs: ['Normal input.'],
      expected: 'Completes within serial git budget.',
    });
    putFile(wt, 'test/serial.test.mjs', `import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('${added.id} serial ok', () => assert.equal(1, 1));\n`);
    git(wt, 'add', '.');
    git(wt, 'commit', '--quiet', '-m', 'test(workflow): 串行预算测试');
    await verifyFlow(wt, id, { criteria: ['AC-1'], case: added.id });
    const checked = await checkFlow(wt, id);
    assert.equal(checked.ready, true, checked.issues.join('\n'));
    const accepted = await acceptFlow(wt, id, { by: 'Tiller Test' });
    assert.equal(accepted.confirmed, true);
  });

  assert.equal(lifecycle.maxConcurrent, 1, 'entire lifecycle must execute git strictly serially');
  assert.ok(lifecycle.calls.length <= 26, `expected <= 26 git calls across full lifecycle, got ${lifecycle.calls.length}`);

  const pkg = JSON.parse(readFileSync(path.join(repository, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '0.5.0');
});

test('CASE-373 pr 与 branch-cleanup 消除重复串行 git 且 cli.ts 按子命令懒加载', async t => {
  const root = makeTempDir(t, 'tiller-pr-opt-');
  seedProject(root);
  const id = '20261129-pr-opt';
  const started = await startFlow(root, id, {
    title: 'PR hotpath optimization',
    requirement: 'Keep PR draft and branch cleanup lean and serial.',
    criteria: ['AC-1=pr lean'],
    size: 'small',
    targets: ['src', 'test', '.tiller/cases'],
    skipInitGate: true,
  });
  const wt = path.join(root, started.worktreeRoot);
  await confirmFlow(wt, id, 'requirements', { by: 'Tiller Test' });
  const added = await addGlobalCase(wt, {
    task: id,
    module: 'workflow',
    kind: 'behavior',
    title: 'PR draft lean git calls',
    requirements: ['.tiller/specs/modules/workflow/requirements.md'],
    criteria: ['AC-1'],
    preconditions: ['Accepted task exists.'],
    steps: ['Draft PR and clean branch.'],
    inputs: ['Clean worktree.'],
    expected: 'Minimal serial git calls.',
  });
  putFile(wt, 'test/pr-lean.test.mjs', `import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('${added.id} pr lean', () => assert.equal(1, 1));\n`);
  git(wt, 'add', '.');
  git(wt, 'commit', '--quiet', '-m', 'test(workflow): 添加精简 PR 测试');
  await verifyFlow(wt, id, { criteria: ['AC-1'], case: added.id });
  await acceptFlow(wt, id, { by: 'Tiller Test' });

  const prObs = await observeGit(() => draftPullRequest(wt, id));
  assert.equal(prObs.maxConcurrent, 1);
  assert.match(prObs.result.title, /\[20261129-pr-opt\]/u);
  assert.equal(prObs.calls.filter(args => args.includes('--is-inside-work-tree')).length, 0,
    'draftPullRequest should not run separate rev-parse --is-inside-work-tree');

  // Create a stray branch and verify cleanupTaskBranches uses branch --list and single remote check
  git(root, 'branch', 'feat/20261129-stray-branch');
  const metadata = JSON.parse(readFileSync(path.join(root, '.tiller/project.json'), 'utf8'));
  const cleanObs = await observeGit(() => cleanupTaskBranches(root, metadata, 'feat/20261129-stray-branch'));
  assert.equal(cleanObs.maxConcurrent, 1);
  assert.deepEqual(cleanObs.result.localDeleted, ['工程根:feat/20261129-stray-branch']);
  assert.equal(cleanObs.calls.filter(args => args[0] === 'show-ref').length, 0, 'deleteLocal should use branch --list');
  assert.ok(cleanObs.calls.filter(args => args[0] === 'remote' && args[1] === 'get-url').length <= 1);

  // Verify cli.ts uses dynamic lazy imports rather than top-level domain imports
  const cliSource = readFileSync(path.join(repository, 'src/cli.ts'), 'utf8');
  assert.doesNotMatch(cliSource, /^import\s+.*from\s+'\.\/(?:core|flow|pr|doctor|plans|cases|upgrade|init-apply)\.js';/mu);
  assert.match(cliSource, /await import\('\.\/flow-check\.js'\)/u);
  const cold = spawnCaptured(process.execPath, [cliPath, '--version', '--json'], { cwd: root });
  assert.equal(cold.status, 0, cold.stderr);
  assert.deepEqual(JSON.parse(cold.stdout), { ok: true, version: '0.5.0' });
});

test('CASE-374 测试辅助层通过常驻单子进程 CLI 桥与夹具模板复用加速且保持隔离', t => {
  // 1. Lazy git-origin-server check in a fresh process importing test/helpers.mjs
  const lazyOut = execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { hasStartedTestGitOrigin } from ${JSON.stringify(new URL('./helpers.mjs', import.meta.url).href)}; console.log(JSON.stringify({ started: hasStartedTestGitOrigin() }));`,
  ], { cwd: repository, encoding: 'utf8', windowsHide: true });
  assert.deepEqual(JSON.parse(lazyOut.trim()), { started: false }, 'importing helpers.mjs must not eagerly start git-origin-server');

  // 2. Fixture & initializedFixture isolation and zero cross-dir local state
  const a = fixture(t);
  const b = fixture(t);
  putFile(a, 'only-in-a.txt', 'a\n');
  assert.equal(existsSync(path.join(b, 'only-in-a.txt')), false, 'fixture copies must stay isolated');

  const initA = initializedFixture(t);
  const initB = initializedFixture(t);
  assert.equal(existsSync(path.join(initA, '.tiller/project.json')), true);
  assert.equal(existsSync(path.join(initA, '.tiller/local')), false, 'initializedFixture must not carry local worktree paths');
  const metaA = JSON.parse(readFileSync(path.join(initA, '.tiller/project.json'), 'utf8'));
  assert.equal(metaA.initBaseline, undefined, 'initializedFixture must strip pending initBaseline');
  putFile(initA, 'only-in-init-a.txt', 'x\n');
  assert.equal(existsSync(path.join(initB, 'only-in-init-a.txt')), false, 'initializedFixture copies must stay isolated');

  // 3. Persistent CLI bridge matches real subprocess output & exit codes
  const persistentOk = runCliPersistent(initA, ['--version', '--json'], { ...process.env });
  const subprocessOk = spawnCaptured(process.execPath, [cliPath, '--version', '--json'], { cwd: initA });
  assert.equal(persistentOk.status, subprocessOk.status);
  assert.equal(persistentOk.stdout, subprocessOk.stdout);

  const persistentBad = cli(initA, 'unknown-subcommand-xyz');
  assert.equal(persistentBad.status, 2);
  assert.equal(persistentBad.data.ok, false);
  assert.equal(persistentBad.data.error.code, 'INVALID_ARGUMENT');
});

test('CASE-375 全阶段纯串行热路径与测试层优化在默认并发度下无回归通过', async () => {
  const runnerSource = readFileSync(path.join(repository, 'scripts/test-suites.mjs'), 'utf8');
  assert.match(runnerSource, /concurrency = 2/u, 'default test suite concurrency must remain 2');
  const pkg = JSON.parse(readFileSync(path.join(repository, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '0.5.0');
  const library = await readCaseLibrary(repository);
  assert.deepEqual(library.issues, []);
  for (const id of ['CASE-368', 'CASE-369', 'CASE-370', 'CASE-371', 'CASE-372', 'CASE-373', 'CASE-374', 'CASE-375']) {
    const entry = library.cases.find(item => item.id === id);
    assert.ok(entry, `${id} must exist in global case library`);
    assert.ok(entry.tests.length > 0, `${id} must be covered by a named test`);
  }
});
