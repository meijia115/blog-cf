/**
 * 前台文章归档时间轴路由：GET /archive
 * 按时间倒序汇聚日志【志】与公开相册【影】，标注干支卷名与古代十二时辰
 */
import { Hono } from 'hono';
import type { AppEnv } from '../../types';
import { buildVolumeMap, getZonedParts, parseUtcDate, utcNowSql } from '../../lib/lunar';
import { moduleName, pageTitle } from '../../lib/settings';
import { FrontLayout } from '../../views/layouts/front';
import { ArchivePage, type ArchiveEntry } from '../../views/front/archive';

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

    for (const p of postRes.results || []) {
      const dt = parseUtcDate(p.published_at) || new Date();
      const parts = getZonedParts(dt, settings.timezone);
      entries.push({
        kind: 'post',
        id: p.id,
        title: p.title,
        href: `/post/${p.id}`,
        category: p.category_name || moduleName(settings, 'posts'),
        visibility: p.visibility,
        isPinned: Number(p.is_pinned) === 1,
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        dateStr: p.published_at,
        sortKey: p.published_at || '',
      });
      postCount++;
    }

    for (const a of albumRes.results || []) {
      const rawDate = a.album_date
        ? `${a.album_date} 12:00:00`
        : a.created_at || now;
      const dt = parseUtcDate(rawDate) || new Date();
      const parts = getZonedParts(dt, settings.timezone);
      entries.push({
        kind: 'album',
        id: a.id,
        title: a.title,
        href: `/album/${encodeURIComponent(a.slug)}`,
        category: a.category_name || moduleName(settings, 'albums'),
        visibility: a.visibility,
        photoCount: Number(a.photo_count || 0),
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        dateStr: rawDate,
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
  const volumeMap = buildVolumeMap(years);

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
        postCount={postCount}
        albumCount={albumCount}
        volumeMap={volumeMap}
      />
    </FrontLayout>
  );
});
