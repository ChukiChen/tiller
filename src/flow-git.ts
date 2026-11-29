import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, readdir, readlink } from 'node:fs/promises';
import path from 'node:path';
import { parseCaseMarkdown, testBlocks, type GlobalCase } from './cases.js';
import { fail } from './errors.js';
import { assertSafePath, readTextIfExists } from './files.js';
import { readGitIdentity, runGit, runGitBytes, runGitBytesWithInput, runGitWithInput } from './git.js';
import { findMergedIntegration, platformToken, resolvePlatformRepository } from './platform-api.js';
import { taskBranchName } from './task-worktrees.js';
import type { ProjectMetadata } from './types.js';
import { excludedPath, inScope, sha, taskPath, taskRecordPath, taskStatePath, validCommit } from './flow-doc.js';
import { HISTORICAL_TASK_DIRECTORY, TASK_DIRECTORY, type FlowTask } from './flow-types.js';

export interface GitStatusSnapshot {
  ok: boolean;
  head: string | null;
  branch: string | null;
  trackedFromHead: string[];
  untracked: string[];
  worktreeDirty: Set<string>;
  worktreeDeleted: Set<string>;
  hashedWorktreeOids: Map<string, string>;
  attributesDirty: boolean;
}

export interface GitIndexEntry {
  mode: string;
  oid: string;
  stage: number;
  path: string;
}

export interface GitDiffNameStatusEntry {
  status: string;
  path: string;
  oldPath?: string;
}

export interface GitDiffNameStatus {
  ok: boolean;
  entries: GitDiffNameStatusEntry[];
  paths: string[];
}

export interface FlowGitSnapshot {
  root: string;
  base: string;
  endpoint?: string;
  taskId?: string;
  status?: GitStatusSnapshot;
  indexEntries?: GitIndexEntry[] | null;
  diffFromBase?: GitDiffNameStatus | null;
  commitChecked: Map<string, boolean>;
  blobs: Map<string, string | null>;
}

export function createFlowGitSnapshot(
  root: string,
  base: string,
  endpoint?: string,
  taskId?: string,
): FlowGitSnapshot {
  return {
    root,
    base,
    ...(endpoint ? { endpoint } : {}),
    ...(taskId ? { taskId } : {}),
    commitChecked: new Map(),
    blobs: new Map(),
  };
}

function nthSpace(value: string, count: number): number {
  let index = -1;
  for (let seen = 0; seen < count; seen += 1) {
    index = value.indexOf(' ', index + 1);
    if (index < 0) return -1;
  }
  return index;
}

function isGitAttributesPath(relative: string): boolean {
  return relative === '.gitattributes' || relative.endsWith('/.gitattributes');
}

interface DotMCandidate {
  path: string;
  headMode: string;
  worktreeMode: string;
  headOid: string;
  indexOid: string;
}

function parseStatusPorcelainV2(stdout: string): { snapshot: GitStatusSnapshot; dotM: DotMCandidate[] } {
  let currentHead: string | null = null;
  let branch: string | null = null;
  const trackedSet = new Set<string>();
  const untrackedSet = new Set<string>();
  const worktreeDirty = new Set<string>();
  const worktreeDeleted = new Set<string>();
  const dotM: DotMCandidate[] = [];
  let attributesDirty = false;

  const tokens = stdout.split('\0');
  for (let index = 0; index < tokens.length; index += 1) {
    const record = tokens[index];
    if (!record) continue;
    if (record.startsWith('# branch.oid ')) {
      const value = record.slice('# branch.oid '.length).trim();
      currentHead = /^[a-f0-9]{40,64}$/u.test(value) ? value : null;
      continue;
    }
    if (record.startsWith('# branch.head ')) {
      const value = record.slice('# branch.head '.length).trim();
      branch = value && value !== '(detached)' ? value : null;
      continue;
    }
    if (record.startsWith('# ')) continue;
    if (record.startsWith('? ')) {
      const relative = record.slice(2);
      if (!relative) continue;
      untrackedSet.add(relative);
      if (isGitAttributesPath(relative)) attributesDirty = true;
      continue;
    }
    if (record.startsWith('1 ')) {
      const sep = nthSpace(record, 8);
      if (sep < 0) continue;
      const fields = record.slice(0, sep).split(' ');
      const xy = fields[1] ?? '..';
      const headMode = fields[3] ?? '';
      const worktreeMode = fields[5] ?? '';
      const headOid = fields[6] ?? '';
      const indexOid = fields[7] ?? '';
      const relative = record.slice(sep + 1);
      if (!relative) continue;
      trackedSet.add(relative);
      const worktreeCode = xy[1] ?? '.';
      if (worktreeCode === 'D') worktreeDeleted.add(relative);
      else if (worktreeCode !== '.') {
        worktreeDirty.add(relative);
        if (xy === '.M' && headMode === worktreeMode && headOid && headOid === indexOid) {
          dotM.push({ path: relative, headMode, worktreeMode, headOid, indexOid });
        }
      }
      if (isGitAttributesPath(relative)) attributesDirty = true;
      continue;
    }
    if (record.startsWith('2 ')) {
      const sep = nthSpace(record, 9);
      const origPath = tokens[index + 1] ?? '';
      index += 1;
      if (sep < 0) continue;
      const xy = record.slice(2, 4);
      const relative = record.slice(sep + 1);
      if (relative) trackedSet.add(relative);
      if (origPath) trackedSet.add(origPath);
      const worktreeCode = xy[1] ?? '.';
      if (relative) {
        if (worktreeCode === 'D') worktreeDeleted.add(relative);
        else if (worktreeCode !== '.') worktreeDirty.add(relative);
      }
      if ((relative && isGitAttributesPath(relative)) || (origPath && isGitAttributesPath(origPath))) {
        attributesDirty = true;
      }
      continue;
    }
    if (record.startsWith('u ')) {
      const sep = nthSpace(record, 10);
      if (sep < 0) continue;
      const relative = record.slice(sep + 1);
      if (!relative) continue;
      trackedSet.add(relative);
      worktreeDirty.add(relative);
      if (isGitAttributesPath(relative)) attributesDirty = true;
    }
  }

  return {
    snapshot: {
      ok: true,
      head: currentHead,
      branch,
      trackedFromHead: [...trackedSet],
      untracked: [...untrackedSet],
      worktreeDirty,
      worktreeDeleted,
      hashedWorktreeOids: new Map(),
      attributesDirty,
    },
    dotM,
  };
}

export async function readGitStatus(
  root: string,
  options: { skipDotMVerify?: boolean; taskId?: string } = {},
): Promise<GitStatusSnapshot> {
  const result = await runGit(root, ['--no-optional-locks', 'status', '--porcelain=v2', '--branch', '-z', '-uall']);
  if (!result.ok) {
    return {
      ok: false,
      head: null,
      branch: null,
      trackedFromHead: [],
      untracked: [],
      worktreeDirty: new Set(),
      worktreeDeleted: new Set(),
      hashedWorktreeOids: new Map(),
      attributesDirty: false,
    };
  }
  const { snapshot, dotM } = parseStatusPorcelainV2(result.stdout);
  const verifyCandidates = options.skipDotMVerify
    ? []
    : dotM.filter(item => !taskRecordPath(item.path) && !(options.taskId && excludedPath(item.path, options.taskId)));
  if (verifyCandidates.length) {
    const hashed = await batchHashGitFiles(root, verifyCandidates.map(item => item.path));
    for (const [relative, oid] of hashed) snapshot.hashedWorktreeOids.set(relative, oid);
    const cleanByContent = new Set<string>();
    for (const item of verifyCandidates) {
      const oid = hashed.get(item.path);
      if (oid && oid === item.headOid) cleanByContent.add(item.path);
    }
    if (cleanByContent.size) {
      snapshot.trackedFromHead = snapshot.trackedFromHead.filter(relative => !cleanByContent.has(relative));
      for (const relative of cleanByContent) snapshot.worktreeDirty.delete(relative);
    }
  }
  return snapshot;
}

export async function snapshotStatus(snapshot: FlowGitSnapshot): Promise<GitStatusSnapshot> {
  if (!snapshot.status) {
    snapshot.status = await readGitStatus(snapshot.root, snapshot.taskId ? { taskId: snapshot.taskId } : {});
  }
  return snapshot.status;
}

function parseLsFilesStage(stdout: string): GitIndexEntry[] {
  const entries: GitIndexEntry[] = [];
  for (const record of stdout.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const parts = record.slice(0, tab).split(' ');
    const mode = parts[0] ?? '';
    const oid = parts[1] ?? '';
    const stage = Number(parts[2] ?? '0');
    const relative = record.slice(tab + 1);
    if (!mode || !oid || !relative) continue;
    entries.push({ mode, oid, stage, path: relative });
  }
  return entries;
}

export async function readGitIndexEntries(root: string, scope?: string[]): Promise<GitIndexEntry[] | null> {
  const args = scope?.length && !scope.includes('.')
    ? ['ls-files', '-s', '-z', '--', ...scope]
    : ['ls-files', '-s', '-z'];
  const result = await runGit(root, args);
  return result.ok ? parseLsFilesStage(result.stdout) : null;
}

export async function snapshotIndexEntries(snapshot: FlowGitSnapshot): Promise<GitIndexEntry[] | null> {
  if (snapshot.indexEntries === undefined) {
    snapshot.indexEntries = await readGitIndexEntries(snapshot.root);
  }
  return snapshot.indexEntries;
}

function parseDiffNameStatus(stdout: string): GitDiffNameStatus {
  const entries: GitDiffNameStatusEntry[] = [];
  const pathSet = new Set<string>();
  const tokens = stdout.split('\0');
  for (let index = 0; index < tokens.length; index += 1) {
    const status = tokens[index];
    if (!status) continue;
    if (status.startsWith('R') || status.startsWith('C')) {
      const oldPath = tokens[index + 1] ?? '';
      const newPath = tokens[index + 2] ?? '';
      index += 2;
      if (!newPath) continue;
      entries.push({ status, path: newPath, ...(oldPath ? { oldPath } : {}) });
      pathSet.add(newPath);
      continue;
    }
    const relative = tokens[index + 1] ?? '';
    index += 1;
    if (!relative) continue;
    entries.push({ status, path: relative });
    pathSet.add(relative);
  }
  return { ok: true, entries, paths: [...pathSet] };
}

export async function snapshotDiffFromBase(snapshot: FlowGitSnapshot): Promise<GitDiffNameStatus | null> {
  if (snapshot.diffFromBase !== undefined) return snapshot.diffFromBase;
  if (snapshot.base === 'no-git') {
    snapshot.diffFromBase = null;
    return null;
  }
  const args = ['diff', '--name-status', '-z', snapshot.base, ...(snapshot.endpoint ? [snapshot.endpoint] : []), '--'];
  const result = await runGit(snapshot.root, args);
  snapshot.diffFromBase = result.ok ? parseDiffNameStatus(result.stdout) : null;
  return snapshot.diffFromBase;
}

export async function snapshotCommitExists(snapshot: FlowGitSnapshot, commit: string): Promise<boolean> {
  const cached = snapshot.commitChecked.get(commit);
  if (cached !== undefined) return cached;
  const checked = await runGit(snapshot.root, ['cat-file', '-e', `${commit}^{commit}`]);
  snapshot.commitChecked.set(commit, checked.ok);
  return checked.ok;
}

function blobCacheKey(commit: string, relative: string): string {
  return `${commit}\0${relative}`;
}

async function readBlobsViaBatch(root: string, commit: string, relatives: string[]): Promise<Map<string, string | null>> {
  const results = new Map<string, string | null>();
  const unique = [...new Set(relatives)];
  if (!unique.length) return results;

  const batchable: string[] = [];
  const fallback: string[] = [];
  for (const relative of unique) {
    if (/[\r\n]/u.test(relative)) fallback.push(relative);
    else batchable.push(relative);
  }

  if (batchable.length) {
    const input = `${batchable.map(relative => `${commit}:${relative}`).join('\n')}\n`;
    const batch = await runGitBytesWithInput(root, ['cat-file', '--batch'], input);
    let parsedOk = batch.ok;
    const parsed = new Map<string, string | null>();
    if (parsedOk) {
      let offset = 0;
      const buffer = batch.stdout;
      for (const relative of batchable) {
        const newline = buffer.indexOf(0x0a, offset);
        if (newline < 0) { parsedOk = false; break; }
        const header = buffer.subarray(offset, newline).toString('utf8');
        offset = newline + 1;
        if (header.endsWith(' missing') || header.endsWith(' ambiguous')) {
          parsed.set(relative, null);
          continue;
        }
        const parts = header.split(' ');
        const type = parts[1];
        const size = Number(parts[2]);
        if (!type || !Number.isInteger(size) || size < 0 || offset + size > buffer.length) {
          parsedOk = false;
          break;
        }
        const body = buffer.subarray(offset, offset + size);
        offset += size;
        if (offset < buffer.length && buffer[offset] === 0x0a) offset += 1;
        parsed.set(relative, type === 'blob' ? body.toString('utf8') : null);
      }
    }
    if (parsedOk) {
      for (const [relative, value] of parsed) results.set(relative, value);
    } else {
      fallback.push(...batchable);
    }
  }

  for (const relative of fallback) {
    const shown = await runGit(root, ['show', `${commit}:${relative}`]);
    results.set(relative, shown.ok ? shown.stdout : null);
  }
  return results;
}

export async function prefetchCommitBlobs(
  snapshot: FlowGitSnapshot,
  commit: string,
  relatives: string[],
): Promise<void> {
  if (commit === 'no-git') return;
  const missing = [...new Set(relatives)].filter(relative => !snapshot.blobs.has(blobCacheKey(commit, relative)));
  if (!missing.length) return;
  const fetched = await readBlobsViaBatch(snapshot.root, commit, missing);
  for (const relative of missing) {
    snapshot.blobs.set(blobCacheKey(commit, relative), fetched.get(relative) ?? null);
  }
}

export async function readCommitBlob(
  root: string,
  commit: string,
  relative: string,
  snapshot?: FlowGitSnapshot,
): Promise<string | null> {
  if (commit === 'no-git') return null;
  if (snapshot) {
    const key = blobCacheKey(commit, relative);
    if (!snapshot.blobs.has(key)) await prefetchCommitBlobs(snapshot, commit, [relative]);
    return snapshot.blobs.get(key) ?? null;
  }
  const shown = await runGit(root, ['show', `${commit}:${relative}`]);
  return shown.ok ? shown.stdout : null;
}

export async function head(root: string): Promise<string | null> {
  const result = await runGit(root, ['rev-parse', 'HEAD']);
  return result.ok && /^[a-f0-9]{40,64}$/u.test(result.stdout.trim()) ? result.stdout.trim() : null;
}

export async function currentCommit(root: string, requested?: string): Promise<string> {
  if (requested !== undefined) {
    if (!validCommit(requested)) fail('INVALID_COMMIT', '提交必须为 7-64 位 Git OID，非 Git 工程使用 no-git。');
    if (requested !== 'no-git') {
      const checked = await runGit(root, ['cat-file', '-e', `${requested}^{commit}`]);
      if (!checked.ok) fail('INVALID_COMMIT', `提交不存在：${requested}`);
    }
    return requested;
  }
  return (await head(root)) ?? 'no-git';
}

/** Stage and commit only this task's record directory after a confirmation write. */
export async function commitTaskRecords(root: string, id: string, message: string): Promise<{ commit?: string; warning?: string }> {
  const relative = `${TASK_DIRECTORY}/${id}`;
  const status = await runGit(root, ['--no-optional-locks', 'status', '--porcelain=v2', '--branch', '--', relative]);
  if (!status.ok) {
    if (!(await head(root))) {
      return { warning: '当前检出不是 Git 仓库，确认已写入但未能自动提交任务记录。' };
    }
    return { warning: `无法检查任务记录状态，确认已写入但未自动提交：${status.stderr.trim() || 'git status 失败'}` };
  }
  const lines = status.stdout.split(/\r?\n/u).filter(Boolean);
  const oidLine = lines.find(line => line.startsWith('# branch.oid '));
  const oid = oidLine ? oidLine.slice('# branch.oid '.length).trim() : '';
  if (!/^[a-f0-9]{40,64}$/u.test(oid)) {
    return { warning: '当前检出不是 Git 仓库，确认已写入但未能自动提交任务记录。' };
  }
  if (!lines.some(line => !line.startsWith('# '))) return {};

  const added = await runGit(root, ['add', '--', relative]);
  if (!added.ok) {
    return { warning: `任务记录暂存失败，确认已写入但未自动提交：${added.stderr.trim() || 'git add 失败'}` };
  }
  let committed = await runGit(root, ['commit', '--quiet', '-m', message]);
  if (!committed.ok && /identity|user\.name|user\.email|tell me who you are|empty ident/iu.test(committed.stderr)) {
    const identity = await readGitIdentity(root);
    const author = identity.name || 'tiller';
    const address = identity.email || 'tiller@localhost';
    committed = await runGit(root, ['-c', `user.name=${author}`, '-c', `user.email=${address}`, 'commit', '--quiet', '-m', message]);
  }
  if (!committed.ok) {
    return { warning: `任务记录提交失败，确认已写入但未自动提交：${committed.stderr.trim() || 'git commit 失败'}` };
  }
  const after = await head(root);
  return after ? { commit: after } : { warning: '任务记录提交后无法读取 HEAD。' };
}

export async function testExists(root: string, value: string, commit?: string): Promise<boolean> {
  const relative = value.split('::')[0]!.split('#')[0]!;
  if (commit && commit !== 'no-git') {
    const checked = await runGit(root, ['cat-file', '-e', `${commit}:${relative}`]);
    return checked.ok;
  }
  try { const stat = await lstat(path.join(root, relative)); return stat.isFile(); }
  catch { return false; }
}

async function walkFiles(root: string, scope: string[], id: string): Promise<string[]> {
  const files = new Set<string>();
  async function visit(relative: string): Promise<void> {
    const absolute = path.join(root, relative);
    let entries;
    try { entries = await readdir(absolute, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (excludedPath(child, id)) continue;
      if (entry.isDirectory()) await visit(child);
      else if (entry.isFile() || entry.isSymbolicLink()) files.add(child);
    }
  }
  for (const target of scope) {
    if (target === '.') await visit('');
    else await visit(target);
  }
  return [...files].sort();
}

type GitObjectFormat = 'sha1' | 'sha256';
const gitObjectFormats = new Map<string, GitObjectFormat | null>();

async function gitObjectFormat(root: string): Promise<GitObjectFormat | null> {
  const absolute = path.resolve(root);
  if (gitObjectFormats.has(absolute)) return gitObjectFormats.get(absolute) ?? null;
  const result = await runGit(root, ['rev-parse', '--show-object-format']);
  const format = result.ok && (result.stdout.trim() === 'sha1' || result.stdout.trim() === 'sha256')
    ? result.stdout.trim() as GitObjectFormat : null;
  gitObjectFormats.set(absolute, format);
  return format;
}

function isGitBinary(content: Buffer): boolean {
  return content.subarray(0, 8000).includes(0);
}

function normalizeGitText(content: Buffer): Buffer {
  if (isGitBinary(content) || !content.includes(Buffer.from('\r\n'))) return content;
  const parts: Buffer[] = [];
  let start = 0;
  for (let index = 0; index < content.length - 1; index += 1) {
    if (content[index] !== 13 || content[index + 1] !== 10) continue;
    parts.push(content.subarray(start, index), Buffer.from('\n'));
    start = index + 2;
    index += 1;
  }
  parts.push(content.subarray(start));
  return Buffer.concat(parts);
}

function digestWithFormat(format: GitObjectFormat | null, content: Buffer, normalize = true): string {
  const normalized = normalize ? normalizeGitText(content) : content;
  if (!format) return createHash('sha256').update(normalized).digest('hex');
  return createHash(format).update(Buffer.from(`blob ${normalized.length}\0`)).update(normalized).digest('hex');
}

async function contentDigest(root: string, content: Buffer, normalize = true, knownFormat?: GitObjectFormat | null): Promise<string> {
  const format = knownFormat === undefined ? await gitObjectFormat(root) : knownFormat;
  return digestWithFormat(format, content, normalize);
}

async function legacyFileDigest(root: string, relative: string): Promise<string> {
  return sha(await readFile(path.join(root, relative), 'utf8'));
}

export async function fileDigest(root: string, relative: string): Promise<string> {
  const absolute = path.join(root, relative);
  const stat = await lstat(absolute);
  if (stat.isSymbolicLink()) return contentDigest(root, Buffer.from(await readlink(absolute), 'utf8'), false);
  const hashed = await runGit(root, ['hash-object', `--path=${relative}`, '--', absolute]);
  if (hashed.ok && /^[a-f0-9]{40,64}$/u.test(hashed.stdout.trim())) return hashed.stdout.trim();
  return contentDigest(root, await readFile(absolute));
}

async function batchHashGitFiles(root: string, relatives: string[]): Promise<Map<string, string>> {
  const digests = new Map<string, string>();
  if (!relatives.length) return digests;

  const batchable: string[] = [];
  const fallback: string[] = [];
  for (const relative of relatives) {
    const absolute = path.join(root, relative);
    let stat;
    try { stat = await lstat(absolute); }
    catch { continue; }
    if (stat.isSymbolicLink()) {
      try {
        digests.set(relative, await contentDigest(root, Buffer.from(await readlink(absolute), 'utf8'), false));
      } catch { /* Stale observation. */ }
      continue;
    }
    if (!stat.isFile()) continue;
    if (/[\r\n]/u.test(relative) || relative.startsWith('"')) fallback.push(relative);
    else batchable.push(relative);
  }

  if (batchable.length) {
    const hashed = await runGitWithInput(root, ['hash-object', '--stdin-paths'], `${batchable.join('\n')}\n`);
    const lines = hashed.ok ? hashed.stdout.trim().split(/\r?\n/u).filter(Boolean) : [];
    if (hashed.ok && lines.length === batchable.length && lines.every(line => /^[a-f0-9]{40,64}$/u.test(line))) {
      for (let index = 0; index < batchable.length; index += 1) {
        digests.set(batchable[index]!, lines[index]!);
      }
    } else {
      fallback.push(...batchable);
    }
  }

  for (const relative of fallback) {
    try { digests.set(relative, await fileDigest(root, relative)); }
    catch { /* A file removed during measurement is a stale observation. */ }
  }
  return digests;
}

export async function fileDigestsBatch(root: string, relatives: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(relatives)];
  if (!unique.length) return new Map();
  return batchHashGitFiles(root, unique);
}

interface PreExistingDigests { digest: string; legacy: string }

async function worktreePreExistingDigests(root: string, relative: string): Promise<PreExistingDigests> {
  const digest = await fileDigest(root, relative);
  const legacy = await legacyFileDigest(root, relative);
  return { digest, legacy };
}

async function commitPreExistingDigests(root: string, commit: string, relative: string): Promise<PreExistingDigests | null> {
  const listed = await runGit(root, ['ls-tree', '-z', commit, '--', relative]);
  if (!listed.ok) return null;
  for (const record of listed.stdout.split('\0').filter(Boolean)) {
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [mode, type, object] = record.slice(0, tab).split(' ');
    if (!mode || type !== 'blob' || !object || record.slice(tab + 1) !== relative) continue;
    const content = await runGitBytes(root, ['cat-file', 'blob', object]);
    if (!content.ok) return null;
    return { digest: object, legacy: sha(content.stdout.toString('utf8')) };
  }
  return null;
}

export async function matchesPreExisting(root: string, expected: string, relative: string, commit?: string): Promise<boolean> {
  const current = commit
    ? await commitPreExistingDigests(root, commit, relative)
    : await worktreePreExistingDigests(root, relative).catch(() => null);
  return current !== null && (current.digest === expected || current.legacy === expected);
}

async function nonGitTreeDigest(root: string, scope: string[], id: string): Promise<string> {
  const entries: [string, string][] = [];
  for (const relative of await walkFiles(root, scope, id)) {
    const absolute = path.join(root, relative);
    try {
      const stat = await lstat(absolute);
      const digest = stat.isSymbolicLink()
        ? digestWithFormat(null, Buffer.from(await readlink(absolute), 'utf8'), false)
        : digestWithFormat(null, await readFile(absolute), true);
      entries.push([relative, digest]);
    } catch { /* A file removed during measurement is a stale observation. */ }
  }
  return sha(JSON.stringify(entries));
}

export async function treeDigest(
  root: string,
  scope: string[],
  id: string,
  snapshot?: FlowGitSnapshot,
): Promise<string> {
  const status = snapshot ? await snapshotStatus(snapshot) : await readGitStatus(root, { skipDotMVerify: true });
  if (!status.ok) return nonGitTreeDigest(root, scope, id);

  const indexEntries = snapshot ? await snapshotIndexEntries(snapshot) : await readGitIndexEntries(root, scope);
  if (indexEntries === null) return nonGitTreeDigest(root, scope, id);

  const trackedOids = new Map<string, string>();
  const needsHash = new Set<string>();

  for (const entry of indexEntries) {
    const relative = entry.path;
    if (excludedPath(relative, id) || !inScope(relative, scope)) continue;
    if (entry.mode !== '100644' && entry.mode !== '100755' && entry.mode !== '120000') continue;
    if (status.worktreeDeleted.has(relative)) continue;
    if (entry.stage !== 0 || status.worktreeDirty.has(relative) || status.attributesDirty) {
      needsHash.add(relative);
    } else {
      trackedOids.set(relative, entry.oid);
    }
  }

  for (const relative of status.untracked) {
    if (excludedPath(relative, id) || !inScope(relative, scope)) continue;
    needsHash.add(relative);
  }

  if (needsHash.size > 0) {
    const remaining: string[] = [];
    for (const relative of [...needsHash].sort()) {
      const cached = !status.attributesDirty ? status.hashedWorktreeOids.get(relative) : undefined;
      if (cached !== undefined) trackedOids.set(relative, cached);
      else remaining.push(relative);
    }
    if (remaining.length) {
      const hashed = await batchHashGitFiles(root, remaining);
      for (const [relative, oid] of hashed) trackedOids.set(relative, oid);
    }
  }

  const entries: [string, string][] = [...trackedOids.entries()]
    .sort((left, right) => left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0);
  return sha(JSON.stringify(entries));
}

export async function treeDigestAtCommit(root: string, scope: string[], id: string, commit: string): Promise<string | null> {
  const listed = await runGit(root, ['ls-tree', '-r', '-z', commit, '--', ...scope]);
  if (!listed.ok) return null;
  const entries: [string, string][] = [];
  for (const record of listed.stdout.split('\0').filter(Boolean)) {
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [, type, object] = record.slice(0, tab).split(' ');
    const relative = record.slice(tab + 1);
    if (type !== 'blob' || !object) continue;
    if (excludedPath(relative, id) || !inScope(relative, scope)) continue;
    entries.push([relative, object]);
  }
  entries.sort((left, right) => left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0);
  return sha(JSON.stringify(entries));
}

export async function mirrorPrimaryDirtyIntoWorktree(
  primaryRoot: string,
  worktreeRoot: string,
  id: string,
  precomputedChanged?: string[] | null,
): Promise<void> {
  if (path.resolve(primaryRoot) === path.resolve(worktreeRoot)) return;
  const changed = precomputedChanged !== undefined ? precomputedChanged : await changedFiles(primaryRoot, 'HEAD');
  if (!changed?.length) return;
  for (const relative of changed) {
    if (excludedPath(relative, id) || relative.startsWith(`${TASK_DIRECTORY}/`) || relative.startsWith(`${HISTORICAL_TASK_DIRECTORY}/`)) continue;
    if (relative.startsWith('.tiller/local/')) continue;
    try {
      const source = await assertSafePath(primaryRoot, relative);
      const target = await assertSafePath(worktreeRoot, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(source, target);
    } catch {
      /* Skip deleted or unreadable dirty paths; worktree keeps HEAD version. */
    }
  }
}

export async function changedFiles(
  root: string,
  base: string,
  endpoint?: string,
  snapshot?: FlowGitSnapshot,
): Promise<string[] | null> {
  if (base === 'no-git') return null;
  if (snapshot && snapshot.base === base && snapshot.endpoint === endpoint) {
    const diff = await snapshotDiffFromBase(snapshot);
    if (!diff) return null;
    if (endpoint) return [...new Set(diff.paths)];
    const status = await snapshotStatus(snapshot);
    if (!status.ok) return null;
    return [...new Set([...diff.paths, ...status.untracked])];
  }
  if (endpoint) {
    const tracked = await runGit(root, ['diff', '--name-only', '-z', base, endpoint, '--']);
    return tracked.ok ? [...new Set(tracked.stdout.split('\0').filter(Boolean))] : null;
  }
  if (base === 'HEAD') {
    const status = await readGitStatus(root);
    if (!status.ok || !status.head) return null;
    return [...new Set([...status.trackedFromHead, ...status.untracked])];
  }
  const tracked = await runGit(root, ['diff', '--name-only', '-z', base, '--']);
  const untracked = await runGit(root, ['ls-files', '-z', '--others', '--exclude-standard']);
  if (!tracked.ok || !untracked.ok) return null;
  return [...new Set([...tracked.stdout.split('\0'), ...untracked.stdout.split('\0')].filter(Boolean))];
}

export async function scopedWorkingChanges(
  root: string,
  scope: string[],
  id: string,
  snapshot?: FlowGitSnapshot,
): Promise<string[] | null> {
  if (snapshot) {
    const status = await snapshotStatus(snapshot);
    if (!status.ok || !status.head) return null;
    return [...new Set([...status.trackedFromHead, ...status.untracked])]
      .filter(relative => !excludedPath(relative, id) && !taskRecordPath(relative) && inScope(relative, scope))
      .sort();
  }
  return workingChangesSince(root, 'HEAD', scope, id);
}

export async function workingChangesSince(root: string, commit: string, scope: string[], id: string): Promise<string[] | null> {
  if (commit === 'HEAD') {
    const status = await readGitStatus(root);
    if (!status.ok || !status.head) return null;
    return [...new Set([...status.trackedFromHead, ...status.untracked])]
      .filter(relative => !excludedPath(relative, id) && !taskRecordPath(relative) && inScope(relative, scope))
      .sort();
  }
  const repository = await runGit(root, ['rev-parse', '--is-inside-work-tree']);
  if (!repository.ok) return null;
  const tracked = await runGit(root, ['diff', '--name-only', '-z', commit, '--']);
  const untracked = await runGit(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...scope]);
  if (!tracked.ok || !untracked.ok) return null;
  return [...new Set([...tracked.stdout.split('\0'), ...untracked.stdout.split('\0')].filter(Boolean))]
    .filter(relative => !excludedPath(relative, id) && !taskRecordPath(relative) && inScope(relative, scope)).sort();
}

export interface TestFindings { issues: string[]; warnings: string[] }

export async function weakensTests(
  root: string,
  base: string,
  endpoint?: string,
  snapshot?: FlowGitSnapshot,
): Promise<TestFindings> {
  if (base === 'no-git') return { issues: [], warnings: [] };
  const issues: string[] = [];
  const warnings: string[] = [];
  let deletedFiles = 0;
  let removedCases = 0;

  let diff: GitDiffNameStatus | null;
  if (snapshot && snapshot.base === base && snapshot.endpoint === endpoint) {
    diff = await snapshotDiffFromBase(snapshot);
  } else {
    const status = await runGit(root, ['diff', '--name-status', '-z', base, ...(endpoint ? [endpoint] : []), '--']);
    diff = status.ok ? parseDiffNameStatus(status.stdout) : null;
  }
  if (!diff) return { issues, warnings };

  const testPattern = /(?:^|\/)test\/|\.test\.|\.spec\./u;
  for (const entry of diff.entries) {
    if (entry.status === 'D' && testPattern.test(entry.path)) deletedFiles += 1;
  }
  if (deletedFiles) warnings.push(`删除 ${deletedFiles} 个测试文件（请确认对应功能已删除；详情见 Git diff）。`);

  const changedTestFiles = [...new Set(
    diff.entries
      .filter(entry => entry.status !== 'A' && entry.status !== 'D' && testPattern.test(entry.path))
      .map(entry => entry.path),
  )];
  if (!changedTestFiles.length) return { issues, warnings };

  let beforeMap: Map<string, string | null>;
  let afterMap: Map<string, string | null> | null = null;
  if (snapshot) {
    await prefetchCommitBlobs(snapshot, base, changedTestFiles);
    beforeMap = new Map(changedTestFiles.map(relative => [relative, snapshot.blobs.get(blobCacheKey(base, relative)) ?? null]));
    if (endpoint) {
      await prefetchCommitBlobs(snapshot, endpoint, changedTestFiles);
      afterMap = new Map(changedTestFiles.map(relative => [relative, snapshot.blobs.get(blobCacheKey(endpoint, relative)) ?? null]));
    }
  } else {
    beforeMap = await readBlobsViaBatch(root, base, changedTestFiles);
    if (endpoint) afterMap = await readBlobsViaBatch(root, endpoint, changedTestFiles);
  }

  const count = (text: string, pattern: RegExp): number => [...text.matchAll(pattern)].length;
  const skipped = /\b(?:test|it|describe)\.(?:skip|todo|only)\s*\(/gu;
  for (const relative of changedTestFiles) {
    const before = beforeMap.get(relative);
    if (before === null || before === undefined) continue;
    let after: string;
    if (endpoint) {
      const current = afterMap?.get(relative);
      if (current === null || current === undefined) continue;
      after = current;
    } else {
      try { after = await readFile(path.join(root, relative), 'utf8'); } catch { continue; }
    }
    const skippedBefore = count(before, skipped);
    const skippedAfter = count(after, skipped);
    const beforeBlocks = new Map(testBlocks(before).map(block => [block.name, block.assertions]));
    const afterBlocks = new Map(testBlocks(after).map(block => [block.name, block.assertions]));
    for (const [name, assertions] of afterBlocks) {
      const previous = beforeBlocks.get(name);
      if (previous !== undefined && assertions < previous) issues.push(`弱化测试断言：${relative}::${name}`);
    }
    const removed = [...beforeBlocks.keys()].filter(name => !afterBlocks.has(name));
    removedCases += removed.length;
    if (skippedAfter > skippedBefore) issues.push(`新增跳过或独占测试：${relative}`);
  }
  if (removedCases) warnings.push(`修改的测试文件移除了 ${removedCases} 个测试用例（请确认对应功能已删除；详情见 Git diff）。`);
  return { issues: [...new Set(issues)], warnings: [...new Set(warnings)] };
}

function caseSignature(item: Partial<GlobalCase>): string {
  return JSON.stringify({
    title: item.title, requirements: item.requirements, modules: item.modules,
    criteria: item.criteria ?? [], kind: item.kind, priority: item.priority,
    preconditions: item.preconditions, steps: item.steps, inputs: item.inputs, expected: item.expected,
  });
}

function parsePreviousCases(content: string, file: string, kind: GlobalCase['kind']): Map<string, Partial<GlobalCase>> | null {
  if (file.endsWith('.md')) {
    const parsed = parseCaseMarkdown(content, file, kind);
    return new Map(parsed.cases.map(entry => [entry.id, entry]));
  }
  let value: { cases?: unknown[]; scenarios?: unknown[] };
  try { value = JSON.parse(content) as { cases?: unknown[]; scenarios?: unknown[] }; }
  catch { return null; }
  const entries = [...(Array.isArray(value.cases) ? value.cases : []), ...(Array.isArray(value.scenarios) ? value.scenarios : [])];
  const map = new Map<string, Partial<GlobalCase>>();
  for (const entry of entries) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry) && typeof (entry as Record<string, unknown>).id === 'string') {
      map.set((entry as Record<string, unknown>).id as string, entry as Partial<GlobalCase>);
    }
  }
  return map;
}

/**
 * Determine which global cases changed since `base`, pruning untouched files
 * and batch-fetching changed files once via `git cat-file --batch`.
 */
export async function changedCasesSinceBase(
  root: string,
  base: string,
  cases: readonly GlobalCase[],
  changedSinceBase: readonly string[] | null,
  snapshot?: FlowGitSnapshot,
): Promise<GlobalCase[]> {
  if (base === 'no-git' || !cases.length) return [];
  const candidates = changedSinceBase === null
    ? cases
    : (() => {
        const changedSet = new Set(changedSinceBase);
        return cases.filter(item => changedSet.has(item.file));
      })();
  if (!candidates.length) return [];

  const uniqueFiles = [...new Set(candidates.map(item => item.file))];
  let contents: Map<string, string | null>;
  if (snapshot) {
    await prefetchCommitBlobs(snapshot, base, uniqueFiles);
    contents = new Map(uniqueFiles.map(file => [file, snapshot.blobs.get(blobCacheKey(base, file)) ?? null]));
  } else {
    contents = await readBlobsViaBatch(root, base, uniqueFiles);
  }

  const parsedByFile = new Map<string, Map<string, Partial<GlobalCase>> | null>();
  const changed: GlobalCase[] = [];
  for (const item of candidates) {
    const previousText = contents.get(item.file);
    if (previousText === null || previousText === undefined) {
      changed.push(item);
      continue;
    }
    const cacheKey = `${item.file}\0${item.kind}`;
    let parsed = parsedByFile.get(cacheKey);
    if (parsed === undefined) {
      parsed = parsePreviousCases(previousText, item.file, item.kind);
      parsedByFile.set(cacheKey, parsed);
    }
    if (parsed === null) {
      changed.push(item);
      continue;
    }
    const old = parsed.get(item.id);
    if (!old || caseSignature(old) !== caseSignature(item)) changed.push(item);
  }
  return changed;
}

export async function caseChangedSinceBase(root: string, base: string, item: GlobalCase): Promise<boolean> {
  if (base === 'no-git') return false;
  const previous = await runGit(root, ['show', `${base}:${item.file}`]);
  if (!previous.ok) return true;
  const parsed = parsePreviousCases(previous.stdout, item.file, item.kind);
  if (parsed === null) return true;
  const old = parsed.get(item.id);
  if (!old) return true;
  return caseSignature(old) !== caseSignature(item);
}

export async function fileChangedSinceCommit(root: string, commit: string, relative: string): Promise<boolean> {
  if (commit === 'no-git') return false;
  const previous = await runGit(root, ['show', `${commit}:${relative}`]);
  if (!previous.ok) return true;
  try { return previous.stdout !== await readFile(path.join(root, relative), 'utf8'); }
  catch { return true; }
}

export interface TaskMergeProof { merged: boolean; detail: string }

export async function proveTaskMerged(
  root: string,
  taskRoot: string,
  id: string,
  metadata: ProjectMetadata,
  task: FlowTask,
): Promise<TaskMergeProof> {
  const docRelative = taskPath(id);
  const stateRelative = taskStatePath(id);
  const currentDoc = await readTextIfExists(taskRoot, docRelative);
  const currentState = await readTextIfExists(taskRoot, stateRelative);
  const trackedDoc = await runGit(root, ['show', `HEAD:${docRelative}`]);
  const trackedState = await runGit(root, ['show', `HEAD:${stateRelative}`]);
  if (currentDoc !== null && currentState !== null
    && trackedDoc.ok && trackedDoc.stdout === currentDoc
    && trackedState.ok && trackedState.stdout === currentState) {
    return { merged: true, detail: `主检出的跟踪任务记录与 ${id} 的当前验收记录一致。` };
  }

  const branch = taskBranchName(task.meta);
  const tip = await runGit(root, ['rev-parse', '--verify', `refs/heads/${branch}`]);
  if (tip.ok) {
    const candidates = [
      'HEAD', 'refs/heads/main', 'refs/heads/master',
      'refs/remotes/origin/main', 'refs/remotes/origin/master',
    ];
    for (const candidate of candidates) {
      if ((await runGit(root, ['merge-base', '--is-ancestor', tip.stdout.trim(), candidate])).ok) {
        return { merged: true, detail: `任务分支 ${branch} 已进入 ${candidate} 的历史。` };
      }
    }
  }

  let detail = '平台未确认该任务分支已合入';
  if (!tip.ok) {
    detail = `无法读取任务分支 ${branch} 的当前 tip，不能证明合入`;
    return { merged: false, detail };
  }
  try {
    const repository = await resolvePlatformRepository(root, metadata.platform ?? 'github');
    const token = platformToken(repository.platform);
    if (!token) {
      detail = `缺少 ${repository.platform === 'github' ? 'GITHUB_TOKEN/GH_TOKEN' : 'GITLAB_TOKEN/GL_TOKEN'}，无法确认平台合入状态`;
    } else {
      const merged = await findMergedIntegration(repository, token, branch, tip.stdout.trim());
      if (merged) {
        return { merged: true, detail: `平台已确认任务分支 ${branch} 当前 tip 的 PR/MR #${merged.number} 合入。` };
      }
    }
  } catch (error) {
    detail = `平台合入状态查询失败：${(error as Error).message}`;
  }
  return { merged: false, detail };
}
