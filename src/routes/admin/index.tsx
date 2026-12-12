/**
 * 后台页面路由：/admin、/admin/dashboard、/admin/posts、/admin/post-edit、/admin/settings 及阶段 4～5 占位路由
 */
import { Hono, type Context } from 'hono';
import type {
  AdminMenuKey,
  AppEnv,
  AttachmentRow,
  BackupRow,
  CategoryRow,
  PostRow,
} from '../../types';
import { requireAdminPage } from '../../lib/auth';
import { getEffectiveAiModel, isAiReady } from '../../lib/ai';
import { utcNowSql } from '../../lib/lunar';
import {
  listStoragesWithBindings,
  resolveAttachmentPublicUrl,
  resolvePostStorage,
} from '../../lib/storage/manager';
import { humanSize } from '../../lib/storage/path';
import { AdminLayout } from '../../views/layouts/admin';
import { DashboardPage, type DashboardMetrics } from '../../views/admin/dashboard';
import { SettingsPage } from '../../views/admin/settings';
import {
  AdminPostsPage,
  type AdminCategoryItem,
  type AdminPostListItem,
} from '../../views/admin/posts';
import { PostEditPage, type PostEditAttachment } from '../../views/admin/post-edit';
import { AdminPlaceholderPage } from '../../views/admin/placeholder';

const ADMIN_POSTS_PAGE_SIZE = 20;

export const adminRoute = new Hono<AppEnv>();

adminRoute.use('*', requireAdminPage);

async function getUnreadCommentsCount(db: D1Database): Promise<number> {
  try {
    const row = await db
      .prepare('SELECT COUNT(*) AS cnt FROM comments WHERE is_read = 0')
      .first<{ cnt: number }>();
    return Number(row?.cnt ?? 0);
  } catch {
    return 0;
  }
}

async function renderDashboard(c: Context<AppEnv>) {
  const settings = c.get('settings');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const adminUser = c.get('adminUser')!;
  const db = c.env.DB;

  const [
    postStats,
    albumStats,
    photoStats,
    driveStats,
    commentStats,
    todoStats,
    recentPostsRes,
    recentCommentsRes,
    storageData,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
                SUM(CASE WHEN status != 'published' THEN 1 ELSE 0 END) AS draft
         FROM posts`
      )
      .first<{ total: number; published: number | null; draft: number | null }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM albums').first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM photos').first<{ cnt: number }>(),
    db
      .prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(size), 0) AS total_size FROM drive_files')
      .first<{ cnt: number; total_size: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END) AS unread
         FROM comments`
      )
      .first<{ total: number; unread: number | null }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN done = 0 THEN 1 ELSE 0 END) AS pending
         FROM todos WHERE deleted_at IS NULL`
      )
      .first<{ total: number; pending: number | null }>(),
    db
      .prepare(
        `SELECT id, title, status, visibility, published_at
         FROM posts ORDER BY published_at DESC, id DESC LIMIT 5`
      )
      .all<DashboardMetrics['recentPosts'][number]>(),
    db
      .prepare(
        `SELECT id, author, content, target_type, is_read, is_private, created_at
         FROM comments ORDER BY created_at DESC, id DESC LIMIT 5`
      )
      .all<DashboardMetrics['recentComments'][number]>(),
    listStoragesWithBindings(db),
  ]);

  const unreadComments = Number(commentStats?.unread ?? 0);
  const metrics: DashboardMetrics = {
    postTotal: Number(postStats?.total ?? 0),
    postPublished: Number(postStats?.published ?? 0),
    postDraft: Number(postStats?.draft ?? 0),
    albumCount: Number(albumStats?.cnt ?? 0),
    photoCount: Number(photoStats?.cnt ?? 0),
    driveCount: Number(driveStats?.cnt ?? 0),
    driveSize: Number(driveStats?.total_size ?? 0),
    unreadComments,
    totalComments: Number(commentStats?.total ?? 0),
    todoPending: Number(todoStats?.pending ?? 0),
    todoTotal: Number(todoStats?.total ?? 0),
    recentPosts: recentPostsRes.results || [],
    recentComments: recentCommentsRes.results || [],
    storages: storageData.storages,
    r2Bound: Boolean(c.env.R2),
    fontConfigured: Boolean(fontBaseUrl),
  };

  return c.html(
    <AdminLayout
      title="管理仪表盘"
      active="dashboard"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      csrfToken={csrfToken}
      adminUsername={adminUser.username}
      unreadComments={unreadComments}
      pageCss="admin-dashboard"
    >
      <DashboardPage settings={settings} adminUser={adminUser} metrics={metrics} />
    </AdminLayout>
  );
}

adminRoute.get('/', renderDashboard);
adminRoute.get('/dashboard', renderDashboard);

/** 后台文章列表与分类管理 */
adminRoute.get('/posts', async (c) => {
  const settings = c.get('settings');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const adminUser = c.get('adminUser')!;
  const db = c.env.DB;

  const catFilter = Math.max(0, Math.floor(Number(c.req.query('cat') || 0)));
  const statusFilter = (c.req.query('status') || '').trim();
  const visFilter = (c.req.query('visibility') || '').trim();
  const qFilter = (c.req.query('q') || '').trim().slice(0, 60);
  const rawPage = Number(c.req.query('page') || 1);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const now = utcNowSql();
  const where: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (catFilter > 0) {
    where.push('p.category_id = ?');
    params.push(catFilter);
  }
  if (statusFilter === 'draft') {
    where.push("p.status = 'draft'");
  } else if (statusFilter === 'scheduled') {
    where.push("p.status = 'published' AND p.published_at > ?");
    params.push(now);
  } else if (statusFilter === 'published') {
    where.push("p.status = 'published' AND p.published_at <= ?");
    params.push(now);
  }
  if (visFilter === 'public' || visFilter === 'password' || visFilter === 'private') {
    where.push('p.visibility = ?');
    params.push(visFilter);
  }
  if (qFilter) {
    where.push('(p.title LIKE ? OR p.tags LIKE ? OR p.content LIKE ?)');
    const like = `%${qFilter}%`;
    params.push(like, like, like);
  }

  const whereSql = where.join(' AND ');
  const offset = (page - 1) * ADMIN_POSTS_PAGE_SIZE;

  const [unreadComments, countRow, pinnedRow, catRes, postRes] = await Promise.all([
    getUnreadCommentsCount(db),
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM posts p WHERE ${whereSql}`)
      .bind(...params)
      .first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM posts WHERE is_pinned = 1').first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT c.*, COUNT(p.id) AS post_count
         FROM categories c
         LEFT JOIN posts p ON p.category_id = c.id
         WHERE c.type = 'post'
         GROUP BY c.id
         ORDER BY c.sort DESC, c.id ASC`
      )
      .all<AdminCategoryItem>(),
    db
      .prepare(
        `SELECT p.id, p.category_id, p.title, p.tags, p.status, p.visibility, p.is_pinned,
                p.weather, p.mood, p.views, p.published_at, p.created_at, p.updated_at,
                c.name AS category_name,
                (SELECT COUNT(*) FROM attachments a WHERE a.owner_type = 'post' AND a.owner_id = p.id) AS attachment_count
         FROM posts p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE ${whereSql}
         ORDER BY p.is_pinned DESC, p.published_at DESC, p.id DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...params, ADMIN_POSTS_PAGE_SIZE, offset)
      .all<AdminPostListItem>(),
  ]);

  const totalCount = Number(countRow?.cnt || 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / ADMIN_POSTS_PAGE_SIZE));

  return c.html(
    <AdminLayout
      title="文章管理"
      active="posts"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      csrfToken={csrfToken}
      adminUsername={adminUser.username}
      unreadComments={unreadComments}
      pageCss="admin-posts"
      pageJs="admin-posts"
    >
      <AdminPostsPage
        settings={settings}
        posts={postRes.results || []}
        categories={catRes.results || []}
        totalCount={totalCount}
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        filters={{
          cat: catFilter,
          status: statusFilter,
          visibility: visFilter,
          q: qFilter,
        }}
        pinnedCount={Number(pinnedRow?.cnt || 0)}
      />
    </AdminLayout>
  );
});

/** 后台沉浸式 Markdown 编辑器 & AI 写作助手 */
adminRoute.get('/post-edit', async (c) => {
  const settings = c.get('settings');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const adminUser = c.get('adminUser')!;
  const db = c.env.DB;

  const postId = Math.max(0, Math.floor(Number(c.req.query('id') || 0)));

  const [unreadComments, post, catRes, tagRows, resolvedStorage] = await Promise.all([
    getUnreadCommentsCount(db),
    postId > 0
      ? db.prepare('SELECT * FROM posts WHERE id = ?').bind(postId).first<PostRow>()
      : Promise.resolve(null),
    db
      .prepare("SELECT * FROM categories WHERE type = 'post' ORDER BY sort DESC, id ASC")
      .all<CategoryRow>(),
    db
      .prepare("SELECT tags FROM posts WHERE tags != '' ORDER BY updated_at DESC LIMIT 80")
      .all<{ tags: string }>(),
    resolvePostStorage(c.env),
  ]);

  if (postId > 0 && !post) {
    return c.redirect('/admin/posts', 302);
  }

  // 若绑定了外部 S3 兼容存储，将其上传 Origin 放行至本页 CSP connect-src，支持浏览器预签名直传
  if (resolvedStorage?.uploadOrigin) {
    c.set('cspConnectOrigins', [resolvedStorage.uploadOrigin]);
  }

  const tagFreq = new Map<string, number>();
  for (const row of tagRows.results || []) {
    for (const raw of (row.tags || '').split(/[,，]/)) {
      const t = raw.trim();
      if (t) tagFreq.set(t, (tagFreq.get(t) || 0) + 1);
    }
  }
  const existingTags = Array.from(tagFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .slice(0, 24);

  let attachments: PostEditAttachment[] = [];
  if (post) {
    const attRows = await db
      .prepare(
        `SELECT id, owner_type, owner_id, storage_id, path, name, size, mime, created_at, updated_at
         FROM attachments
         WHERE owner_type = 'post' AND owner_id = ?
         ORDER BY created_at DESC, id DESC`
      )
      .bind(post.id)
      .all<AttachmentRow>();

    attachments = await Promise.all(
      (attRows.results || []).map(async (row) => {
        const url = await resolveAttachmentPublicUrl(c.env, row);
        const isImg =
          /^image\//i.test(row.mime || '') ||
          /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(row.name || '');
        return {
          id: row.id,
          name: row.name,
          size_text: humanSize(Number(row.size || 0)),
          url,
          is_image: isImg,
        };
      })
    );
  }

  const storageMode = resolvedStorage ? resolvedStorage.mode : 'none';
  const storageLabel = resolvedStorage
    ? resolvedStorage.mode === 's3'
      ? `直传：${resolvedStorage.storageName}`
      : `内置 R2：${resolvedStorage.storageName}`
    : '未绑定存储';

  return c.html(
    <AdminLayout
      title={post ? `编辑：${post.title}` : '撰写新文章'}
      active="posts"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      csrfToken={csrfToken}
      adminUsername={adminUser.username}
      unreadComments={unreadComments}
      pageCss="admin-post-edit"
      pageJs="admin-post-edit"
    >
      <PostEditPage
        settings={settings}
        post={post}
        categories={catRes.results || []}
        existingTags={existingTags}
        attachments={attachments}
        aiReady={isAiReady(settings)}
        aiModel={getEffectiveAiModel(settings)}
        storageLabel={storageLabel}
        storageMode={storageMode}
        storageNotice={resolvedStorage?.fallbackNotice || ''}
      />
    </AdminLayout>
  );
});

adminRoute.get('/settings', async (c) => {
  const settings = c.get('settings');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const adminUser = c.get('adminUser')!;
  const db = c.env.DB;

  const [unreadComments, storageData, backupRes] = await Promise.all([
    getUnreadCommentsCount(db),
    listStoragesWithBindings(db),
    db
      .prepare(
        `SELECT id, file, size, storage_id, path, type, status, message, created_at
         FROM backups ORDER BY created_at DESC, id DESC LIMIT 50`
      )
      .all<BackupRow>(),
  ]);

  return c.html(
    <AdminLayout
      title="系统设置"
      active="settings"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      csrfToken={csrfToken}
      adminUsername={adminUser.username}
      unreadComments={unreadComments}
      pageCss="admin-settings"
      pageJs="admin-settings"
    >
      <SettingsPage
        settings={settings}
        adminUser={adminUser}
        storages={storageData.storages}
        bindings={storageData.bindings}
        backups={backupRes.results || []}
      />
    </AdminLayout>
  );
});

const PLACEHOLDER_ROUTES: ReadonlyArray<{
  path: string;
  active: AdminMenuKey;
  title: string;
  subtitle: string;
  sealChar: string;
  phaseLabel: string;
  summary: string;
}> = [
  {
    path: '/albums',
    active: 'albums',
    title: '相册管理',
    subtitle: '浏览器端 EXIF（保 GPS）+ WebP 缩略图直传与暗房管理',
    sealChar: '影',
    phaseLabel: '阶段 4',
    summary: '阶段 4 将基于已配置的 S3/R2 直传与 OpenList 挂载能力，开放完整相册管理。',
  },
  {
    path: '/drive',
    active: 'drive',
    title: '网盘管理',
    subtitle: '8MB 分片直传、OpenList 认领、合集与展卷台配置',
    sealChar: '藏',
    phaseLabel: '阶段 4',
    summary: '阶段 4 将基于可排序表格、批量全选与存储目录浏览器，开放完整个人网盘管理。',
  },
  {
    path: '/nav',
    active: 'nav',
    title: '导航管理',
    subtitle: '常用书签分类、拖拽排序与 R2 网站图标自动转存',
    sealChar: '航',
    phaseLabel: '阶段 5',
    summary: '阶段 5 将实现常用导航 CRUD 与自动抓取站点图标转存至内置 R2 _favicons/ 目录。',
  },
  {
    path: '/comments',
    active: 'comments',
    title: '留言管理',
    subtitle: '访客留言与文章/相册/网盘信笺审核、回复与拉黑',
    sealChar: '笺',
    phaseLabel: '阶段 5',
    summary: '阶段 5 将接入全站留言评论审核、悄悄话回复、防刷拦截及 Resend 异步邮件通知。',
  },
];

for (const item of PLACEHOLDER_ROUTES) {
  adminRoute.get(item.path, async (c) => {
    const settings = c.get('settings');
    const fontBaseUrl = c.get('fontBaseUrl');
    const csrfToken = c.get('csrfToken');
    const adminUser = c.get('adminUser')!;
    const unreadComments = await getUnreadCommentsCount(c.env.DB);

    return c.html(
      <AdminLayout
        title={item.title}
        active={item.active}
        settings={settings}
        fontBaseUrl={fontBaseUrl}
        csrfToken={csrfToken}
        adminUsername={adminUser.username}
        unreadComments={unreadComments}
      >
        <AdminPlaceholderPage
          title={item.title}
          subtitle={item.subtitle}
          sealChar={item.sealChar}
          phaseLabel={item.phaseLabel}
          summary={item.summary}
        />
      </AdminLayout>
    );
  });
}
