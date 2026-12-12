/**
 * 后台存储中心 API：存储空间 CRUD、测试连接、启停、删除、4 大业务绑定、目录浏览与新建目录
 */
import { Hono } from 'hono';
import type { AppEnv, BusinessKey, StorageRow, StorageType } from '../../types';
import { requireAdminApi } from '../../lib/auth';
import { utcNowSql } from '../../lib/lunar';
import { cleanPath, joinPath } from '../../lib/storage/path';
import {
  buildEncryptedConfig,
  BUSINESS_LIST,
  createDriverFromRow,
  getStorageRow,
  isBusinessAllowedForType,
  listStoragesWithBindings,
} from '../../lib/storage/manager';

export const storageApiRoute = new Hono<AppEnv>();

storageApiRoute.use('*', requireAdminApi);

const VALID_TYPES = new Set<StorageType>(['r2_native', 's3', 'openlist']);
const VALID_BUSINESSES = new Set<BusinessKey>(['post', 'album', 'drive', 'backup']);

storageApiRoute.get('/list', async (c) => {
  const data = await listStoragesWithBindings(c.env.DB);
  return c.json({ ok: true, ...data });
});

storageApiRoute.post('/save', async (c) => {
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const id = Number(body.id || 0);
  const name = String(body.name || '').trim();
  const type = String(body.type || '').trim() as StorageType;
  const remark = String(body.remark || '').trim().slice(0, 200);
  const cfgInput =
    body.config && typeof body.config === 'object' ? (body.config as Record<string, unknown>) : {};

  if (!name || name.length > 60) {
    return c.json({ ok: false, error: '请填写存储空间名称（1～60 字）' }, 400);
  }
  if (!VALID_TYPES.has(type)) {
    return c.json({ ok: false, error: '不支持的存储类型' }, 400);
  }

  let root = '';
  try {
    root = cleanPath(String(body.root || ''));
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : '根目录格式无效' }, 400);
  }

  const appSecret = (c.env.APP_SECRET || '').trim();
  const existing = id > 0 ? await getStorageRow(c.env.DB, id) : null;
  if (id > 0 && !existing) {
    return c.json({ ok: false, error: '未找到要编辑的存储空间' }, 404);
  }
  if (existing && existing.type === 'r2_native' && type !== 'r2_native') {
    return c.json({ ok: false, error: '内置 R2 绑定不允许变更驱动类型' }, 400);
  }

  try {
    const configJson = await buildEncryptedConfig(type, cfgInput, existing, appSecret);
    const now = utcNowSql();

    let savedId = id;
    if (existing) {
      // 修改凭证后清除 OpenList 缓存 token，下次自动刷新
      await c.env.DB.prepare(
        `UPDATE storages
         SET name = ?, type = ?, config = ?, root = ?, remark = ?, token_enc = '', token_expires_at = NULL, updated_at = ?
         WHERE id = ?`
      )
        .bind(name, type, configJson, root, remark, now, existing.id)
        .run();
    } else {
      const res = await c.env.DB.prepare(
        `INSERT INTO storages (name, type, config, root, status, remark, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
      )
        .bind(name, type, configJson, root, remark, now, now)
        .run();
      savedId = Number(res.meta?.last_row_id || 0);
    }

    const data = await listStoragesWithBindings(c.env.DB);
    return c.json({ ok: true, id: savedId, message: '存储空间已保存', ...data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '保存存储空间失败';
    return c.json({ ok: false, error: msg }, 400);
  }
});

storageApiRoute.post('/test', async (c) => {
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const id = Number(body.id || 0);
  const existing = id > 0 ? await getStorageRow(c.env.DB, id) : null;
  const hasInlineConfig = body.config && typeof body.config === 'object';

  try {
    let rowToTest: StorageRow;
    if (hasInlineConfig) {
      const type = String(body.type || existing?.type || '').trim() as StorageType;
      if (!VALID_TYPES.has(type)) {
        return c.json({ ok: false, error: '不支持的存储类型' }, 400);
      }
      const root = cleanPath(String(body.root ?? existing?.root ?? ''));
      const configJson = await buildEncryptedConfig(
        type,
        body.config as Record<string, unknown>,
        existing,
        (c.env.APP_SECRET || '').trim()
      );
      rowToTest = {
        id: existing ? existing.id : 0,
        name: String(body.name || existing?.name || '测试配置'),
        type,
        config: configJson,
        root,
        status: existing ? existing.status : 1,
        remark: '',
        token_enc: '',
        token_expires_at: null,
        created_at: '',
        updated_at: '',
      };
    } else if (existing) {
      rowToTest = existing;
    } else {
      return c.json({ ok: false, error: '请提供要测试的存储空间 ID 或配置参数' }, 400);
    }

    const driver = await createDriverFromRow(c.env, rowToTest);
    const result = await driver.test();

    // 针对已入库且未手动停用的空间，同步回写在线/离线探测状态
    if (existing && !hasInlineConfig && Number(existing.status) !== 0) {
      const nextStatus = result.ok ? 1 : -1;
      await c.env.DB.prepare('UPDATE storages SET status = ?, updated_at = ? WHERE id = ?')
        .bind(nextStatus, utcNowSql(), existing.id)
        .run();
    }

    return c.json({
      ok: result.ok,
      message: result.message,
      error: result.ok ? undefined : result.message,
      status: result.ok ? 1 : -1,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '连接测试失败';
    return c.json({ ok: false, error: msg, message: msg }, 400);
  }
});

storageApiRoute.post('/toggle', async (c) => {
  let body: { id?: number };
  try {
    body = (await c.req.json()) as { id?: number };
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const id = Number(body.id || 0);
  const row = await getStorageRow(c.env.DB, id);
  if (!row) {
    return c.json({ ok: false, error: '存储空间不存在' }, 404);
  }

  const nextStatus = Number(row.status) === 0 ? 1 : 0;
  if (nextStatus === 0) {
    const used = await c.env.DB.prepare(
      'SELECT business FROM storage_bindings WHERE storage_id = ?'
    )
      .bind(id)
      .all<{ business: BusinessKey }>();
    if ((used.results || []).length > 0) {
      const labels = used.results
        .map((r) => BUSINESS_LIST.find((b) => b.key === r.business)?.label || r.business)
        .join('、');
      return c.json(
        { ok: false, error: `该空间正被【${labels}】绑定使用，请先切换绑定后再停用` },
        400
      );
    }
  }

  await c.env.DB.prepare('UPDATE storages SET status = ?, updated_at = ? WHERE id = ?')
    .bind(nextStatus, utcNowSql(), id)
    .run();

  const data = await listStoragesWithBindings(c.env.DB);
  return c.json({
    ok: true,
    status: nextStatus,
    message: nextStatus === 1 ? '已启用该存储空间' : '已停用该存储空间',
    ...data,
  });
});

storageApiRoute.post('/delete', async (c) => {
  let body: { id?: number };
  try {
    body = (await c.req.json()) as { id?: number };
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const id = Number(body.id || 0);
  const row = await getStorageRow(c.env.DB, id);
  if (!row) {
    return c.json({ ok: false, error: '存储空间不存在' }, 404);
  }
  if (row.type === 'r2_native') {
    return c.json({ ok: false, error: '内置 R2 绑定为系统保留空间，不可删除' }, 400);
  }

  const used = await c.env.DB.prepare(
    'SELECT business FROM storage_bindings WHERE storage_id = ?'
  )
    .bind(id)
    .all<{ business: BusinessKey }>();
  if ((used.results || []).length > 0) {
    const labels = used.results
      .map((r) => BUSINESS_LIST.find((b) => b.key === r.business)?.label || r.business)
      .join('、');
    return c.json(
      { ok: false, error: `该空间正被【${labels}】绑定使用，请先解除或更换绑定` },
      400
    );
  }

  await c.env.DB.prepare('DELETE FROM storages WHERE id = ?').bind(id).run();
  const data = await listStoragesWithBindings(c.env.DB);
  return c.json({ ok: true, message: '已删除存储空间', ...data });
});

storageApiRoute.post('/bind', async (c) => {
  let body: { business?: string; storage_id?: number; root?: string };
  try {
    body = (await c.req.json()) as { business?: string; storage_id?: number; root?: string };
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const business = String(body.business || '').trim() as BusinessKey;
  const storageId = Number(body.storage_id || 0);
  if (!VALID_BUSINESSES.has(business)) {
    return c.json({ ok: false, error: '不支持的业务类型' }, 400);
  }

  let root = '';
  try {
    root = cleanPath(String(body.root || ''));
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : '目录路径无效' }, 400);
  }

  if (storageId === 0) {
    await c.env.DB.prepare('DELETE FROM storage_bindings WHERE business = ?').bind(business).run();
    const data = await listStoragesWithBindings(c.env.DB);
    return c.json({ ok: true, message: '已解除该业务存储绑定', ...data });
  }

  const storage = await getStorageRow(c.env.DB, storageId);
  if (!storage) {
    return c.json({ ok: false, error: '所选存储空间不存在' }, 404);
  }
  if (Number(storage.status) === 0) {
    return c.json({ ok: false, error: '该存储空间已停用，请先启用后再绑定' }, 400);
  }
  if (!isBusinessAllowedForType(business, storage.type)) {
    if (storage.type === 'r2_native') {
      return c.json(
        {
          ok: false,
          error:
            'Workers 内置 R2 绑定专用于定时备份与导航图标；文章/相册/网盘直传请新增一条「S3 / R2 直传」空间并填入 R2 S3 API 凭证',
        },
        400
      );
    }
    return c.json({ ok: false, error: '当前业务不支持绑定该类型存储空间' }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO storage_bindings (business, storage_id, root)
     VALUES (?, ?, ?)
     ON CONFLICT(business) DO UPDATE SET storage_id = excluded.storage_id, root = excluded.root`
  )
    .bind(business, storageId, root)
    .run();

  const data = await listStoragesWithBindings(c.env.DB);
  return c.json({ ok: true, message: '存放目录已保存', ...data });
});

storageApiRoute.post('/browse', async (c) => {
  let body: { storage_id?: number; dir?: string; include_files?: boolean };
  try {
    body = (await c.req.json()) as { storage_id?: number; dir?: string; include_files?: boolean };
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const storageId = Number(body.storage_id || 0);
  const row = await getStorageRow(c.env.DB, storageId);
  if (!row) {
    return c.json({ ok: false, error: '存储空间不存在' }, 404);
  }

  let dir = '';
  try {
    dir = cleanPath(String(body.dir || ''));
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : '目录路径无效' }, 400);
  }

  try {
    const driver = await createDriverFromRow(c.env, row);
    const listed = await driver.list(dir);
    return c.json({
      ok: true,
      storage: { id: row.id, name: row.name, type: row.type, root: row.root },
      path: listed.path,
      dirs: listed.dirs,
      files: body.include_files ? listed.files : [],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '读取目录失败';
    return c.json({ ok: false, error: msg }, 400);
  }
});

storageApiRoute.post('/mkdir', async (c) => {
  let body: { storage_id?: number; parent_dir?: string; name?: string };
  try {
    body = (await c.req.json()) as { storage_id?: number; parent_dir?: string; name?: string };
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const storageId = Number(body.storage_id || 0);
  const row = await getStorageRow(c.env.DB, storageId);
  if (!row) {
    return c.json({ ok: false, error: '存储空间不存在' }, 404);
  }

  const rawName = String(body.name || '').trim();
  if (!rawName || /[\\/:*?"<>|]/.test(rawName)) {
    return c.json({ ok: false, error: '目录名称不能为空，且不可包含 / \\ : * ? " < > |' }, 400);
  }

  let targetDir = '';
  try {
    targetDir = joinPath(String(body.parent_dir || ''), rawName);
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : '目录路径无效' }, 400);
  }

  try {
    const driver = await createDriverFromRow(c.env, row);
    await driver.mkdir(targetDir);
    return c.json({ ok: true, path: targetDir, message: `已创建目录「${rawName}」` });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '创建目录失败';
    return c.json({ ok: false, error: msg }, 400);
  }
});
