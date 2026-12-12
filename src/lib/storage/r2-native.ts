/**
 * Cloudflare Workers 原生 R2 绑定驱动（用于 Cron 备份、导航图标转存及文章未绑外部 S3 时的开箱即用附件兜底）
 */
import type { StorageEntry, StorageListResult, StorageTestResult } from '../../types';
import { cleanPath, joinPath, type StorageDriver } from './path';

export class R2NativeDriver implements StorageDriver {
  readonly type = 'r2_native' as const;
  private readonly bucket: R2Bucket | undefined;
  private readonly root: string;

  constructor(bucket: R2Bucket | undefined, root = '') {
    this.bucket = bucket;
    this.root = cleanPath(root);
  }

  private ensureBucket(): R2Bucket {
    if (!this.bucket) {
      throw new Error('未检测到 Cloudflare Workers 原生 R2 绑定（env.R2），请检查 wrangler.toml');
    }
    return this.bucket;
  }

  private toKey(relPath: string): string {
    return joinPath(this.root, relPath);
  }

  async putObject(
    relPath: string,
    body: ArrayBuffer | Uint8Array | string,
    contentType = 'application/octet-stream'
  ): Promise<void> {
    const bucket = this.ensureBucket();
    await bucket.put(this.toKey(relPath), body, {
      httpMetadata: { contentType },
    });
  }

  async getObject(relPath: string): Promise<R2ObjectBody | null> {
    const bucket = this.ensureBucket();
    return bucket.get(this.toKey(relPath));
  }

  async deleteObject(relPath: string): Promise<void> {
    const bucket = this.ensureBucket();
    await bucket.delete(this.toKey(relPath));
  }

  async test(): Promise<StorageTestResult> {
    try {
      const bucket = this.ensureBucket();
      const probeKey = this.toKey(`_sy_probe_${Date.now()}.tmp`);
      await bucket.put(probeKey, 'suiyue-probe', {
        httpMetadata: { contentType: 'text/plain; charset=utf-8' },
      });
      await bucket.delete(probeKey);
      await bucket.list({ prefix: this.root ? `${this.root}/` : undefined, limit: 1 });
      return {
        ok: true,
        message: '内置 R2 绑定读写与删除检测通过（专用于定时备份、导航图标与默认附件存储）',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `内置 R2 检测失败：${msg}` };
    }
  }

  async list(dir = ''): Promise<StorageListResult> {
    const bucket = this.ensureBucket();
    const relDir = cleanPath(dir);
    const fullPrefix = this.toKey(relDir);
    const prefix = fullPrefix ? `${fullPrefix}/` : '';

    const listed = await bucket.list({
      prefix: prefix || undefined,
      delimiter: '/',
      limit: 1000,
    });

    const dirs: StorageEntry[] = [];
    for (const dp of listed.delimitedPrefixes || []) {
      const trimmed = dp.replace(/\/+$/, '');
      const name = prefix ? trimmed.slice(prefix.length) : trimmed;
      if (!name) continue;
      dirs.push({
        name,
        path: joinPath(relDir, name),
        is_dir: true,
        size: 0,
        modified: '',
      });
    }

    const files: StorageEntry[] = [];
    for (const obj of listed.objects || []) {
      if (obj.key === prefix) continue;
      const name = prefix ? obj.key.slice(prefix.length) : obj.key;
      if (!name || name === '.keep' || name.endsWith('/')) continue;
      files.push({
        name,
        path: joinPath(relDir, name),
        is_dir: false,
        size: Number(obj.size || 0),
        modified: obj.uploaded ? obj.uploaded.toISOString() : '',
      });
    }

    dirs.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    files.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    return { path: relDir, dirs, files };
  }

  async mkdir(dir: string): Promise<void> {
    const bucket = this.ensureBucket();
    const rel = cleanPath(dir);
    if (!rel) throw new Error('目录名称不能为空');
    const markerKey = this.toKey(`${rel}/.keep`);
    await bucket.put(markerKey, '', {
      httpMetadata: { contentType: 'text/plain' },
    });
  }
}
