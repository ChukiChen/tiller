import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, lstatSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';
import { initialize as initializeCore } from '../dist/core.js';

export const cliPath = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const cliBridgePath = fileURLToPath(new URL('./cli-bridge.mjs', import.meta.url));
const gitOriginServerPath = fileURLToPath(new URL('./git-origin-server.mjs', import.meta.url));

const sleepView = new Int32Array(new SharedArrayBuffer(4));

let startedTestGitOrigin = null;
let gitOriginChild = null;

export function hasStartedTestGitOrigin() {
  return startedTestGitOrigin !== null;
}

export function getTestGitOrigin() {
  if (startedTestGitOrigin !== null) return startedTestGitOrigin;
  const holder = mkdtempSync(join(tmpdir(), 'tiller-origin-ready-'));
  const readyFile = join(holder, 'ready.json');
  const child = spawn(process.execPath, [gitOriginServerPath, '--ready-file', readyFile], {
    stdio: ['ignore', 'ignore', 'inherit'],
    windowsHide: true,
  });
  let exited = null;
  child.once('exit', code => { exited = code ?? 1; });
  child.unref();
  const deadline = Date.now() + 20_000;
  try {
    while (Date.now() < deadline) {
      if (existsSync(readyFile)) {
        const raw = readFileSync(readyFile, 'utf8').trim();
        if (raw) {
          startedTestGitOrigin = JSON.parse(raw).origin;
          gitOriginChild = child;
          process.once('exit', () => {
            if (gitOriginChild) {
              try { gitOriginChild.kill('SIGTERM'); } catch { /* ignore */ }
              gitOriginChild = null;
            }
          });
          return startedTestGitOrigin;
        }
      }
      if (exited !== null) throw new Error(`test git origin exited: ${exited}`);
      Atomics.wait(sleepView, 0, 0, 15);
    }
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    throw new Error('timed out waiting for test git origin server');
  } finally {
    rmSync(holder, { recursive: true, force: true });
  }
}

let cliBridge = null;

function ensureCliBridge() {
  if (cliBridge) return cliBridge;
  const sab = new SharedArrayBuffer(4);
  const signal = new Int32Array(sab);
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(cliBridgePath, {
    execArgv: [],
    workerData: { sab, port: port2 },
    transferList: [port2],
  });
  let workerFailure = null;
  const wakeOnFailure = reason => {
    workerFailure = reason;
    Atomics.store(signal, 0, -1);
    Atomics.notify(signal, 0, 1);
  };
  worker.on('error', error => wakeOnFailure(error instanceof Error ? error.stack || error.message : String(error)));
  worker.on('exit', code => {
    if (cliBridge && cliBridge.worker === worker) {
      cliBridge = null;
      wakeOnFailure(`cli bridge worker exited (${code})`);
    }
  });
  worker.unref();
  port1.unref();
  const teardown = () => {
    if (!cliBridge) return;
    const current = cliBridge;
    cliBridge = null;
    try { current.port.close(); } catch { /* ignore */ }
    try { current.worker.terminate(); } catch { /* ignore */ }
  };
  process.once('exit', teardown);
  cliBridge = { signal, port: port1, worker, teardown, getFailure: () => workerFailure };
  return cliBridge;
}

export function runCliPersistent(cwd, args, env) {
  const bridge = ensureCliBridge();
  Atomics.store(bridge.signal, 0, 0);
  bridge.port.postMessage({ cwd, args, env });
  const waited = Atomics.wait(bridge.signal, 0, 0, 120_000);
  if (waited === 'timed-out') {
    bridge.teardown();
    return { status: 1, signal: 'SIGTERM', stdout: '', stderr: 'cli bridge timed out' };
  }
  if (Atomics.load(bridge.signal, 0) < 0) {
    return { status: 1, signal: null, stdout: '', stderr: bridge.getFailure() || 'cli bridge failed' };
  }
  const received = receiveMessageOnPort(bridge.port);
  return received?.message ?? { status: 1, signal: null, stdout: '', stderr: 'cli bridge returned no response' };
}

let baseFixtureTemplate = null;
let initializedFixtureTemplate = null;

function registerTemplateCleanup(dir) {
  process.once('exit', () => {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  });
}

function getBaseFixtureTemplate() {
  if (baseFixtureTemplate && existsSync(baseFixtureTemplate)) return baseFixtureTemplate;
  const dir = mkdtempSync(join(tmpdir(), 'tiller-tpl-base-'));
  registerTemplateCleanup(dir);
  const initialized = spawnSync('git', ['init', '--quiet'], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(initialized.error && initialized.error.code !== 'EPERM' ? initialized.error : null);
  assert.equal(initialized.status, 0, initialized.stderr);
  const name = spawnSync('git', ['config', 'user.name', 'Tiller Test'], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(name.error);
  assert.equal(name.status, 0, name.stderr);
  const email = spawnSync('git', ['config', 'user.email', 'tiller@example.invalid'], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(email.error);
  assert.equal(email.status, 0, email.stderr);
  const committed = spawnSync('git', [
    '-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid',
    'commit', '--quiet', '--allow-empty', '-m', 'baseline',
  ], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(committed.error && committed.error.code !== 'EPERM' ? committed.error : null);
  assert.equal(committed.status, 0, committed.stderr);
  baseFixtureTemplate = dir;
  return dir;
}

export function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'tiller-cli-'));
  cpSync(getBaseFixtureTemplate(), root, { recursive: true, force: true });
  t.after(() => {
    const resolved = resolve(root);
    assert.equal(dirname(resolved), resolve(tmpdir()));
    assert.ok(resolved.startsWith(join(resolve(tmpdir()), 'tiller-cli-')));
    rmSync(resolved, { recursive: true, force: true });
  });
  return root;
}

function getInitializedFixtureTemplate() {
  if (initializedFixtureTemplate && existsSync(initializedFixtureTemplate)) return initializedFixtureTemplate;
  const dir = mkdtempSync(join(tmpdir(), 'tiller-tpl-init-'));
  registerTemplateCleanup(dir);
  cpSync(getBaseFixtureTemplate(), dir, { recursive: true, force: true });
  const initResult = cli(dir, 'init');
  assert.equal(initResult.status, 0, JSON.stringify(initResult.data));
  // Strip init worktree, branch, local sidecars and pending initBaseline so the cached
  // template contains zero cross-directory absolute paths and can be copied safely.
  const localDir = join(dir, '.tiller/local');
  if (existsSync(localDir)) {
    for (const entry of readdirSync(localDir)) {
      const worktree = join(localDir, entry, 'worktrees');
      if (existsSync(worktree)) {
        spawnSync('git', ['worktree', 'remove', '--force', worktree], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
      }
    }
    spawnSync('git', ['worktree', 'prune'], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
    rmSync(localDir, { recursive: true, force: true });
  }
  spawnSync('git', ['branch', '-D', 'chore/tiller-init'], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
  const metaPath = join(dir, '.tiller/project.json');
  if (existsSync(metaPath)) {
    const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
    if (meta.initBaseline) {
      delete meta.initBaseline;
      writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    }
  }
  initializedFixtureTemplate = dir;
  return dir;
}

export function initializedFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'tiller-cli-'));
  cpSync(getInitializedFixtureTemplate(), root, { recursive: true, force: true });
  t.after(() => {
    const resolved = resolve(root);
    assert.equal(dirname(resolved), resolve(tmpdir()));
    assert.ok(resolved.startsWith(join(resolve(tmpdir()), 'tiller-cli-')));
    rmSync(resolved, { recursive: true, force: true });
  });
  return root;
}

/** Read a project-relative file; `.tiller/task/<id>/...` resolves to the task worktree when present. */
export function read(root, relative) {
  const match = String(relative).match(/^\.tiller\/task\/([^/]+)\//u);
  const base = match ? taskRecordRoot(root, match[1]) : root;
  return readFileSync(join(base, relative), 'utf8');
}

export function put(root, path, content) {
  const target = resolve(root, path);
  const rel = relative(resolve(root), target);
  assert.ok(rel !== '..' && !rel.startsWith(`..${sep}`));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
  return target;
}

/** Prefer the task worktree checkout that owns `.tiller/task/<id>/task.md`. */
export function taskRecordRoot(root, id) {
  const worktree = join(root, '.tiller/local', id, 'worktrees');
  if (existsSync(join(worktree, '.tiller/task', id, 'task.md'))) return worktree;
  const management = join(root, '.tiller/local', id, 'worktrees', 'management');
  if (existsSync(join(management, '.tiller/task', id, 'task.md'))) return management;
  return root;
}

/** Absolute path to a file under the task record checkout. */
export function taskFile(root, id, name = 'task.md') {
  return join(taskRecordRoot(root, id), '.tiller/task', id, name);
}

function replaceTaskSection(content, title, body) {
  const lines = content.split('\n');
  const start = lines.findIndex(line => line.trim() === `### ${title}`);
  if (start < 0) return content;
  let end = start + 1;
  while (end < lines.length && !/^#{2,3}\s+/u.test(lines[end])) end++;
  while (end > start + 1 && !lines[end - 1].trim()) end--;
  return [...lines.slice(0, start + 1), '', body, '', ...lines.slice(end)].join('\n');
}

export function completeRequirement(root, id) {
  const checkout = taskRecordRoot(root, id);
  const relative = `.tiller/task/${id}/task.md`;
  let content = readFileSync(join(checkout, relative), 'utf8');
  content = replaceTaskSection(content, '使用场景', '主要用户需要当前行为可靠。');
  content = replaceTaskSection(content, '业务范围', [
    '- 做：实现确认的验收条件。', '- 不做：范围外变更。', '- 假设与待确认：无。',
  ].join('\n'));
  content = replaceTaskSection(content, '关键行为', '验收条件描述的行为可观察。');
  content = replaceTaskSection(content, '异常与边界', '失败时返回明确结果，不破坏既有行为。');
  writeFileSync(join(checkout, relative), content);
}

export function completeDesign(root, id) {
  const checkout = taskRecordRoot(root, id);
  const relative = `.tiller/task/${id}/task.md`;
  let content = readFileSync(join(checkout, relative), 'utf8');
  content = replaceTaskSection(content, '方案', '沿用现有命令边界实现本次行为。');
  content = replaceTaskSection(content, '失败处理', '失败时返回明确结果并保留原记录。');
  content = replaceTaskSection(content, '取舍', '不新增并行入口，保持现有接口。');
  content = replaceTaskSection(content, '影响与风险', '影响限于本任务范围，按现有测试复核。');
  content = replaceTaskSection(content, '验证入口', '运行引用本用例的具名测试。');
  writeFileSync(join(checkout, relative), content);
}

export function confirmTask(root, id, gate, ...args) {
  const extra = [...args];
  const checkout = taskRecordRoot(root, id);
  const statePath = join(checkout, `.tiller/task/${id}/state.json`);
  const docPath = join(checkout, `.tiller/task/${id}/task.md`);
  let state = null;
  try { state = JSON.parse(readFileSync(statePath, 'utf8')); } catch { /* ignore */ }
  const codeTask = state && ['feature', 'bugfix', 'improvement', 'migration'].includes(state.type);
  if (gate === 'requirements') {
    completeRequirement(root, id);
    if (codeTask && !extra.includes('--no-spec-change') && !state.requirementFile && !state.specSync?.requirements) {
      let doc = '';
      try { doc = readFileSync(docPath, 'utf8'); } catch { /* ignore */ }
      if (!/(?:需求来源|需求引用|引用\s*specs|specs\s*引用)\s*[:：]?[^\n]*\.tiller\/specs\//u.test(doc)) {
        extra.push('--no-spec-change', '--spec-reason', '测试夹具不涉及全局需求规格变更');
      }
    }
  }
  if (gate === 'design') {
    completeDesign(root, id);
    if (codeTask && state.size === 'standard' && !extra.includes('--no-design-sync') && !state.specSync?.design) {
      extra.push('--no-design-sync', '--design-reason', '测试夹具不涉及模块主设计变更');
    }
  }
  return cli(root, 'confirm', id, gate, ...extra);
}

function hasRepositoryAncestor(pathname) {
  let current = resolve(pathname);
  while (true) {
    if (existsSync(join(current, '.git')) || existsSync(join(current, 'HEAD'))) return true;
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

// Some CI sandboxes mark the system temp root as a repository. Keep tests that
// exercise non-repository behavior isolated without weakening that check.
export function repositoryFreeFixture(t) {
  const candidates = process.platform === 'win32' ? [tmpdir()] : ['/dev/shm', tmpdir()];
  const base = candidates.find(pathname => existsSync(pathname) && !hasRepositoryAncestor(pathname));
  if (!base) {
    t.skip('No temporary directory without a repository ancestor is available.');
    return null;
  }
  const root = mkdtempSync(join(base, 'tiller-clean-'));
  t.after(() => rmSync(resolve(root), { recursive: true, force: true }));
  return root;
}

// Capture directly so the fixture works on hosts without a POSIX shell.
export function spawnCaptured(command, args, options = {}) {
  const { env, input, ...rest } = options;
  return spawnSync(command, args, {
    ...rest,
    encoding: 'utf8',
    ...(input === undefined ? {} : { input }),
    env: { ...process.env, ...env },
    windowsHide: true,
  });
}

const FIXTURE_SYNC_PATHS = ['.tiller/cases', '.tiller/specs', 'test', 'src', 'docs', 'resources', 'scripts', 'repositories'];

function makeFixtureCopyWritable(pathname) {
  if (!existsSync(pathname)) return;
  const stat = lstatSync(pathname);
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    if ((stat.mode & 0o200) === 0) chmodSync(pathname, stat.mode | 0o200);
    for (const entry of readdirSync(pathname)) makeFixtureCopyWritable(join(pathname, entry));
  } else if ((stat.mode & 0o200) === 0) {
    chmodSync(pathname, stat.mode | 0o200);
  }
}

function syncFixturePaths(fromRoot, toRoot) {
  for (const rel of FIXTURE_SYNC_PATHS) {
    const from = join(fromRoot, rel);
    if (!existsSync(from)) continue;
    const to = join(toRoot, rel);
    mkdirSync(dirname(to), { recursive: true });
    // Nested git repositories contain read-only pack/object files; only those need chmod before overlay.
    if (rel === 'repositories') makeFixtureCopyWritable(to);
    cpSync(from, to, { recursive: true, force: true });
  }
}

function taskIdFromArgs(args) {
  const indexed = new Set(['confirm', 'verify', 'check', 'accept', 'pr', 'resume', 'close', 'reopen', 'merge', 'review', 'release', 'attach']);
  if (indexed.has(args[0]) && args[1] && !args[1].startsWith('-')) return args[1];
  if (args[0] === 'case' && args[1] === 'add' && args[2] && !args[2].startsWith('-')) return args[2];
  if (args[0] === 'case' && args[1] === 'verify' && args[2] && !args[2].startsWith('-')) return args[2];
  return null;
}

function commitFixtureTree(root) {
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  if (status.status !== 0 || !status.stdout.trim()) return;
  const paths = [];
  for (const line of status.stdout.split('\n')) {
    if (!line.trim()) continue;
    const rel = line.slice(3).trim().replace(/^.* -> /u, '');
    if (!rel.startsWith('.tiller/')) continue;
    if (rel.startsWith('.tiller/local/') || rel.startsWith('.tiller/task/')) continue;
    paths.push(rel);
  }
  if (!paths.length) return;
  const add = spawnSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid', 'add', '--', ...paths], {
    cwd: root, encoding: 'utf8', timeout: 20_000,
  });
  assert.ifError(add.error && add.error.code !== 'EPERM' ? add.error : null);
  assert.equal(add.status, 0, add.stderr);
  const commit = spawnSync('git', [
    '-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid',
    'commit', '--quiet', '-m', 'chore: 测试夹具基线',
  ], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(commit.error && commit.error.code !== 'EPERM' ? commit.error : null);
  assert.equal(commit.status, 0, commit.stderr);
}

export function cli(root, ...args) {
  if (args[0] === 'start') commitFixtureTree(root);
  const effectiveArgs = args[0] === 'start' && !args.includes('--skip-init-gate')
    ? [args[0], '--skip-init-gate', ...args.slice(1)]
    : args;
  const id = args[0] === 'start' ? null : taskIdFromArgs(args);
  const primary = id ? fixturePrimary(root, id) : null;
  const checkout = primary ? taskRecordRoot(primary, id) : null;
  const mirrorFixtures = Boolean(id && primary && resolve(root) === resolve(primary) && checkout !== primary);
  if (mirrorFixtures) syncFixturePaths(primary, checkout);
  let addedOrigin = false;
  if (args[0] === 'init') {
    const origin = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', timeout: 20_000 });
    if (origin.status !== 0) {
      const added = spawnSync('git', ['remote', 'add', 'origin', `${getTestGitOrigin()}/owner/repo.git`], {
        cwd: root, encoding: 'utf8', timeout: 20_000,
      });
      assert.ifError(added.error);
      assert.equal(added.status, 0, added.stderr);
      addedOrigin = true;
    }
  }
  const extraEnv = addedOrigin ? { GITHUB_TOKEN: 'test-token', GH_TOKEN: '', GITLAB_TOKEN: 'test-token', GL_TOKEN: '' } : {};
  let result;
  try {
    if (process.env.TILLER_TEST_SUBPROCESS_CLI === '1' || !existsSync(root)) {
      result = spawnCaptured(process.execPath, [cliPath, ...effectiveArgs, '--json'], {
        cwd: root, encoding: 'utf8', timeout: 120_000,
        ...(addedOrigin ? { env: extraEnv } : {}),
      });
    } else {
      result = runCliPersistent(root, [...effectiveArgs, '--json'], { ...process.env, ...extraEnv });
    }
  } finally {
    if (addedOrigin) spawnSync('git', ['remote', 'remove', 'origin'], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  }
  assert.ifError(result.error && result.error.code !== 'EPERM' ? result.error : null);
  assert.equal(result.signal, null, result.stderr);
  let data;
  try { data = JSON.parse(result.stdout); }
  catch { assert.fail(`Expected JSON output: ${result.stdout}\n${result.stderr}`); }
  if (mirrorFixtures) syncFixturePaths(checkout, primary);
  if (result.status === 0 && args[0] === 'init' && data.initBaseline) settleInitBaseline(root, data);
  return { ...result, data };
}

function fixturePrimary(root, id) {
  let current = resolve(root);
  while (true) {
    if (existsSync(join(current, '.tiller/local', id, 'worktrees'))) return current;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export function settleInitBaseline(root, result) {
  const baseline = result.initBaseline;
  if (!baseline) return result;
  const commit = baseline.head || baseline.commit;
  const checkout = spawnSync('git', [
    '-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid',
    'checkout', commit, '--', '.',
  ], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(checkout.error && checkout.error.code !== 'EPERM' ? checkout.error : null);
  assert.equal(checkout.status, 0, checkout.stderr);
  const unstage = spawnSync('git', [
    '-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid',
    'reset', '--mixed', '--quiet', 'HEAD', '--', '.',
  ], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  assert.ifError(unstage.error && unstage.error.code !== 'EPERM' ? unstage.error : null);
  assert.equal(unstage.status, 0, unstage.stderr);
  return result;
}

export async function initializeWithTestEnvironment(options) {
  const root = resolve(options.root);
  const repository = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  let addedOrigin = false;
  const saved = Object.fromEntries(['GITHUB_TOKEN', 'GH_TOKEN', 'GITLAB_TOKEN', 'GL_TOKEN'].map(name => [name, process.env[name]]));
  try {
    if (repository.status === 0 && repository.stdout.trim() === 'true') {
      const origin = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', timeout: 20_000 });
      if (origin.status !== 0) {
        const added = spawnSync('git', ['remote', 'add', 'origin', `${getTestGitOrigin()}/owner/repo.git`], {
          cwd: root, encoding: 'utf8', timeout: 20_000,
        });
        assert.ifError(added.error);
        assert.equal(added.status, 0, added.stderr);
        addedOrigin = true;
      }
    }
    process.env.GITHUB_TOKEN = 'test-token';
    process.env.GH_TOKEN = '';
    process.env.GITLAB_TOKEN = 'test-token';
    process.env.GL_TOKEN = '';
    return await initializeCore(options);
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (addedOrigin) spawnSync('git', ['remote', 'remove', 'origin'], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  }
}

export async function initializeSettled(options) {
  const result = await initializeWithTestEnvironment(options);
  if (result.initBaseline) settleInitBaseline(result.root ?? options.root, result);
  return result;
}

/** Sync fixture paths into task worktrees, then commit primary + each worktree. */
export function commitFixtures(root, message = 'test: 夹具提交') {
  const checkouts = [root];
  const local = join(root, '.tiller/local');
  if (existsSync(local)) {
    for (const id of readdirSync(local)) {
      const worktree = join(local, id, 'worktrees');
      if (!existsSync(worktree)) continue;
      syncFixturePaths(root, worktree);
      checkouts.push(worktree);
    }
  }
  for (const cwd of checkouts) {
    const status = spawnSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8', timeout: 20_000 });
    if (status.status !== 0) continue;
    const add = spawnSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid', 'add', '-A'], {
      cwd, encoding: 'utf8', timeout: 20_000,
    });
    assert.ifError(add.error && add.error.code !== 'EPERM' ? add.error : null);
    assert.equal(add.status, 0, add.stderr);
    const committed = spawnSync('git', ['-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid',
      'commit', '--quiet', '--allow-empty', '-m', message], { cwd, encoding: 'utf8', timeout: 20_000 });
    assert.ifError(committed.error && committed.error.code !== 'EPERM' ? committed.error : null);
    assert.equal(committed.status, 0, committed.stderr);
  }
}

export function success(result) {
  assert.equal(result.status, 0, JSON.stringify(result.data));
  assert.equal(result.data.ok, true);
  return result.data;
}

export function failure(result) {
  assert.notEqual(result.status, 0, JSON.stringify(result.data));
  assert.equal(result.data.ok, false);
  if (result.data.error) {
    assert.equal(typeof result.data.error.code, 'string');
    assert.ok(result.data.error.message);
  } else {
    assert.ok(Array.isArray(result.data.issues) && result.data.issues.length > 0,
      'a failed readiness check must explain its issues');
  }
  return result.data;
}

// Runtime transaction journals may change; shared project content must not.
export function snapshot(root) {
  const files = {};
  function visit(dir, prefix = '') {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const name = prefix ? `${prefix}/${item.name}` : item.name;
      if (name === '.tiller/local' || item.isSymbolicLink()) continue;
      const path = join(dir, item.name);
      if (item.isDirectory()) visit(path, name);
      else files[name] = readFileSync(path).toString('base64');
    }
  }
  visit(root);
  return files;
}

export function gitRepository(root, name, separateGitDir) {
  const path = join(root, name);
  mkdirSync(path, { recursive: true });
  const args = ['init', '--quiet'];
  if (separateGitDir) args.push('--separate-git-dir', separateGitDir);
  args.push(path);
  const result = spawnSync('git', args, { encoding: 'utf8', timeout: 20_000 });
  assert.ifError(result.error && result.error.code !== 'EPERM' ? result.error : null);
  assert.equal(result.status, 0, result.stderr);
  const committed = spawnSync('git', [
    '-C', path, '-c', 'user.name=Tiller Test', '-c', 'user.email=tiller@example.invalid',
    'commit', '--quiet', '--allow-empty', '-m', 'baseline',
  ], { encoding: 'utf8', timeout: 20_000 });
  assert.ifError(committed.error && committed.error.code !== 'EPERM' ? committed.error : null);
  assert.equal(committed.status, 0, committed.stderr);
  return path;
}
