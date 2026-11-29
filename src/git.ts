import { execFile } from 'node:child_process';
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

export async function runGit(cwd: string, args: string[], options: GitRunOptions = {}): Promise<GitCommandResult> {
  try {
    const result = await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: options.maxBuffer ?? 16 * 1024 * 1024,
      env: { ...(options.env ?? process.env), LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' },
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
  }
}

export async function runGitBytes(cwd: string, args: string[], options: GitRunOptions = {}): Promise<GitBytesResult> {
  try {
    const result = await execFileAsync('git', args, {
      cwd,
      encoding: 'buffer',
      windowsHide: true,
      maxBuffer: options.maxBuffer ?? 64 * 1024 * 1024,
      env: { ...(options.env ?? process.env), LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' },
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
  }
}
