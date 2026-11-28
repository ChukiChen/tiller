import { userInfo } from 'node:os';
import { fail } from './errors.js';
import { runGit } from './git.js';

function validate(value: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 200 || /[\x00-\x1f]/u.test(normalized)) {
    fail('INVALID_CONFIRMER', '确认人必须是非空单行文本，且不超过 200 字符。');
  }
  return normalized;
}

export async function resolveConfirmer(root: string, requested?: string): Promise<string> {
  if (requested !== undefined) return validate(requested);
  const result = await runGit(root, ['config', 'user.name']);
  if (result.ok && result.stdout.trim()) return validate(result.stdout);
  try { return validate(userInfo().username); }
  catch { return '未记录'; }
}
