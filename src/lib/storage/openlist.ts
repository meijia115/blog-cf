/**
 * OpenList / AList v3 存储驱动（仅做目录浏览、建目录、连接检测与文件认领/直链跳转）
 * 严禁经由 Worker 中转大文件上传
 */
import type { StorageEntry, StorageListResult, StorageTestResult } from '../../types';
import { cleanPath, joinPath, normalizeHttpUrl, type StorageDriver } from './path';

export interface OpenListDriverConfig {
  url: string;
  token?: string;
  username?: string;
  password?: string;
  root?: string;
  cachedToken?: string;
  cachedTokenExpiresAt?: string | null;
  onTokenRefreshed?: (token: string, expiresAtIso: string) => Promise<void>;
}

interface OpenListApiResponse<T> {
  code?: number;
  message?: string;
  data?: T;
}

export class OpenListDriver implements StorageDriver {
  readonly type = 'openlist' as const;
  private readonly baseUrl: string;
  private readonly staticToken: string;
  private readonly username: string;
  private readonly password: string;
  private readonly root: string;
  private activeToken: string;
  private activeExpiresAt: string | null;
  private readonly onTokenRefreshed?: (token: string, expiresAtIso: string) => Promise<void>;

  constructor(cfg: OpenListDriverConfig) {
    const url = normalizeHttpUrl(cfg.url);
    if (!url) throw new Error('OpenList 服务地址格式无效（需以 http:// 或 https:// 开头）');
    this.baseUrl = url;
    this.staticToken = (cfg.token || '').trim();
    this.username = (cfg.username || '').trim();
    this.password = cfg.password || '';
    this.root = cleanPath(cfg.root);
    this.activeToken = (cfg.cachedToken || '').trim();
    this.activeExpiresAt = cfg.cachedTokenExpiresAt || null;
    this.onTokenRefreshed = cfg.onTokenRefreshed;
  }

  private toRemotePath(relPath: string): string {
    const joined = joinPath(this.root, relPath);
    return joined ? `/${joined}` : '/';
  }

  private async resolveToken(forceRefresh = false): Promise<string> {
    if (this.staticToken) return this.staticToken;
    if (!forceRefresh && this.activeToken && this.activeExpiresAt) {
      const expMs = Date.parse(this.activeExpiresAt);
      if (!Number.isNaN(expMs) && expMs > Date.now() + 5 * 60_000) {
        return this.activeToken;
      }
    }
    if (!this.username || !this.password) {
      return '';
    }

    const resp = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: this.username, password: this.password }),
    });
    if (!resp.ok) {
      throw new Error(`OpenList 登录失败（HTTP ${resp.status}）`);
    }
    const json = (await resp.json()) as OpenListApiResponse<{ token?: string }>;
    if (json.code !== 200 || !json.data?.token) {
      throw new Error(`OpenList 登录被拒绝：${json.message || '请检查账号密码'}`);
    }

    this.activeToken = json.data.token;
    const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();
    this.activeExpiresAt = expiresAt;
    if (this.onTokenRefreshed) {
      try {
        await this.onTokenRefreshed(this.activeToken, expiresAt);
      } catch {
        // 缓存写回失败不影响本次请求
      }
    }
    return this.activeToken;
  }

  private async apiPost<T>(
    endpoint: string,
    payload: Record<string, unknown>,
    retried = false
  ): Promise<T> {
    const token = await this.resolveToken(retried);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = token;
    }

    const resp = await fetch(`${this.baseUrl}${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      throw new Error(`OpenList 接口请求失败（HTTP ${resp.status}）`);
    }

    const json = (await resp.json()) as OpenListApiResponse<T>;
    if (json.code === 401 && !retried && !this.staticToken && this.username && this.password) {
      return this.apiPost<T>(endpoint, payload, true);
    }
    if (json.code !== 200) {
      throw new Error(json.message || `OpenList 返回异常状态码 ${json.code ?? 'unknown'}`);
    }
    return (json.data ?? {}) as T;
  }

  async test(): Promise<StorageTestResult> {
    try {
      const data = await this.apiPost<{
        content?: Array<unknown>;
        total?: number;
      }>('/api/fs/list', {
        path: this.toRemotePath(''),
        page: 1,
        per_page: 10,
        refresh: false,
      });
      const total = Number(data.total ?? data.content?.length ?? 0);
      return {
        ok: true,
        message: `OpenList 连接成功（根目录共发现 ${total} 项；仅用于目录浏览与文件认领）`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `OpenList 连接失败：${msg}` };
    }
  }

  async list(dir = ''): Promise<StorageListResult> {
    const relDir = cleanPath(dir);
    const data = await this.apiPost<{
      content?: Array<{
        name: string;
        size?: number;
        is_dir?: boolean;
        modified?: string;
      }>;
    }>('/api/fs/list', {
      path: this.toRemotePath(relDir),
      page: 1,
      per_page: 200,
      refresh: false,
    });

    const dirs: StorageEntry[] = [];
    const files: StorageEntry[] = [];
    for (const item of data.content || []) {
      if (!item || !item.name) continue;
      const entry: StorageEntry = {
        name: item.name,
        path: joinPath(relDir, item.name),
        is_dir: Boolean(item.is_dir),
        size: Number(item.size || 0),
        modified: item.modified || '',
      };
      if (entry.is_dir) {
        dirs.push(entry);
      } else {
        files.push(entry);
      }
    }

    dirs.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    files.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    return { path: relDir, dirs, files };
  }

  async mkdir(dir: string): Promise<void> {
    const rel = cleanPath(dir);
    if (!rel) throw new Error('目录名称不能为空');
    await this.apiPost('/api/fs/mkdir', { path: this.toRemotePath(rel) });
  }

  /** 获取文件直链（供阶段 4 相册/网盘认领后 302 跳转下载或播放） */
  async getDownloadUrl(relPath: string): Promise<string> {
    const rel = cleanPath(relPath);
    if (!rel) throw new Error('文件路径不能为空');
    const data = await this.apiPost<{ raw_url?: string }>('/api/fs/get', {
      path: this.toRemotePath(rel),
    });
    if (!data.raw_url) {
      throw new Error('OpenList 未返回文件直链');
    }
    return data.raw_url;
  }
}
