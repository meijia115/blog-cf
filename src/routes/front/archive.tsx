/**
 * 前台文章归档时间轴路由：GET /archive
 * 按时间倒序汇聚日志【志】与公开相册【影】，按年→日分组并标注古代十二时辰（与旧版 PHP archive.php 一致）
 */
import { Hono } from 'hono';
import type { AppEnv } from '../../types';
import { getZonedParts, parseUtcDate, utcNowSql } from '../../lib/lunar';
import { moduleName, pageTitle } from '../../lib/settings';
import { FrontLayout } from '../../views/layouts/front';
import { ArchivePage, type ArchiveEntry, type YearStat } from '../../views/front/archive';

export const archiveFrontRoute = new Hono<AppEnv>();

archiveFrontRoute.get('/archive', async (c) => {
  const settings = c.get('settings');
  const dbReady = c.get('dbReady');
  const isAdmin = c.get('isAdmin');
  const adminUser = c.get('adminUser');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const turnstileActive = c.get('turnstileActive');
  const turnstileSiteKey = c.get('turnstileSiteKey');

  const entries: ArchiveEntry[] = [];
  let postCount = 0;
  let albumCount = 0;

  if (dbReady && c.env.DB) {
    const db = c.env.DB;
    const now = utcNowSql();
    const visSql = isAdmin ? '' : "AND p.visibility IN ('public', 'password')";
    const albumVisSql = isAdmin ? '' : "WHERE a.visibility IN ('public', 'password')";

    const [postRes, albumRes] = await Promise.all([
      db
        .prepare(
          `SELECT p.id, p.title, p.visibility, p.is_pinned, p.published_at, c.name AS category_name
           FROM posts p
           LEFT JOIN categories c ON c.id = p.category_id
           WHERE p.status = 'published' AND p.published_at <= ? ${visSql}
           ORDER BY p.published_at DESC, p.id DESC`
        )
        .bind(now)
        .all<{
          id: number;
          title: string;
          visibility: string;
          is_pinned: number;
          published_at: string;
          category_name: string | null;
        }>(),
      db
        .prepare(
          `SELECT a.id, a.slug, a.title, a.visibility, a.album_date, a.photo_count, a.created_at,
                  c.name AS category_name
           FROM albums a
           LEFT JOIN categories c ON c.id = a.category_id
           ${albumVisSql}
           ORDER BY a.album_date DESC, a.created_at DESC`
        )
        .all<{
          id: number;
          slug: string;
          title: string;
          visibility: string;
          album_date: string;
          photo_count: number;
          created_at: string;
          category_name: string | null;
        }>(),
    ]);

    const pad = (n: number) => String(n).padStart(2, '0');

    for (const p of postRes.results || []) {
      const dt = parseUtcDate(p.published_at) || new Date();
      const parts = getZonedParts(dt, settings.timezone);
      entries.push({
        kind: 'post',
        id: p.id,
        title: p.title,
        href: `/post/${p.id}`,
        visibility: p.visibility,
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        exactTime: `${pad(parts.hour)}:${pad(parts.minute)}`,
        hasTime: true,
        monthOnly: false,
        sortKey: p.published_at || '',
      });
      postCount++;
    }

    for (const a of albumRes.results || []) {
      const rawAlbumDate = (a.album_date || '').trim();
      const isMonthOnly = /^\d{4}-\d{2}$/.test(rawAlbumDate);
      const rawDate = rawAlbumDate
        ? isMonthOnly
          ? `${rawAlbumDate}-01 12:00:00`
          : /^\d{4}-\d{2}-\d{2}$/.test(rawAlbumDate)
            ? `${rawAlbumDate} 12:00:00`
            : rawAlbumDate
        : a.created_at || now;
      const dt = parseUtcDate(rawDate) || new Date();
      const parts = getZonedParts(dt, settings.timezone);
      const hasTime = !rawAlbumDate && Boolean(a.created_at);
      entries.push({
        kind: 'album',
        id: a.id,
        title: a.title,
        href: `/album/${encodeURIComponent(a.slug)}`,
        visibility: a.visibility,
        year: parts.year,
        month: parts.month,
        day: isMonthOnly ? 0 : parts.day,
        hour: parts.hour,
        exactTime: hasTime ? `${pad(parts.hour)}:${pad(parts.minute)}` : '',
        hasTime,
        monthOnly: isMonthOnly,
        sortKey: rawDate,
      });
      albumCount++;
    }

    entries.sort((a, b) => {
      if (a.sortKey !== b.sortKey) return b.sortKey.localeCompare(a.sortKey);
      return b.id - a.id;
    });
  }

  const years = Array.from(new Set(entries.map((e) => e.year))).sort((a, b) => b - a);
  const yearStats: Record<number, YearStat> = {};
  for (const e of entries) {
    if (!yearStats[e.year]) yearStats[e.year] = { posts: 0, albums: 0 };
    if (e.kind === 'album') yearStats[e.year].albums++;
    else yearStats[e.year].posts++;
  }

  const nowParts = getZonedParts(new Date(), settings.timezone);
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${nowParts.year}-${pad(nowParts.month)}-${pad(nowParts.day)}`;

  return c.html(
    <FrontLayout
      title={pageTitle(settings, moduleName(settings, 'archive'))}
      active="archive"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      isAdmin={isAdmin}
      adminUsername={adminUser?.username}
      csrfToken={csrfToken}
      turnstileActive={turnstileActive}
      turnstileSiteKey={turnstileSiteKey}
      pageCss="archive"
      pageJs="archive"
    >
      <ArchivePage
        settings={settings}
        entries={entries}
        years={years}
        yearStats={yearStats}
        postCount={postCount}
        albumCount={albumCount}
        today={today}
      />
    </FrontLayout>
  );
});
