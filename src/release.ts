import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { inspectProject, META } from './core.js';
import { readTextIfExists } from './files.js';
import {
  readGitStatus, snapshotCommitExists, snapshotIndexEntries, snapshotStatus, type FlowGitSnapshot,
} from './flow-git.js';
import { runGit } from './git.js';
import { templatePathsForPlatform } from './project-metadata.js';
import { planUpgrade } from './upgrade.js';

export type ReleaseItemStatus = 'pass' | 'fail' | 'na';

export interface ReleaseItem {
  id: string;
  title: string;
  status: ReleaseItemStatus;
  detail: string;
}

export interface ReleaseChecklist {
  ready: boolean;
  items: ReleaseItem[];
  failures: string[];
}

export interface ReleaseChecklistInput {
  id: string;
  accepted: boolean;
  acceptanceCommit?: string;
  scope: string[];
}

function inScope(relative: string, scope: string[]): boolean {
  return scope.includes('.') || scope.some(root => relative === root || relative.startsWith(`${root}/`));
}

function ignored(relative: string, id: string): boolean {
  return relative === `.tiller/task/${id}` || relative.startsWith(`.tiller/task/${id}/`)
    || relative.startsWith('.tiller/local/') || relative.includes('/node_modules/');
}

async function dirtyTaskScope(root: string, input: ReleaseChecklistInput, snapshot?: FlowGitSnapshot): Promise<string[] | null> {
  const status = snapshot ? await snapshotStatus(snapshot) : await readGitStatus(root);
  if (!status.ok || !status.head) return null;
  return [...new Set([...status.trackedFromHead, ...status.untracked])]
    .filter(relative => !ignored(relative, input.id) && inScope(relative, input.scope)).sort();
}

/** Read-only release gate. It never publishes or mutates project files. */
export async function releaseChecklist(
  rootInput: string,
  input: ReleaseChecklistInput,
  snapshot?: FlowGitSnapshot,
): Promise<ReleaseChecklist> {
  const root = path.resolve(rootInput);
  const items: ReleaseItem[] = [];
  const add = (id: string, title: string, status: ReleaseItemStatus, detail: string): void => {
    items.push({ id, title, status, detail });
  };

  add('accepted', '任务已验收', input.accepted ? 'pass' : 'fail',
    input.accepted ? '任务处于已验收或已关闭阶段。' : '任务尚未通过交付验收。');

  const commit = input.acceptanceCommit;
  if (!commit || commit === 'no-git') {
    add('acceptance-commit', '验收提交可追溯', 'fail', '未记录可用 Git 验收提交。');
  } else {
    const exists = snapshot
      ? await snapshotCommitExists(snapshot, commit)
      : (await runGit(root, ['cat-file', '-e', `${commit}^{commit}`])).ok;
    add('acceptance-commit', '验收提交可追溯', exists ? 'pass' : 'fail',
      exists ? `验收提交 ${commit} 可读取。` : `验收提交 ${commit} 不可读取。`);
  }

  let metadata: Awaited<ReturnType<typeof inspectProject>>['metadata'] = null;
  try {
    const inspection = await inspectProject(root);
    metadata = inspection.metadata;
    add('project-metadata', '项目元数据有效', inspection.ready ? 'pass' : 'fail',
      inspection.ready ? '.tiller/project.json 与受管结构可读取。' : inspection.issues.join('；') || '项目元数据未就绪。');
  } catch (error) {
    add('project-metadata', '项目元数据有效', 'fail', (error as Error).message);
  }

  try {
    const upgrade = await planUpgrade(root);
    add('managed-resources', '受管资源无冲突', upgrade.ready ? 'pass' : 'fail',
      upgrade.ready ? '受管文件摘要一致，无待解决冲突。' : upgrade.conflicts.join('；') || '受管资源预览未通过。');
  } catch (error) {
    add('managed-resources', '受管资源无冲突', 'fail', (error as Error).message);
  }

  const managedPaths = [...new Set([META, 'AGENTS.md', ...templatePathsForPlatform(metadata?.platform),
    ...Object.keys(metadata?.managedFiles ?? {})])].sort();
  const existingManaged: string[] = [];
  for (const relative of managedPaths) {
    try { if ((await lstat(path.join(root, relative))).isFile()) existingManaged.push(relative); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  const status = snapshot ? await snapshotStatus(snapshot) : await readGitStatus(root);
  if (!status.ok) {
    add('managed-entry-tracking', '受管入口已纳入 Git', 'na', '未检测到 Git 工作树；跳过受管入口跟踪检查。');
  } else if (!existingManaged.length) {
    add('managed-entry-tracking', '受管入口已纳入 Git', 'pass', '没有需要检查的受管入口文件。');
  } else if (snapshot) {
    const entries = await snapshotIndexEntries(snapshot);
    if (entries === null) {
      add('managed-entry-tracking', '受管入口已纳入 Git', 'fail', '无法读取受管入口的 Git 跟踪状态。');
    } else {
      const tracked = new Set(entries.map(entry => entry.path));
      const untracked = existingManaged.filter(relative => !tracked.has(relative));
      add('managed-entry-tracking', '受管入口已纳入 Git', untracked.length ? 'fail' : 'pass',
        untracked.length ? `受管入口未纳入 Git 跟踪：${untracked.join('、')}；先执行 git add 再提交。` : '磁盘上的受管入口均已纳入 Git。');
    }
  } else {
    const listed = await runGit(root, ['ls-files', '-z', '--', ...existingManaged]);
    if (!listed.ok) {
      add('managed-entry-tracking', '受管入口已纳入 Git', 'fail', '无法读取受管入口的 Git 跟踪状态。');
    } else {
      const tracked = new Set(listed.stdout.split('\0').filter(Boolean));
      const untracked = existingManaged.filter(relative => !tracked.has(relative));
      add('managed-entry-tracking', '受管入口已纳入 Git', untracked.length ? 'fail' : 'pass',
        untracked.length ? `受管入口未纳入 Git 跟踪：${untracked.join('、')}；先执行 git add 再提交。` : '磁盘上的受管入口均已纳入 Git。');
    }
  }

  const readme = await readTextIfExists(root, 'README.md');
  add('readme', 'README 可交付', readme?.trim() ? 'pass' : 'fail',
    readme?.trim() ? 'README.md 存在且有内容。' : '缺少非空 README.md。');

  const packageText = await readTextIfExists(root, 'package.json');
  if (packageText === null) {
    add('package-metadata', '包元数据有效', 'na', '未发现 package.json；按非 npm 项目跳过包元数据。');
    add('version-doc', '版本与文档一致', 'na', '未发现包版本；跳过版本与 README 一致性检查。');
  } else {
    let packageValue: { name?: unknown; version?: unknown } | null = null;
    try { packageValue = JSON.parse(packageText) as { name?: unknown; version?: unknown }; }
    catch { packageValue = null; }
    const valid = typeof packageValue?.name === 'string' && packageValue.name.trim()
      && typeof packageValue.version === 'string' && packageValue.version.trim();
    add('package-metadata', '包元数据有效', valid ? 'pass' : 'fail',
      valid ? `包 ${packageValue!.name}@${packageValue!.version} 元数据完整。` : 'package.json 缺少有效的 name 或 version。');
    if (!valid || !readme) {
      add('version-doc', '版本与文档一致', 'fail', '无法在有效包元数据和非空 README 之间核对版本。');
    } else {
      const version = String(packageValue!.version);
      add('version-doc', '版本与文档一致', readme.includes(version) ? 'pass' : 'fail',
        readme.includes(version) ? `README 包含当前版本 ${version}。` : `README 未包含当前版本 ${version}。`);
    }
  }

  const dirty = await dirtyTaskScope(root, input, snapshot ?? {
    root,
    base: 'no-git',
    status,
    commitChecked: new Map(),
    blobs: new Map(),
  });
  if (dirty === null) add('scope-clean', '任务范围已提交', 'fail', '无法读取 Git 工作树状态。');
  else add('scope-clean', '任务范围已提交', dirty.length ? 'fail' : 'pass',
    dirty.length ? `仍有未提交改动：${dirty.join('、')}` : '任务范围内没有未提交改动。');

  const failures = items.filter(item => item.status === 'fail').map(item => `${item.title}：${item.detail}`);
  return { ready: failures.length === 0, items, failures };
}
