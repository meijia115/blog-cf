/**
 * 文章全链路 API 路由：
 * 1. postsAdminApiRoute (/api/admin/posts/*)：文章保存/删除/置顶/批量改分类/批量删除/批量导出/预览、分类管理、附件直传与兜底上传
 * 2. postsPublicApiRoute (/api/*)：加密文章口令解锁、内置 R2 文章附件静态读取
 */
import { Hono } from 'hono';
import type {
  AppEnv,
  AttachmentRow,
  CategoryRow,
  PostRow,
  PostStatus,
  PostVisibility,
} from '../../types';
import {
  grantPostUnlock,
  isPostUnlocked,
  requireAdminApi,
  verifyCsrfRequest,
} from '../../lib/auth';
import { hashPassword, randomHex, verifyPassword } from '../../lib/crypto';
import { getZonedParts, localDateTimeToUtcSql, utcNowSql } from '../../lib/lunar';
import { countArticleWords, extractExcerpt, renderMarkdown } from '../../lib/markdown';
import {
  deleteAttachmentObject,
  resolveAttachmentPublicUrl,
  resolvePostStorage,
} from '../../lib/storage/manager';
import { cleanPath, humanSize, joinPath } from '../../lib/storage/path';

const MAX_PINNED_POSTS = 2;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15MB（Worker 兜底上传上限；直传 S3 同样建议 <=15MB）

function normalizeTags(raw: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of (raw || '').split(/[,，\n]/)) {
    const tag = part.trim().replace(/^#/, '').slice(0, 24);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
    if (out.length >= 12) break;
  }
  return out.join(',');
}

function slugifyCategory(name: string, rawSlug?: string): string {
  const src = (rawSlug || '').trim() || name.trim();
  const ascii = src
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return ascii || `cat-${randomHex(4)}`;
}

function sanitizeFileName(name: string): string {
  const base = (name || 'file').replace(/[\\/\0\r\n]+/g, '_').trim();
  return base.slice(0, 120) || 'file';
}

function buildAttachmentObjectPath(rootPrefix: string, fileName: string, timeZone: string): string {
  const parts = getZonedParts(new Date(), timeZone);
  const ym = `${parts.year}/${String(parts.month).padStart(2, '0')}`;
  const cleanName = sanitizeFileName(fileName);
  const extMatch = cleanName.match(/(\.[a-zA-Z0-9]{1,10})$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';
  const uniq = `${Date.now().toString(36)}_${randomHex(4)}${ext}`;
  return joinPath(cleanPath(rootPrefix), ym, uniq);
}

function isImageMime(mime: string, name: string): boolean {
  if (/^image\//i.test(mime)) return true;
  return /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(name);
}

/* ==================== 后台文章与附件管理 API ==================== */

export const postsAdminApiRoute = new Hono<AppEnv>();

postsAdminApiRoute.use('*', requireAdminApi);

/** 1. 保存文章（新建 / 更新 / 自动保存草稿） */
postsAdminApiRoute.post('/save', async (c) => {
  const db = c.env.DB;
  const settings = c.get('settings');
  const body = (await c.req.json().catch(() => ({}))) as {
    id?: number;
    title?: string;
    content?: string;
    category_id?: number | null;
    status?: string;
    visibility?: string;
    password?: string;
    is_pinned?: number | boolean;
    weather?: string;
    mood?: string;
    excerpt?: string;
    tags?: string;
    published_at_local?: string;
    is_autosave?: boolean;
    attachment_ids?: number[];
  };

  const id = Number(body.id || 0);
  const isAutosave = Boolean(body.is_autosave);
  let title = String(body.title || '').trim().slice(0, 180);
  const content = String(body.content || '');
  if (!title) {
    if (isAutosave) {
      title = '无题草稿';
    } else {
      return c.json({ ok: false, error: '请先填写文章标题' }, 400);
    }
  }

  const existing = id > 0
    ? await db.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first<PostRow>()
    : null;
  if (id > 0 && !existing) {
    return c.json({ ok: false, error: '目标文章不存在或已被删除' }, 404);
  }

  const status: PostStatus = body.status === 'published' ? 'published' : 'draft';
  const visibility: PostVisibility =
    body.visibility === 'password' || body.visibility === 'private' ? body.visibility : 'public';
  const isPinned = body.is_pinned ? 1 : 0;

  // 置顶数量上限校验（最多 2 篇）
  if (isPinned === 1 && (!existing || Number(existing.is_pinned) !== 1)) {
    const pinnedCount = await db
      .prepare('SELECT COUNT(*) AS cnt FROM posts WHERE is_pinned = 1 AND id != ?')
      .bind(id)
      .first<{ cnt: number }>();
    if (Number(pinnedCount?.cnt || 0) >= MAX_PINNED_POSTS) {
      return c.json(
        { ok: false, error: `最多同时置顶 ${MAX_PINNED_POSTS} 篇文章，请先取消其他置顶文章` },
        400
      );
    }
  }

  // 分类校验
  let categoryId: number | null = Number(body.category_id || 0) || null;
  if (categoryId) {
    const cat = await db
      .prepare("SELECT id FROM categories WHERE id = ? AND type = 'post'")
      .bind(categoryId)
      .first<{ id: number }>();
    if (!cat) categoryId = null;
  }

  // 密码可见性处理（PBKDF2-SHA256）
  let passwordHash = existing?.password_hash || '';
  const rawPassword = String(body.password || '').trim();
  if (visibility === 'password') {
    if (rawPassword) {
      if (rawPassword.length < 2 || rawPassword.length > 64) {
        return c.json({ ok: false, error: '访问口令长度需在 2～64 位之间' }, 400);
      }
      passwordHash = await hashPassword(rawPassword);
    } else if (!passwordHash) {
      if (!isAutosave) {
        return c.json({ ok: false, error: '密码可见文章请设置访问口令' }, 400);
      }
    }
  } else {
    passwordHash = '';
  }

  const now = utcNowSql();
  const parsedPub = localDateTimeToUtcSql(body.published_at_local, settings.timezone);
  const publishedAt = parsedPub || existing?.published_at || now;

  const weather = String(body.weather || '').trim().slice(0, 20);
  const mood = String(body.mood || '').trim().slice(0, 20);
  const tags = normalizeTags(String(body.tags || ''));
  const manualExcerpt = String(body.excerpt || '').trim().slice(0, 260);
  const excerpt = manualExcerpt || extractExcerpt(content, 140);
  const rendered = renderMarkdown(content);

  let savedId = id;
  if (existing) {
    await db
      .prepare(
        `UPDATE posts
         SET category_id = ?, title = ?, content = ?, content_html = ?, excerpt = ?, tags = ?,
             status = ?, visibility = ?, password_hash = ?, is_pinned = ?,
             weather = ?, mood = ?, published_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(
        categoryId,
        title,
        content,
        rendered.html,
        excerpt,
        tags,
        status,
        visibility,
        passwordHash,
        isPinned,
        weather,
        mood,
        publishedAt,
        now,
        id
      )
      .run();
  } else {
    const insertRes = await db
      .prepare(
        `INSERT INTO posts (
          category_id, title, content, content_html, excerpt, tags,
          status, visibility, password_hash, is_pinned,
          weather, mood, views, comment_count, published_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`
      )
      .bind(
        categoryId,
        title,
        content,
        rendered.html,
        excerpt,
        tags,
        status,
        visibility,
        passwordHash,
        isPinned,
        weather,
        mood,
        publishedAt,
        now,
        now
      )
      .run();
    savedId = Number(insertRes.meta.last_row_id || 0);
  }

  // 关联本次撰写期间上传的暂存附件
  if (savedId > 0 && Array.isArray(body.attachment_ids) && body.attachment_ids.length > 0) {
    const cleanIds = body.attachment_ids
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 50);
    if (cleanIds.length > 0) {
      const placeholders = cleanIds.map(() => '?').join(',');
      await db
        .prepare(
          `UPDATE attachments SET owner_id = ?, updated_at = ?
           WHERE owner_type = 'post' AND owner_id = 0 AND id IN (${placeholders})`
        )
        .bind(savedId, now, ...cleanIds)
        .run();
    }
  }

  const isScheduled = status === 'published' && publishedAt > now;
  const msg = isAutosave
    ? '已自动暂存至云端'
    : status === 'draft'
      ? '草稿已保存'
      : isScheduled
        ? '已设定定时发布'
        : '文章已发布';

  return c.json({
    ok: true,
    id: savedId,
    status,
    is_scheduled: isScheduled,
    password_set: Boolean(passwordHash),
    updated_at: now,
    message: msg,
  });
});

/** 2. Markdown 实时分栏预览渲染 */
postsAdminApiRoute.post('/preview', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { content?: string };
  const content = String(body.content || '');
  const { html, toc } = renderMarkdown(content);
  const { words, minutes } = countArticleWords(content);
  return c.json({ ok: true, html, toc, words, minutes });
});

/** 3. 单篇置顶切换（最多 2 篇） */
postsAdminApiRoute.post('/pin', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as { id?: number };
  const id = Number(body.id || 0);
  if (!id) return c.json({ ok: false, error: '文章编号无效' }, 400);

  const row = await db
    .prepare('SELECT id, is_pinned FROM posts WHERE id = ?')
    .bind(id)
    .first<{ id: number; is_pinned: number }>();
  if (!row) return c.json({ ok: false, error: '文章不存在' }, 404);

  const nextPin = Number(row.is_pinned) === 1 ? 0 : 1;
  if (nextPin === 1) {
    const pinned = await db
      .prepare('SELECT COUNT(*) AS cnt FROM posts WHERE is_pinned = 1 AND id != ?')
      .bind(id)
      .first<{ cnt: number }>();
    if (Number(pinned?.cnt || 0) >= MAX_PINNED_POSTS) {
      return c.json(
        { ok: false, error: `最多同时置顶 ${MAX_PINNED_POSTS} 篇文章，请先取消其他置顶` },
        400
      );
    }
  }

  await db
    .prepare('UPDATE posts SET is_pinned = ?, updated_at = ? WHERE id = ?')
    .bind(nextPin, utcNowSql(), id)
    .run();

  return c.json({
    ok: true,
    is_pinned: nextPin,
    message: nextPin === 1 ? '已置顶该文章' : '已取消置顶',
  });
});

/** 4. 删除单篇文章（连带清理附件与评论） */
postsAdminApiRoute.post('/delete', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as { id?: number };
  const id = Number(body.id || 0);
  if (!id) return c.json({ ok: false, error: '文章编号无效' }, 400);

  const atts = await db
    .prepare("SELECT id, storage_id, path FROM attachments WHERE owner_type = 'post' AND owner_id = ?")
    .bind(id)
    .all<Pick<AttachmentRow, 'id' | 'storage_id' | 'path'>>();

  for (const att of atts.results || []) {
    await deleteAttachmentObject(c.env, att);
  }

  await db.batch([
    db.prepare("DELETE FROM attachments WHERE owner_type = 'post' AND owner_id = ?").bind(id),
    db.prepare("DELETE FROM comments WHERE target_type = 'post' AND target_id = ?").bind(id),
    db.prepare('DELETE FROM posts WHERE id = ?').bind(id),
  ]);

  return c.json({ ok: true, message: '文章及其关联附件已删除' });
});

/** 5. 批量修改文章分类 */
postsAdminApiRoute.post('/batch-category', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as {
    ids?: number[];
    category_id?: number | null;
  };
  const ids = (Array.isArray(body.ids) ? body.ids : [])
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 100);
  if (ids.length === 0) {
    return c.json({ ok: false, error: '请先勾选至少一篇文章' }, 400);
  }

  let categoryId: number | null = Number(body.category_id || 0) || null;
  if (categoryId) {
    const cat = await db
      .prepare("SELECT id FROM categories WHERE id = ? AND type = 'post'")
      .bind(categoryId)
      .first<{ id: number }>();
    if (!cat) return c.json({ ok: false, error: '目标分类不存在' }, 404);
  }

  const placeholders = ids.map(() => '?').join(',');
  await db
    .prepare(`UPDATE posts SET category_id = ?, updated_at = ? WHERE id IN (${placeholders})`)
    .bind(categoryId, utcNowSql(), ...ids)
    .run();

  return c.json({ ok: true, count: ids.length, message: `已更新 ${ids.length} 篇文章的分类` });
});

/** 6. 批量删除文章 */
postsAdminApiRoute.post('/batch-delete', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as { ids?: number[] };
  const ids = (Array.isArray(body.ids) ? body.ids : [])
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 100);
  if (ids.length === 0) {
    return c.json({ ok: false, error: '请先勾选需要删除的文章' }, 400);
  }

  const placeholders = ids.map(() => '?').join(',');
  const atts = await db
    .prepare(
      `SELECT id, storage_id, path FROM attachments WHERE owner_type = 'post' AND owner_id IN (${placeholders})`
    )
    .bind(...ids)
    .all<Pick<AttachmentRow, 'id' | 'storage_id' | 'path'>>();

  for (const att of atts.results || []) {
    await deleteAttachmentObject(c.env, att);
  }

  await db.batch([
    db
      .prepare(`DELETE FROM attachments WHERE owner_type = 'post' AND owner_id IN (${placeholders})`)
      .bind(...ids),
    db
      .prepare(`DELETE FROM comments WHERE target_type = 'post' AND target_id IN (${placeholders})`)
      .bind(...ids),
    db.prepare(`DELETE FROM posts WHERE id IN (${placeholders})`).bind(...ids),
  ]);

  return c.json({ ok: true, count: ids.length, message: `已批量删除 ${ids.length} 篇文章` });
});

/** 7. 批量导出为带 YAML Frontmatter 的 Markdown 文件 */
postsAdminApiRoute.post('/batch-export', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as { ids?: number[] };
  const ids = (Array.isArray(body.ids) ? body.ids : [])
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 50);
  if (ids.length === 0) {
    return c.json({ ok: false, error: '请先勾选需要导出的文章' }, 400);
  }

  const placeholders = ids.map(() => '?').join(',');
  const rows = await db
    .prepare(
      `SELECT p.*, c.name AS category_name
       FROM posts p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id IN (${placeholders})
       ORDER BY p.published_at DESC, p.id DESC`
    )
    .bind(...ids)
    .all<PostRow & { category_name?: string | null }>();

  const files = (rows.results || []).map((p) => {
    const safeTitle = (p.title || `post-${p.id}`).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
    const datePrefix = (p.published_at || p.created_at || '').slice(0, 10) || 'undated';
    const frontmatter = [
      '---',
      `title: "${(p.title || '').replace(/"/g, '\\"')}"`,
      `date: "${p.published_at || p.created_at}"`,
      p.category_name ? `category: "${p.category_name.replace(/"/g, '\\"')}"` : '',
      p.tags ? `tags: [${p.tags.split(',').map((t) => `"${t.trim()}"`).join(', ')}]` : '',
      p.weather ? `weather: "${p.weather}"` : '',
      p.mood ? `mood: "${p.mood}"` : '',
      `status: "${p.status}"`,
      `visibility: "${p.visibility}"`,
      '---',
      '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      filename: `${datePrefix}-${safeTitle}.md`,
      content: `${frontmatter}\n${p.content || ''}\n`,
    };
  });

  return c.json({ ok: true, files });
});

/* ==================== 文章分类管理 API ==================== */

postsAdminApiRoute.post('/categories/save', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as {
    id?: number;
    name?: string;
    slug?: string;
    sort?: number;
  };
  const id = Number(body.id || 0);
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) return c.json({ ok: false, error: '请输入分类名称' }, 400);

  const sort = Math.max(-999, Math.min(9999, Math.floor(Number(body.sort || 0))));
  let slug = slugifyCategory(name, body.slug);
  const now = utcNowSql();

  // 检查 slug 唯一性
  const dup = await db
    .prepare("SELECT id FROM categories WHERE type = 'post' AND slug = ? AND id != ?")
    .bind(slug, id)
    .first<{ id: number }>();
  if (dup) {
    slug = `${slug}-${randomHex(2)}`;
  }

  let savedId = id;
  if (id > 0) {
    const existing = await db
      .prepare("SELECT id FROM categories WHERE id = ? AND type = 'post'")
      .bind(id)
      .first<{ id: number }>();
    if (!existing) return c.json({ ok: false, error: '分类不存在' }, 404);
    await db
      .prepare('UPDATE categories SET name = ?, slug = ?, sort = ?, updated_at = ? WHERE id = ?')
      .bind(name, slug, sort, now, id)
      .run();
  } else {
    const res = await db
      .prepare(
        `INSERT INTO categories (type, name, slug, path, sort, visibility, created_at, updated_at)
         VALUES ('post', ?, ?, '', ?, 'public', ?, ?)`
      )
      .bind(name, slug, sort, now, now)
      .run();
    savedId = Number(res.meta.last_row_id || 0);
  }

  const categories = await db
    .prepare(
      `SELECT c.*, COUNT(p.id) AS post_count
       FROM categories c
       LEFT JOIN posts p ON p.category_id = c.id
       WHERE c.type = 'post'
       GROUP BY c.id
       ORDER BY c.sort DESC, c.id ASC`
    )
    .all<CategoryRow & { post_count: number }>();

  return c.json({
    ok: true,
    id: savedId,
    categories: categories.results || [],
    message: id > 0 ? '分类已更新' : '分类已创建',
  });
});

postsAdminApiRoute.post('/categories/delete', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as { id?: number };
  const id = Number(body.id || 0);
  if (!id) return c.json({ ok: false, error: '分类编号无效' }, 400);

  await db.batch([
    db.prepare('UPDATE posts SET category_id = NULL WHERE category_id = ?').bind(id),
    db.prepare("DELETE FROM categories WHERE id = ? AND type = 'post'").bind(id),
  ]);

  return c.json({ ok: true, message: '分类已删除，原属文章已归入未分类' });
});

postsAdminApiRoute.post('/categories/batch-delete', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as { ids?: number[] };
  const ids = (Array.isArray(body.ids) ? body.ids : [])
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 50);
  if (ids.length === 0) return c.json({ ok: false, error: '请先勾选要删除的分类' }, 400);

  const placeholders = ids.map(() => '?').join(',');
  await db.batch([
    db.prepare(`UPDATE posts SET category_id = NULL WHERE category_id IN (${placeholders})`).bind(...ids),
    db
      .prepare(`DELETE FROM categories WHERE type = 'post' AND id IN (${placeholders})`)
      .bind(...ids),
  ]);

  return c.json({ ok: true, count: ids.length, message: `已批量删除 ${ids.length} 个分类` });
});

/* ==================== 文章附件管理与直传/兜底上传 API ==================== */

postsAdminApiRoute.get('/attachments/list', async (c) => {
  const db = c.env.DB;
  const postId = Number(c.req.query('post_id') || 0);
  if (!postId || postId < 0) {
    return c.json({ ok: true, attachments: [] });
  }

  const rows = await db
    .prepare(
      `SELECT id, owner_type, owner_id, storage_id, path, name, size, mime, created_at, updated_at
       FROM attachments
       WHERE owner_type = 'post' AND owner_id = ?
       ORDER BY created_at DESC, id DESC`
    )
    .bind(postId)
    .all<AttachmentRow>();

  const attachments = await Promise.all(
    (rows.results || []).map(async (row) => {
      const url = await resolveAttachmentPublicUrl(c.env, row);
      return {
        ...row,
        url,
        size_text: humanSize(Number(row.size || 0)),
        is_image: isImageMime(row.mime || '', row.name || ''),
      };
    })
  );

  return c.json({ ok: true, attachments });
});

/** 获取直传预签名地址（S3 空间返回 putUrl，内置 R2 返回兜底上传地址） */
postsAdminApiRoute.post('/attachments/presign', async (c) => {
  const settings = c.get('settings');
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    size?: number;
    mime?: string;
  };
  const name = sanitizeFileName(String(body.name || 'image.png'));
  const size = Math.max(0, Math.floor(Number(body.size || 0)));
  if (size > MAX_UPLOAD_BYTES) {
    return c.json({ ok: false, error: '单个附件不能超过 15 MB' }, 400);
  }

  const resolved = await resolvePostStorage(c.env);
  if (!resolved) {
    return c.json(
      { ok: false, error: '未检测到可用存储空间，请先在「系统设置 → 存储设置」绑定存储或检查 R2 绑定' },
      400
    );
  }

  const objPath = buildAttachmentObjectPath(resolved.rootPrefix, name, settings.timezone);
  if (resolved.mode === 's3' && resolved.s3Driver) {
    const putUrl = await resolved.s3Driver.presignUrl('PUT', objPath, 600);
    const publicUrl = resolved.s3Driver.getPublicUrl(objPath);
    return c.json({
      ok: true,
      mode: 's3',
      storage_id: resolved.storageId,
      storage_name: resolved.storageName,
      path: objPath,
      put_url: putUrl,
      public_url: publicUrl,
      fallback_url: '/api/admin/posts/attachments/upload',
    });
  }

  return c.json({
    ok: true,
    mode: 'r2_native',
    storage_id: resolved.storageId,
    storage_name: resolved.storageName,
    path: objPath,
    upload_url: '/api/admin/posts/attachments/upload',
  });
});

/** 浏览器直传 S3 成功后入库登记 */
postsAdminApiRoute.post('/attachments/confirm', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as {
    post_id?: number;
    storage_id?: number;
    path?: string;
    name?: string;
    size?: number;
    mime?: string;
  };

  const postId = Math.max(0, Math.floor(Number(body.post_id || 0)));
  const storageId = Math.max(0, Math.floor(Number(body.storage_id || 0)));
  const path = cleanPath(String(body.path || ''));
  const name = sanitizeFileName(String(body.name || 'attachment'));
  const size = Math.max(0, Math.floor(Number(body.size || 0)));
  const mime = String(body.mime || 'application/octet-stream').slice(0, 100);
  if (!path) return c.json({ ok: false, error: '附件路径无效' }, 400);

  const now = utcNowSql();
  const res = await db
    .prepare(
      `INSERT INTO attachments (owner_type, owner_id, storage_id, path, name, size, mime, created_at, updated_at)
       VALUES ('post', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(postId, storageId || null, path, name, size, mime, now, now)
    .run();

  const attId = Number(res.meta.last_row_id || 0);
  const url = await resolveAttachmentPublicUrl(c.env, {
    id: attId,
    storage_id: storageId || null,
    path,
  });

  return c.json({
    ok: true,
    attachment: {
      id: attId,
      owner_id: postId,
      storage_id: storageId || null,
      path,
      name,
      size,
      size_text: humanSize(size),
      mime,
      url,
      is_image: isImageMime(mime, name),
      created_at: now,
    },
  });
});

/** Worker 服务端直写上传（内置 R2 默认通路，亦作为 S3 CORS 失败时的可靠兜底） */
postsAdminApiRoute.post('/attachments/upload', async (c) => {
  const db = c.env.DB;
  const settings = c.get('settings');

  const form = await c.req.formData().catch(() => null);
  if (!form) {
    return c.json({ ok: false, error: '请使用表单上传文件' }, 400);
  }
  const fileEntry = form.get('file');
  if (
    !fileEntry ||
    typeof fileEntry === 'string' ||
    typeof (fileEntry as File).arrayBuffer !== 'function'
  ) {
    return c.json({ ok: false, error: '未收到有效文件' }, 400);
  }
  const file = fileEntry as File;
  if (file.size <= 0) {
    return c.json({ ok: false, error: '不能上传空文件' }, 400);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return c.json({ ok: false, error: '单个附件不能超过 15 MB' }, 400);
  }

  const postId = Math.max(0, Math.floor(Number(form.get('post_id') || 0)));
  const resolved = await resolvePostStorage(c.env);
  if (!resolved) {
    return c.json({ ok: false, error: '未找到可用存储空间，请检查 R2 绑定或存储设置' }, 400);
  }

  const name = sanitizeFileName(file.name || 'paste.png');
  const mime = (file.type || 'application/octet-stream').slice(0, 100);
  const objPath = buildAttachmentObjectPath(resolved.rootPrefix, name, settings.timezone);
  const buf = new Uint8Array(await file.arrayBuffer());

  try {
    if (resolved.mode === 's3' && resolved.s3Driver) {
      await resolved.s3Driver.putObject(objPath, buf, mime);
    } else if (resolved.r2Driver) {
      await resolved.r2Driver.putObject(objPath, buf, mime);
    } else {
      return c.json({ ok: false, error: '当前存储空间不支持写入' }, 400);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ ok: false, error: `上传失败：${msg}` }, 500);
  }

  const now = utcNowSql();
  const res = await db
    .prepare(
      `INSERT INTO attachments (owner_type, owner_id, storage_id, path, name, size, mime, created_at, updated_at)
       VALUES ('post', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(postId, resolved.storageId || null, objPath, name, file.size, mime, now, now)
    .run();

  const attId = Number(res.meta.last_row_id || 0);
  const url = await resolveAttachmentPublicUrl(c.env, {
    id: attId,
    storage_id: resolved.storageId || null,
    path: objPath,
  });

  return c.json({
    ok: true,
    attachment: {
      id: attId,
      owner_id: postId,
      storage_id: resolved.storageId || null,
      path: objPath,
      name,
      size: file.size,
      size_text: humanSize(file.size),
      mime,
      url,
      is_image: isImageMime(mime, name),
      created_at: now,
    },
  });
});

/** 删除单个附件 */
postsAdminApiRoute.post('/attachments/delete', async (c) => {
  const db = c.env.DB;
  const body = (await c.req.json().catch(() => ({}))) as { id?: number };
  const id = Number(body.id || 0);
  if (!id) return c.json({ ok: false, error: '附件编号无效' }, 400);

  const row = await db
    .prepare("SELECT id, storage_id, path FROM attachments WHERE id = ? AND owner_type = 'post'")
    .bind(id)
    .first<Pick<AttachmentRow, 'id' | 'storage_id' | 'path'>>();
  if (!row) return c.json({ ok: false, error: '附件不存在' }, 404);

  await deleteAttachmentObject(c.env, row);
  await db.prepare('DELETE FROM attachments WHERE id = ?').bind(id).run();
  return c.json({ ok: true, message: '附件已删除' });
});

/* ==================== 前台公开接口（加密解锁 & 内置 R2 附件读取） ==================== */

export const postsPublicApiRoute = new Hono<AppEnv>();

/** 加密文章口令校验并签发无状态解锁 Cookie */
postsPublicApiRoute.post('/post/:id/unlock', async (c) => {
  const csrfOk = await verifyCsrfRequest(c);
  if (!csrfOk) {
    return c.json({ ok: false, error: '安全校验失效，请刷新页面后重试' }, 403);
  }
  const id = Number(c.req.param('id') || 0);
  if (!id || !c.env.DB) {
    return c.json({ ok: false, error: '文章不存在' }, 404);
  }

  const body = (await c.req.json().catch(() => ({}))) as { password?: string };
  const password = String(body.password || '');
  if (!password) {
    return c.json({ ok: false, error: '请输入访问口令' }, 400);
  }

  const now = utcNowSql();
  const post = await c.env.DB.prepare(
    `SELECT id, status, visibility, password_hash, published_at
     FROM posts WHERE id = ?`
  )
    .bind(id)
    .first<Pick<PostRow, 'id' | 'status' | 'visibility' | 'password_hash' | 'published_at'>>();

  if (!post) {
    return c.json({ ok: false, error: '文章不存在' }, 404);
  }
  const isAdmin = c.get('isAdmin');
  if (!isAdmin && (post.status !== 'published' || post.published_at > now || post.visibility === 'private')) {
    return c.json({ ok: false, error: '文章暂无权访问' }, 403);
  }
  if (post.visibility !== 'password' || !post.password_hash) {
    return c.json({ ok: true, redirect: `/post/${id}` });
  }

  const valid = await verifyPassword(password, post.password_hash);
  if (!valid) {
    return c.json({ ok: false, error: '口令不对，请重新核对' }, 403);
  }

  await grantPostUnlock(c, post.id, post.password_hash);
  return c.json({ ok: true, redirect: `/post/${id}` });
});

/** 读取存放在内置 R2 的文章附件（按所属文章可见性与加密解锁态鉴权 + 安全缓存策略） */
postsPublicApiRoute.get('/media/attachment/:id', async (c) => {
  const id = Number(c.req.param('id') || 0);
  if (!id || !c.env.DB || !c.env.R2) {
    return c.text('Not Found', 404);
  }

  const att = await c.env.DB.prepare(
    `SELECT id, owner_type, owner_id, path, name, mime
     FROM attachments WHERE id = ? AND owner_type = 'post'`
  )
    .bind(id)
    .first<Pick<AttachmentRow, 'id' | 'owner_type' | 'owner_id' | 'path' | 'name' | 'mime'>>();
  if (!att) return c.text('Not Found', 404);

  const isAdmin = c.get('isAdmin');
  let isPublicCacheable = false;

  if (att.owner_id > 0) {
    const post = await c.env.DB.prepare(
      `SELECT id, status, visibility, password_hash, published_at
       FROM posts WHERE id = ?`
    )
      .bind(att.owner_id)
      .first<Pick<PostRow, 'id' | 'status' | 'visibility' | 'password_hash' | 'published_at'>>();

    const now = utcNowSql();
    if (!post) {
      if (!isAdmin) return c.text('Not Found', 404);
    } else {
      const isPublishedNow = post.status === 'published' && post.published_at <= now;
      if (!isAdmin) {
        if (!isPublishedNow || post.visibility === 'private') {
          return c.text('Forbidden', 403);
        }
        if (post.visibility === 'password') {
          const unlocked = await isPostUnlocked(c, post.id, post.password_hash || '');
          if (!unlocked) return c.text('Forbidden', 403);
        }
      }
      isPublicCacheable = isPublishedNow && post.visibility === 'public';
    }
  } else if (!isAdmin) {
    // 尚未绑定到正式文章的草稿临时附件仅管理员可读
    return c.text('Forbidden', 403);
  }

  const obj = await c.env.R2.get(att.path);
  if (!obj) return c.text('Not Found', 404);

  const mime = att.mime || obj.httpMetadata?.contentType || 'application/octet-stream';
  const safeInline = /^image\/(png|jpeg|jpg|gif|webp|avif|bmp)$/i.test(mime);
  const headers = new Headers();
  headers.set('Content-Type', safeInline ? mime : 'application/octet-stream');
  headers.set(
    'Cache-Control',
    isPublicCacheable ? 'public, max-age=31536000, immutable' : 'private, no-store'
  );
  headers.set('X-Content-Type-Options', 'nosniff');
  if (!safeInline) {
    headers.set(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(att.name || 'attachment')}`
    );
  }

  return new Response(obj.body, { status: 200, headers });
});
