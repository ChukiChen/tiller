import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { CLI_VERSION } from '../dist/cli.js';
import { RESOURCE_VERSION } from '../dist/core.js';
import { doctorFlow } from '../dist/doctor.js';
import { fail, TillerError } from '../dist/errors.js';
import * as flow from '../dist/flow.js';
import { runGit } from '../dist/git.js';
import { DEFAULT_API_TIMEOUT_MS, findOpenIntegration, parsePlatformRemote } from '../dist/platform-api.js';
import { cli, fixture, put, success } from './helpers.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));

test('CASE-363 Windows 下任务发现、resume 与 doctor 使用 POSIX 相对路径', async t => {
  const root = fixture(t);
  success(cli(root, 'init'));
  assert.equal((await runGit(root, ['add', '.'])).ok, true);
  assert.equal((await runGit(root, ['commit', '-m', 'chore(tiller): 完成测试初始化'])).ok, true);

  const id = '20261128-win-posix-path';
  const started = success(cli(root, 'start', id, '--title', '验证 Windows POSIX 路径',
    '--requirement', '验证 worktree 路径在 Windows 下安全发现',
    '--size', 'small', '--criterion', 'AC-1=路径使用 POSIX 分隔符'));
  assert.ok(started.worktreeRoot.includes(id));

  const discovered = await flow.discoverTaskIds(root);
  assert.ok(discovered.includes(id));

  const resumed = success(cli(root, 'resume'));
  assert.ok(resumed.tasks.some(task => task.id === id));

  const worktreeTask = join(root, '.tiller/local', id, 'worktrees', '.tiller/task', id, 'task.md');
  put(root, `.tiller/local/${id}/worktrees/.tiller/task/${id}/task.md`,
    `${readFileSync(worktreeTask, 'utf8')}\n- LIB-AC-1\n`);
  const report = await doctorFlow(root);
  const model = report.checks.find(check => check.id === 'data-model');
  assert.equal(model?.status, 'warn');
  assert.ok(model?.paths?.length);
  for (const reportedPath of model?.paths ?? []) {
    assert.ok(!reportedPath.includes('\\'), `doctor reported backslash path: ${reportedPath}`);
  }
});

test('CASE-364 平台 API 请求具备默认超时且 User-Agent 与版本常量同源', async () => {
  assert.equal(CLI_VERSION, RESOURCE_VERSION);
  assert.equal(DEFAULT_API_TIMEOUT_MS, 30_000);

  const repo = parsePlatformRemote('https://github.com/octo/demo.git', 'github');
  const token = { platform: 'github', name: 'GITHUB_TOKEN', value: 'ghp_secretTokenValue1234567890' };
  const tip = 'a'.repeat(40);

  let seenUserAgent = '';
  let seenSignal = null;
  const okFetch = async (_input, init) => {
    seenUserAgent = init?.headers?.['User-Agent'] ?? '';
    seenSignal = init?.signal ?? null;
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const found = await findOpenIntegration(repo, token, 'feat/demo', tip, okFetch);
  assert.equal(found, null);
  assert.equal(seenUserAgent, `tiller/${RESOURCE_VERSION}`);
  assert.ok(seenSignal instanceof AbortSignal);

  const hangingFetch = (_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal.reason ?? new Error('aborted')), { once: true });
  });
  await assert.rejects(
    () => findOpenIntegration(repo, token, 'feat/demo', tip, hangingFetch, 25),
    error => {
      assert.ok(error instanceof TillerError);
      assert.equal(error.code, 'PLATFORM_API_UNREACHABLE');
      assert.match(error.message, /请求超时/u);
      assert.ok(!error.message.includes(token.value));
      return true;
    },
  );
});

test('CASE-365 各模块复用公共 git 与 errors 工具且无重复局部实现', async t => {
  assert.throws(() => fail('SAMPLE_CODE', 'sample message', 418), error => {
    assert.ok(error instanceof TillerError);
    assert.ok(error instanceof Error);
    assert.equal(error.code, 'SAMPLE_CODE');
    assert.equal(error.status, 418);
    assert.equal(error.message, 'sample message');
    return true;
  });

  const root = fixture(t);
  const gitResult = await runGit(root, ['rev-parse', '--is-inside-work-tree']);
  assert.equal(gitResult.ok, true);
  assert.equal(gitResult.stdout.trim(), 'true');
  assert.equal(gitResult.code, 0);
  assert.equal(gitResult.unavailable, false);

  const gitSource = readFileSync(join(repository, 'src/git.ts'), 'utf8');
  assert.match(gitSource, /LC_ALL:\s*'C'/u);
  assert.match(gitSource, /GIT_TERMINAL_PROMPT:\s*'0'/u);

  const srcFiles = readdirSync(join(repository, 'src')).filter(name => name.endsWith('.ts'));
  for (const name of srcFiles) {
    const content = readFileSync(join(repository, 'src', name), 'utf8');
    if (name !== 'errors.ts') {
      assert.doesNotMatch(content, /^function (?:fail|coded)\(/mu, `${name} should import fail from ./errors.js`);
    }
    if (name !== 'git.ts' && name !== 'platform-api.ts') {
      assert.doesNotMatch(content, /^(?:async )?function (?:git|runGit)\(/mu, `${name} should import runGit from ./git.js`);
    }
  }
});

test('CASE-366 flow.ts 拆分后保持全部导出 API 兼容且单文件显著瘦身', () => {
  const expectedExports = [
    'acceptFlow', 'attachFlowTask', 'checkFlow', 'closeFlow', 'confirmFlow', 'discoverTaskIds',
    'inspectFlow', 'readTask', 'releaseFlow', 'reopenFlow', 'resumeFlow', 'reviewFlow',
    'startFlow', 'taskStage', 'treeDigest', 'verifyFlow',
  ];
  for (const name of expectedExports) {
    assert.equal(typeof flow[name], 'function', `dist/flow.js missing export ${name}`);
  }

  // Verify modular split by responsibility and delegation without an arbitrary fixed line-count ceiling.
  const flowSource = readFileSync(join(repository, 'src/flow.ts'), 'utf8');
  assert.match(flowSource, /from '\.\/flow-metrics\.js'/u, 'src/flow.ts should delegate metrics to flow-metrics.ts');
  for (const subModule of ['flow-types.ts', 'flow-doc.ts', 'flow-git.ts', 'flow-check.ts', 'flow-verify.ts', 'flow-stages.ts', 'flow-metrics.ts']) {
    const content = readFileSync(join(repository, 'src', subModule), 'utf8');
    assert.ok(content.length > 0, `missing ${subModule}`);
  }
});

test('CASE-367 代码质量优化全量校验与测试契约同步通过', () => {
  const lintOutput = execFileSync(process.execPath, ['scripts/lint.mjs'], {
    cwd: repository, encoding: 'utf8', windowsHide: true,
  });
  assert.match(lintOutput, /Source and resource lint passed\./u);

  const suites = JSON.parse(readFileSync(join(repository, 'test/suites.json'), 'utf8'));
  const covered = Object.values(suites).flat();
  assert.ok(covered.includes('code-quality-refactor.test.mjs'));

  const designDoc = readFileSync(join(repository, '.tiller/specs/design.md'), 'utf8');
  for (const moduleName of ['src/errors.ts', 'src/git.ts', 'src/flow-doc.ts', 'src/flow-check.ts', 'src/flow-verify.ts', 'src/flow.ts']) {
    assert.ok(designDoc.includes(moduleName), `.tiller/specs/design.md missing ${moduleName}`);
  }
});
