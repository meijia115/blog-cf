/**
 * 后台页面路由：/admin、/admin/dashboard、/admin/settings 及阶段 3～5 占位路由
 */
import { Hono, type Context } from 'hono';
import type { AdminMenuKey, AppEnv, BackupRow } from '../../types';
import { requireAdminPage } from '../../lib/auth';
import { listStoragesWithBindings } from '../../lib/storage/manager';
import { AdminLayout } from '../../views/layouts/admin';
import { DashboardPage, type DashboardMetrics } from '../../views/admin/dashboard';
import { SettingsPage } from '../../views/admin/settings';
import { AdminPlaceholderPage } from '../../views/admin/placeholder';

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
    path: '/posts',
    active: 'posts',
    title: '文章管理',
    subtitle: '岁月日志列表、置顶、定时发布、加密与批量导出',
    sealChar: '文',
    phaseLabel: '阶段 3',
    summary: '阶段 3 将交付完整的岁月日志后台管理、Markdown 写作台、AI 写作助手与批量导出功能。',
  },
  {
    path: '/post-edit',
    active: 'posts',
    title: '撰写文章',
    subtitle: '稿纸写作台、Markdown 快捷工具栏与 AI 写作助手',
    sealChar: '笔',
    phaseLabel: '阶段 3',
    summary: '本阶段已完成 Markdown 工具栏与宣纸弹窗底座封装，阶段 3 将正式开放完整写作台。',
  },
  {
    path: '/albums',
    active: 'albums',
    title: '相册管理',
    subtitle: '浏览器端 EXIF（保 GPS）+ WebP 缩略图直传与暗房管理',
    sealChar: '影',
    phaseLabel: '阶段 4',
    summary: '阶段 4 将基于本阶段配置的 S3/R2 直传与 OpenList 挂载能力，开放完整相册管理。',
  },
  {
    path: '/drive',
    active: 'drive',
    title: '网盘管理',
    subtitle: '8MB 分片直传、OpenList 认领、合集与展卷台配置',
    sealChar: '藏',
    phaseLabel: '阶段 4',
    summary: '阶段 4 将基于本阶段的可排序表格、批量全选与存储目录浏览器，开放完整个人网盘管理。',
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
