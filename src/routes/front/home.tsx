import { Hono } from 'hono';
import type { AppEnv, HomeAlbumCard, HomePostCard } from '../../types';
import { utcNowSql } from '../../lib/lunar';
import { pageTitle } from '../../lib/settings';
import { FrontLayout } from '../../views/layouts/front';
import { HomePage } from '../../views/front/home';

export const homeRoute = new Hono<AppEnv>();

homeRoute.get('/', async (c) => {
  const settings = c.get('settings');
  const dbReady = c.get('dbReady');
  const isAdmin = c.get('isAdmin');
  const adminUser = c.get('adminUser');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const turnstileActive = c.get('turnstileActive');
  const turnstileSiteKey = c.get('turnstileSiteKey');

  let posts: HomePostCard[] = [];
  let albums: HomeAlbumCard[] = [];

  if (dbReady && c.env.DB) {
    try {
      const now = utcNowSql();
      const postRes = await c.env.DB.prepare(
        `SELECT p.id, p.title, p.excerpt, p.published_at, p.is_pinned, c.name AS category_name
         FROM posts p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.status = 'published'
           AND p.visibility = 'public'
           AND p.published_at <= ?
         ORDER BY p.is_pinned DESC, p.published_at DESC, p.id DESC
         LIMIT 4`
      )
        .bind(now)
        .all<HomePostCard>();
      posts = postRes.results || [];

      const albumRes = await c.env.DB.prepare(
        `SELECT a.id, a.slug, a.title, a.album_date, a.location, a.description,
                a.cover_url, a.photo_count, c.name AS category_name
         FROM albums a
         LEFT JOIN categories c ON c.id = a.category_id
         WHERE a.visibility = 'public'
         ORDER BY a.sort DESC, a.album_date DESC, a.id DESC
         LIMIT 2`
      ).all<HomeAlbumCard>();
      albums = albumRes.results || [];
    } catch {
      posts = [];
      albums = [];
    }
  }

  return c.html(
    <FrontLayout
      title={pageTitle(settings)}
      active="home"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      isAdmin={isAdmin}
      adminUsername={adminUser?.username}
      csrfToken={csrfToken}
      turnstileActive={turnstileActive}
      turnstileSiteKey={turnstileSiteKey}
      pageCss="home"
    >
      <HomePage settings={settings} posts={posts} albums={albums} />
    </FrontLayout>
  );
});
