/**
 * 存储中心业务管理：存储空间 CRUD、AES-256-GCM 凭证加解密脱敏、4 大业务绑定与驱动工厂
 */
import type {
  AttachmentRow,
  Bindings,
  BusinessKey,
  StorageBindingRow,
  StoragePublicView,
  StorageRow,
  StorageType,
} from '../../types';
import { decryptSecret, encryptSecret } from '../crypto';
import { utcNowSql } from '../lunar';
import { cleanPath, joinPath, normalizeHttpUrl, type StorageDriver } from './path';
import { R2NativeDriver } from './r2-native';
import { S3Driver } from './s3';
import { OpenListDriver } from './openlist';

export interface BusinessMeta {
  key: BusinessKey;
  label: string;
  desc: string;
  allowedTypes: StorageType[];
  defaultRoot: string;
}

export const BUSINESS_LIST: ReadonlyArray<BusinessMeta> = [
  {
    key: 'post',
    label: '文章配图与附件',
    desc: '写作时上传的插图与附件（仅支持 S3/R2 兼容空间直传或内置 R2 绑定；未绑定时默认使用内置 R2）',
    allowedTypes: ['s3', 'r2_native'],
    defaultRoot: 'posts',
  },
  {
    key: 'album',
    label: '生活相册',
    desc: '原图（保留 GPS）与 800px WebP 缩略图直传目录，或挂载 OpenList 目录认领',
    allowedTypes: ['s3', 'openlist'],
    defaultRoot: 'albums',
  },
  {
    key: 'drive',
    label: '个人网盘',
    desc: 'S3/R2 支持 8MB 分片直传；OpenList 仅作目录挂载认领与直链跳转',
    allowedTypes: ['s3', 'openlist'],
    defaultRoot: 'drive',
  },
  {
    key: 'backup',
    label: '定时备份',
    desc: 'Cron 每日自动导出 D1 全库 JSON 存档（默认使用 Workers 内置 R2 绑定）',
    allowedTypes: ['r2_native', 's3'],
    defaultRoot: 'backups',
  },
];

export const STORAGE_TYPE_LABELS: Record<StorageType, string> = {
  r2_native: '内置 R2 绑定',
  s3: 'S3 / R2 直传',
  openlist: 'OpenList 挂载',
};

interface RawConfig {
  [key: string]: unknown;
}

function parseJsonConfig(raw: string | undefined | null): RawConfig {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as RawConfig) : {};
  } catch {
    return {};
  }
}

export function maskStorageRow(
  row: StorageRow,
  bindings: BusinessKey[] = []
): StoragePublicView {
  const cfg = parseJsonConfig(row.config);
  let safeConfig: Record<string, string | boolean> = {};

  if (row.type === 's3') {
    safeConfig = {
      preset: String(cfg.preset || 'r2'),
      endpoint: String(cfg.endpoint || ''),
      bucket: String(cfg.bucket || ''),
      region: String(cfg.region || 'auto'),
      access_key: String(cfg.access_key || ''),
      secret_key_set: Boolean(cfg.secret_key_enc),
      public_url: String(cfg.public_url || ''),
      path_style: cfg.path_style !== false,
    };
  } else if (row.type === 'openlist') {
    safeConfig = {
      url: String(cfg.url || ''),
      username: String(cfg.username || ''),
      token_set: Boolean(cfg.token_enc),
      password_set: Boolean(cfg.password_enc),
    };
  }

  return {
    id: row.id,
    name: row.name,
    type: row.type,
    root: row.root || '',
    status: Number(row.status),
    remark: row.remark || '',
    config: safeConfig,
    bindings,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listStoragesWithBindings(
  db: D1Database
): Promise<{ storages: StoragePublicView[]; bindings: Record<BusinessKey, StorageBindingRow | null> }> {
  const [stRes, bdRes] = await Promise.all([
    db.prepare('SELECT * FROM storages ORDER BY id ASC').all<StorageRow>(),
    db.prepare('SELECT business, storage_id, root FROM storage_bindings').all<StorageBindingRow>(),
  ]);

  const bindingsByStorage = new Map<number, BusinessKey[]>();
  const bindingMap: Record<BusinessKey, StorageBindingRow | null> = {
    post: null,
    album: null,
    drive: null,
    backup: null,
  };

  for (const b of bdRes.results || []) {
    if (b.business in bindingMap) {
      bindingMap[b.business] = {
        business: b.business,
        storage_id: Number(b.storage_id),
        root: b.root || '',
      };
      const arr = bindingsByStorage.get(Number(b.storage_id)) || [];
      arr.push(b.business);
      bindingsByStorage.set(Number(b.storage_id), arr);
    }
  }

  const storages = (stRes.results || []).map((row) =>
    maskStorageRow(row, bindingsByStorage.get(Number(row.id)) || [])
  );
  return { storages, bindings: bindingMap };
}

export async function getStorageRow(db: D1Database, id: number): Promise<StorageRow | null> {
  return db.prepare('SELECT * FROM storages WHERE id = ?').bind(id).first<StorageRow>();
}

/** 构造加密后的存储配置 JSON（留空密钥则保留已有加密值） */
export async function buildEncryptedConfig(
  type: StorageType,
  input: Record<string, unknown>,
  existingRow: StorageRow | null,
  appSecret: string
): Promise<string> {
  const prev = existingRow && existingRow.type === type ? parseJsonConfig(existingRow.config) : {};

  if (type === 'r2_native') {
    return '{}';
  }

  if (type === 's3') {
    const endpoint = normalizeHttpUrl(String(input.endpoint || ''));
    const bucket = String(input.bucket || '').trim();
    const region = String(input.region || 'auto').trim() || 'auto';
    const accessKey = String(input.access_key || '').trim();
    const secretPlain = String(input.secret_key || '').trim();
    const publicUrl = String(input.public_url || '').trim()
      ? normalizeHttpUrl(String(input.public_url || ''))
      : '';
    const preset = String(input.preset || 'r2').trim();
    const pathStyle = input.path_style !== false && input.path_style !== '0';

    if (!endpoint) throw new Error('请填写有效的 S3 节点地址（Endpoint）');
    if (!bucket) throw new Error('请填写存储桶名称（Bucket）');
    if (!accessKey) throw new Error('请填写 Access Key');
    if (String(input.public_url || '').trim() && !publicUrl) {
      throw new Error('自定义访问域名格式无效，需以 http:// 或 https:// 开头');
    }

    let secretEnc = String(prev.secret_key_enc || '');
    if (secretPlain) {
      secretEnc = await encryptSecret(secretPlain, appSecret);
    }
    if (!secretEnc) {
      throw new Error('请填写 Secret Key');
    }

    return JSON.stringify({
      preset,
      endpoint,
      bucket,
      region,
      access_key: accessKey,
      secret_key_enc: secretEnc,
      public_url: publicUrl,
      path_style: pathStyle,
    });
  }

  if (type === 'openlist') {
    const url = normalizeHttpUrl(String(input.url || ''));
    const username = String(input.username || '').trim();
    const tokenPlain = String(input.token || '').trim();
    const passwordPlain = String(input.password || '');

    if (!url) throw new Error('请填写有效的 OpenList 地址（以 http:// 或 https:// 开头）');

    let tokenEnc = String(prev.token_enc || '');
    if (tokenPlain) {
      tokenEnc = await encryptSecret(tokenPlain, appSecret);
    }
    let passwordEnc = String(prev.password_enc || '');
    if (passwordPlain) {
      passwordEnc = await encryptSecret(passwordPlain, appSecret);
    }
    if (!tokenEnc && !(username && passwordEnc)) {
      throw new Error('请至少提供永久令牌（Token）或「用户名 + 密码」其中一种认证方式');
    }

    return JSON.stringify({
      url,
      username,
      token_enc: tokenEnc,
      password_enc: passwordEnc,
    });
  }

  throw new Error('不支持的存储类型');
}

/** 实例化存储驱动（自动解密 AES-256-GCM 凭证） */
export async function createDriverFromRow(
  env: Bindings,
  row: StorageRow,
  overrideRoot?: string
): Promise<StorageDriver> {
  const secret = (env.APP_SECRET || '').trim();
  const root = overrideRoot !== undefined ? cleanPath(overrideRoot) : cleanPath(row.root);

  if (row.type === 'r2_native') {
    return new R2NativeDriver(env.R2, root);
  }

  const cfg = parseJsonConfig(row.config);

  if (row.type === 's3') {
    const secretKey = cfg.secret_key_enc
      ? await decryptSecret(String(cfg.secret_key_enc), secret)
      : '';
    return new S3Driver({
      endpoint: String(cfg.endpoint || ''),
      bucket: String(cfg.bucket || ''),
      region: String(cfg.region || 'auto'),
      access_key: String(cfg.access_key || ''),
      secret_key: secretKey,
      public_url: String(cfg.public_url || ''),
      path_style: cfg.path_style !== false,
      root,
    });
  }

  if (row.type === 'openlist') {
    const token = cfg.token_enc ? await decryptSecret(String(cfg.token_enc), secret) : '';
    const password = cfg.password_enc ? await decryptSecret(String(cfg.password_enc), secret) : '';
    const cachedToken = row.token_enc ? await decryptSecret(row.token_enc, secret) : '';
    return new OpenListDriver({
      url: String(cfg.url || ''),
      token,
      username: String(cfg.username || ''),
      password,
      root,
      cachedToken,
      cachedTokenExpiresAt: row.token_expires_at,
      onTokenRefreshed:
        row.id > 0 && env.DB && secret
          ? async (newTok, expiresAtIso) => {
              const enc = await encryptSecret(newTok, secret);
              await env.DB.prepare(
                'UPDATE storages SET token_enc = ?, token_expires_at = ?, updated_at = ? WHERE id = ?'
              )
                .bind(enc, expiresAtIso, utcNowSql(), row.id)
                .run();
            }
          : undefined,
    });
  }

  throw new Error('不支持的存储类型');
}

export function isBusinessAllowedForType(business: BusinessKey, type: StorageType): boolean {
  const meta = BUSINESS_LIST.find((b) => b.key === business);
  if (!meta) return false;
  return meta.allowedTypes.includes(type);
}

export interface ResolvedPostStorage {
  storageId: number;
  storageName: string;
  mode: 's3' | 'r2_native';
  rootPrefix: string;
  s3Driver?: S3Driver;
  r2Driver?: R2NativeDriver;
  uploadOrigin?: string;
  fallbackNotice?: string;
}

/**
 * 解析「文章附件」当前可用存储：
 * 1. 优先读取 storage_bindings(business='post') 绑定的已启用 S3/R2 兼容空间（支持浏览器预签名直传）
 * 2. 若尚未绑定外部 S3，则自动回退到内置 R2 绑定（env.R2），确保开箱即可粘贴截图/上传附件
 */
export async function resolvePostStorage(env: Bindings): Promise<ResolvedPostStorage | null> {
  if (!env.DB) return null;

  const bound = await env.DB.prepare(
    `SELECT sb.storage_id, sb.root AS bind_root, s.*
     FROM storage_bindings sb
     INNER JOIN storages s ON s.id = sb.storage_id
     WHERE sb.business = 'post' AND s.status != 0
     LIMIT 1`
  ).first<StorageRow & { bind_root: string }>();

  if (bound && bound.type === 's3') {
    const fullRoot = joinPath(cleanPath(bound.root), cleanPath(bound.bind_root || 'posts'));
    const driver = (await createDriverFromRow(env, bound, '')) as S3Driver;
    return {
      storageId: Number(bound.id),
      storageName: bound.name,
      mode: 's3',
      rootPrefix: fullRoot,
      s3Driver: driver,
      uploadOrigin: driver.getUploadOrigin(),
    };
  }

  const openlistNotice =
    bound && bound.type === 'openlist'
      ? `文章业务当前绑定了 OpenList「${bound.name}」，编辑器粘贴/拖拽上传已自动改用内置 R2 存储（如需外链直传请改绑 S3/R2 存储空间）。`
      : undefined;

  if (env.R2) {
    const r2Row =
      bound && bound.type === 'r2_native'
        ? bound
        : await env.DB.prepare(
            "SELECT * FROM storages WHERE type = 'r2_native' ORDER BY id ASC LIMIT 1"
          ).first<StorageRow>();
    const bindSub = bound && bound.type === 'r2_native' ? cleanPath(bound.bind_root || 'posts') : 'posts';
    const r2Root = joinPath(cleanPath(r2Row?.root || ''), bindSub);
    return {
      storageId: Number(r2Row?.id || 0),
      storageName: r2Row?.name || '内置 R2 存储',
      mode: 'r2_native',
      rootPrefix: r2Root,
      r2Driver: new R2NativeDriver(env.R2, ''),
      fallbackNotice: openlistNotice,
    };
  }

  return null;
}

/** 计算文章附件公开访问地址（S3 返回直链，内置 R2 返回同源 /api/media/attachment/:id） */
export async function resolveAttachmentPublicUrl(
  env: Bindings,
  att: Pick<AttachmentRow, 'id' | 'storage_id' | 'path'>
): Promise<string> {
  if (!att.storage_id || !env.DB) {
    return `/api/media/attachment/${att.id}`;
  }
  const row = await getStorageRow(env.DB, Number(att.storage_id));
  if (!row || row.type === 'r2_native') {
    return `/api/media/attachment/${att.id}`;
  }
  if (row.type === 's3') {
    const driver = (await createDriverFromRow(env, row, '')) as S3Driver;
    return driver.getPublicUrl(att.path);
  }
  return `/api/media/attachment/${att.id}`;
}

/** 删除存储端实际文件（容错，不因远端已删而报错） */
export async function deleteAttachmentObject(
  env: Bindings,
  att: Pick<AttachmentRow, 'storage_id' | 'path'>
): Promise<void> {
  if (!att.path || !env.DB) return;
  try {
    if (!att.storage_id) {
      if (env.R2) await new R2NativeDriver(env.R2, '').deleteObject(att.path);
      return;
    }
    const row = await getStorageRow(env.DB, Number(att.storage_id));
    if (!row) return;
    if (row.type === 'r2_native' && env.R2) {
      await new R2NativeDriver(env.R2, '').deleteObject(att.path);
    } else if (row.type === 's3') {
      const driver = (await createDriverFromRow(env, row, '')) as S3Driver;
      await driver.deleteObject(att.path);
    }
  } catch {
    // 远端删除失败时不阻断数据库记录清理
  }
}
