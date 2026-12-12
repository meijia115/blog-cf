/**
 * 存储路径清洗、格式化与接口契约
 */
import type { StorageListResult, StorageTestResult } from '../../types';

export interface StorageDriver {
  readonly type: 'r2_native' | 's3' | 'openlist';
  test(): Promise<StorageTestResult>;
  list(dir?: string): Promise<StorageListResult>;
  mkdir(dir: string): Promise<void>;
}

/** 规范化相对路径：禁止 .. 穿越与控制字符，统一使用正斜杠且不含首尾 / */
export function cleanPath(raw: string | undefined | null): string {
  const input = String(raw ?? '').replace(/\\/g, '/').trim();
  if (!input) return '';
  const parts: string[] = [];
  for (const seg of input.split('/')) {
    const s = seg.trim();
    if (!s || s === '.') continue;
    if (s === '..') {
      throw new Error('路径不能包含上级目录跳转（..）');
    }
    if (/[\x00-\x1f\x7f]/.test(s)) {
      throw new Error('路径包含非法控制字符');
    }
    parts.push(s);
  }
  return parts.join('/');
}

/** 安全拼接路径片段 */
export function joinPath(...parts: Array<string | undefined | null>): string {
  const cleaned = parts.map((p) => cleanPath(p)).filter(Boolean);
  return cleaned.join('/');
}

/** 校验 HTTP(S) URL */
export function normalizeHttpUrl(raw: string | undefined | null): string {
  const trimmed = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return trimmed;
  } catch {
    return '';
  }
}

/** 人类可读文件大小 */
export function humanSize(bytes: number): string {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = n;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(val >= 10 ? 1 : 2)} ${units[idx]}`;
}
