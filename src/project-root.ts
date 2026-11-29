import { access, lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { runGit } from './git.js';
import { validateTaskId } from './task-id.js';
import { taskManagementWorktreePath, taskWorktreePaths } from './task-worktrees.js';

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function gitStdout(cwd: string, args: string[]): Promise<string | null> {
  const result = await runGit(cwd, args, { maxBuffer: 4 * 1024 * 1024 });
  return result.ok ? result.stdout : null;
}

async function projectCandidate(start: string): Promise<string | null> {
  let current = path.resolve(start);
  while (true) {
    if (await exists(path.join(current, '.tiller/project.json'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

async function resolvedPath(target: string): Promise<string> {
  try { return await realpath(target); }
  catch { return path.resolve(target); }
}

function isWithin(target: string, parent: string): boolean {
  const relative = path.relative(parent, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function hasTaskRecord(root: string, id: string): Promise<boolean> {
  return await exists(path.join(root, '.tiller/task', id, 'state.json'))
    || await exists(path.join(root, '.tiller/task', id, 'task.md'));
}

function taskWorktreeContainers(primary: string, id: string): string[] {
  return [path.join(primary, '.tiller/local', id, 'worktrees')];
}

async function relatedTaskWorktree(input: string, primary: string, id: string): Promise<string | null> {
  const starts = [...new Set([path.resolve(input), await projectCandidate(input)].filter((value): value is string => Boolean(value)))];
  const worktrees = await taskWorktreePaths(primary, id);
  const resolvedWorktrees = await Promise.all(worktrees.map(resolvedPath));
  for (const start of starts) {
    const candidate = await resolvedPath(start);
    const matching = resolvedWorktrees.filter(worktree => isWithin(candidate, worktree));
    if (matching.length) {
      for (const worktree of matching) {
        if (await exists(path.join(worktree, '.tiller/project.json')) && await hasTaskRecord(worktree, id)) return worktree;
      }
      for (const worktree of matching) if (await exists(path.join(worktree, '.tiller/project.json'))) return worktree;
      for (const worktree of resolvedWorktrees) {
        if (await exists(path.join(worktree, '.tiller/project.json'))) return worktree;
      }
      for (const worktree of matching) if (await hasTaskRecord(worktree, id)) return worktree;
      return matching[0]!;
    }
    for (const container of taskWorktreeContainers(primary, id)) {
      const resolvedContainer = await resolvedPath(container);
      if (!isWithin(candidate, resolvedContainer)) continue;
      if (await exists(path.join(candidate, '.tiller/project.json'))) return candidate;
      for (const worktree of resolvedWorktrees) {
        if (isWithin(worktree, resolvedContainer) && await exists(path.join(worktree, '.tiller/project.json'))) return worktree;
      }
      const management = path.join(resolvedContainer, 'management');
      if (await exists(path.join(management, '.tiller/project.json'))) return resolvedPath(management);
      return candidate;
    }
  }
  return null;
}

function worktreeRoots(output: string | null): string[] {
  if (!output) return [];
  return output.split(/\r?\n/u)
    .filter(line => line.startsWith('worktree '))
    .map(line => line.slice('worktree '.length).trim())
    .filter(Boolean);
}

function isOutsideLocal(target: string): boolean {
  return !target.split(path.sep).join('/').includes('/.tiller/local/');
}

async function resolvePrimaryFromGitEntry(candidate: string): Promise<string | null> {
  const dotGit = path.join(candidate, '.git');
  let stat;
  try { stat = await lstat(dotGit); }
  catch { return null; }

  if (stat.isDirectory()) {
    if (isOutsideLocal(candidate) && await exists(path.join(candidate, '.tiller/project.json'))) {
      return resolvedPath(candidate);
    }
    return null;
  }

  if (stat.isFile()) {
    let raw: string;
    try { raw = await readFile(dotGit, 'utf8'); }
    catch { return null; }
    const match = /^gitdir:\s*(.+)$/mu.exec(raw.trim());
    if (!match) return null;
    const gitdir = path.resolve(candidate, match[1]!.trim());
    const worktreesDir = path.dirname(gitdir);
    const dotGitDir = path.dirname(worktreesDir);
    if (path.basename(worktreesDir) !== 'worktrees' || path.basename(dotGitDir) !== '.git') return null;
    const primary = path.dirname(dotGitDir);
    if (isOutsideLocal(primary) && await exists(path.join(primary, '.tiller/project.json'))) {
      return resolvedPath(primary);
    }
  }
  return null;
}

/** Resolve a command started from a task worktree back to the main project checkout. */
export async function resolveProjectRoot(input: string): Promise<string> {
  const candidate = await projectCandidate(input) ?? path.resolve(input);
  const fastPrimary = await resolvePrimaryFromGitEntry(candidate);
  if (fastPrimary !== null) return fastPrimary;

  const top = (await gitStdout(candidate, ['rev-parse', '--show-toplevel']))?.trim() || candidate;
  const roots = worktreeRoots(await gitStdout(top, ['worktree', 'list', '--porcelain']));
  const verified: string[] = [];
  for (const root of roots) {
    if (await exists(path.join(root, '.tiller/project.json'))) verified.push(root);
  }
  // After worktree-only init, primary has no META; prefer the git toplevel over an init worktree.
  const main = verified.find(isOutsideLocal)
    ?? (isOutsideLocal(top) ? top : null)
    ?? (isOutsideLocal(path.resolve(candidate)) ? path.resolve(candidate) : null)
    ?? verified[0]
    ?? candidate;
  return resolvedPath(main);
}

export interface TaskCheckout {
  /** Main checkout used for push, platform API, branch and worktree cleanup. */
  primary: string;
  /** Checkout containing this task's record, preferring the current related checkout. */
  taskRoot: string;
}

/** Resolve delivery commands to the main checkout while reading the task from its actual checkout. */
export async function resolveTaskCheckout(input: string, id: string): Promise<TaskCheckout> {
  validateTaskId(id);
  const primary = await resolveProjectRoot(input);
  const related = await relatedTaskWorktree(input, primary, id);
  if (related) return { primary, taskRoot: related };
  const candidate = await projectCandidate(input);
  if (candidate && await hasTaskRecord(candidate, id)) {
    return { primary, taskRoot: await resolvedPath(candidate) };
  }
  if (await hasTaskRecord(primary, id)) return { primary, taskRoot: primary };
  // start writes records only into the management task worktree; resolve from primary via sidecar.
  const management = await taskManagementWorktreePath(primary, id);
  if (management && await hasTaskRecord(management, id)) {
    return { primary, taskRoot: await resolvedPath(management) };
  }
  return { primary, taskRoot: primary };
}
