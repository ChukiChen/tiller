import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface GitCommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
  unavailable: boolean;
}

export interface GitBytesResult {
  ok: boolean;
  stdout: Buffer;
  stderr: string;
  code: number | null;
  unavailable: boolean;
}

export interface GitRunOptions {
  maxBuffer?: number;
  env?: NodeJS.ProcessEnv;
  timeout?: number;
}

export interface GitIdentity {
  unavailable: boolean;
  name: string;
  email: string;
}

export interface GitCommandObserver {
  onStart?: (args: readonly string[], cwd: string) => void;
  onEnd?: (args: readonly string[], cwd: string) => void;
}

let activeObserver: GitCommandObserver | null = null;

/** Test-only hook to count and verify strictly serial Git command execution. */
export function setGitCommandObserver(observer: GitCommandObserver | null): void {
  activeObserver = observer;
}

function gitEnv(options: GitRunOptions): NodeJS.ProcessEnv {
  return { ...(options.env ?? process.env), LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' };
}

export async function runGit(cwd: string, args: string[], options: GitRunOptions = {}): Promise<GitCommandResult> {
  activeObserver?.onStart?.(args, cwd);
  try {
    const result = await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: options.maxBuffer ?? 16 * 1024 * 1024,
      env: gitEnv(options),
      ...(options.timeout === undefined ? {} : { timeout: options.timeout, killSignal: 'SIGTERM' as const }),
    });
    return { ok: true, stdout: result.stdout, stderr: result.stderr, code: 0, unavailable: false };
  } catch (error) {
    const item = error as { stdout?: string; stderr?: string; code?: string | number | null };
    return {
      ok: false,
      stdout: item.stdout ?? '',
      stderr: item.stderr ?? (error as Error).message,
      code: typeof item.code === 'number' ? item.code : null,
      unavailable: item.code === 'ENOENT',
    };
  } finally {
    activeObserver?.onEnd?.(args, cwd);
  }
}

export async function runGitBytes(cwd: string, args: string[], options: GitRunOptions = {}): Promise<GitBytesResult> {
  activeObserver?.onStart?.(args, cwd);
  try {
    const result = await execFileAsync('git', args, {
      cwd,
      encoding: 'buffer',
      windowsHide: true,
      maxBuffer: options.maxBuffer ?? 64 * 1024 * 1024,
      env: gitEnv(options),
      ...(options.timeout === undefined ? {} : { timeout: options.timeout, killSignal: 'SIGTERM' as const }),
    }) as unknown as { stdout: Buffer; stderr: Buffer };
    return { ok: true, stdout: result.stdout, stderr: result.stderr.toString('utf8'), code: 0, unavailable: false };
  } catch (error) {
    const item = error as { stdout?: Buffer; stderr?: Buffer; code?: string | number | null };
    return {
      ok: false,
      stdout: item.stdout ?? Buffer.alloc(0),
      stderr: item.stderr?.toString('utf8') ?? (error as Error).message,
      code: typeof item.code === 'number' ? item.code : null,
      unavailable: item.code === 'ENOENT',
    };
  } finally {
    activeObserver?.onEnd?.(args, cwd);
  }
}

export async function runGitBytesWithInput(
  cwd: string,
  args: string[],
  input: string | Buffer,
  options: GitRunOptions = {},
): Promise<GitBytesResult> {
  activeObserver?.onStart?.(args, cwd);
  const maxBuffer = options.maxBuffer ?? 64 * 1024 * 1024;
  return await new Promise<GitBytesResult>(resolve => {
    const child = spawn('git', args, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: gitEnv(options),
    });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let overflowed = false;
    let settled = false;
    const finish = (result: GitBytesResult): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      activeObserver?.onEnd?.(args, cwd);
      resolve(result);
    };
    const timer = options.timeout === undefined
      ? null
      : setTimeout(() => { child.kill('SIGTERM'); }, options.timeout);

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxBuffer) {
        overflowed = true;
        child.kill('SIGTERM');
        return;
      }
      stdoutChunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => { stderrChunks.push(chunk); });
    child.stdin.on('error', () => { /* Ignore EPIPE if git exits early. */ });
    child.once('error', error => {
      const code = (error as NodeJS.ErrnoException).code;
      finish({
        ok: false,
        stdout: Buffer.concat(stdoutChunks),
        stderr: error.message,
        code: null,
        unavailable: code === 'ENOENT',
      });
    });
    child.once('close', code => {
      const stdout = Buffer.concat(stdoutChunks);
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (overflowed) {
        finish({ ok: false, stdout, stderr: stderr || 'stdout maxBuffer exceeded', code, unavailable: false });
        return;
      }
      finish({ ok: code === 0, stdout, stderr, code, unavailable: false });
    });
    child.stdin.end(input);
  });
}

export async function runGitWithInput(
  cwd: string,
  args: string[],
  input: string | Buffer,
  options: GitRunOptions = {},
): Promise<GitCommandResult> {
  const result = await runGitBytesWithInput(cwd, args, input, {
    ...options,
    maxBuffer: options.maxBuffer ?? 16 * 1024 * 1024,
  });
  return {
    ok: result.ok,
    stdout: result.stdout.toString('utf8'),
    stderr: result.stderr,
    code: result.code,
    unavailable: result.unavailable,
  };
}

/** Read git user.name and user.email in a single serial git invocation. */
export async function readGitIdentity(cwd: string): Promise<GitIdentity> {
  const result = await runGit(cwd, ['config', '--get-regexp', '^user\\.(name|email)$']);
  if (result.unavailable) return { unavailable: true, name: '', email: '' };
  let name = '';
  let email = '';
  if (result.ok) {
    for (const line of result.stdout.split(/\r?\n/u)) {
      if (!line) continue;
      const space = line.indexOf(' ');
      if (space < 0) continue;
      const key = line.slice(0, space).toLowerCase();
      const value = line.slice(space + 1).trim();
      if (key === 'user.name') name = value;
      else if (key === 'user.email') email = value;
    }
  }
  return { unavailable: false, name, email };
}
