import type { Bindings } from '../types';
import { hashPassword } from './crypto';
import { utcNowSql } from './lunar';

let isolateBootstrapped = false;

/**
 * 首次启动自动初始化（完全替代旧版四步网页安装向导）：
 * 1. 若 users 表为空且已配置 INIT_ADMIN_PASS，自动创建首个管理员账号；
 * 2. 若 settings 表无 installed_at，自动写入建站时间（用于首页「本站已稳定运行 X 天」）；
 * 3. 若 storages 表为空，自动注册「Cloudflare R2（内置绑定）」并默认绑定 backup 业务。
 *
 * 注：一旦完成一次初始化即在当前 Worker 实例内缓存状态，后续请求零额外写库。
 */
export async function ensureBootstrapped(env: Bindings): Promise<boolean> {
  if (isolateBootstrapped) return true;
  if (!env.DB) return false;

  try {
    const now = utcNowSql();

    // 1. 写入建站时间（若尚未记录）
    await env.DB.prepare(
      'INSERT OR IGNORE INTO settings (name, value, updated_at) VALUES (?, ?, ?)'
    )
      .bind('installed_at', now, now)
      .run();

    // 2. 自动创建首个管理员（仅当 users 表为空时执行，之后修改环境变量不会覆盖已建账号）
    const userRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM users').first<{
      cnt: number;
    }>();
    const userCount = Number(userRow?.cnt ?? 0);

    if (userCount === 0) {
      const initUser = (env.INIT_ADMIN_USER || 'admin').trim();
      const initPass = (env.INIT_ADMIN_PASS || '').trim();
      if (initUser && initPass.length >= 6) {
        const hash = await hashPassword(initPass);
        await env.DB.prepare(
          'INSERT OR IGNORE INTO users (username, password_hash, token_version, created_at, updated_at) VALUES (?, ?, 1, ?, ?)'
        )
          .bind(initUser, hash, now, now)
          .run();
      }
    }

    // 3. 初始化默认原生 R2 存储空间（专用于 Cron 定时备份 JSON 与导航图标转存）
    const storageRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM storages').first<{
      cnt: number;
    }>();
    if (Number(storageRow?.cnt ?? 0) === 0) {
      const insertRes = await env.DB.prepare(
        'INSERT INTO storages (name, type, config, root, status, remark, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)'
      )
        .bind(
          '内置 R2 存储（备份与图标）',
          'r2_native',
          '{}',
          '',
          'Cloudflare Workers 原生 R2 绑定，用于定时数据库备份与导航图标转存',
          now,
          now
        )
        .run();

      const storageId = Number(insertRes.meta?.last_row_id ?? 0);
      if (storageId > 0) {
        await env.DB.prepare(
          'INSERT OR IGNORE INTO storage_bindings (business, storage_id, root) VALUES (?, ?, ?)'
        )
          .bind('backup', storageId, 'backups')
          .run();
      }
    }

    isolateBootstrapped = true;
    return true;
  } catch {
    // 数据库尚未执行 0001_init.sql 迁移时，静默返回 false，由入口优雅渲染页面
    return false;
  }
}
