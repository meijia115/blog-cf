/**
 * 前台岁月日志列表与文章正文路由：
 * - GET /posts
 * - GET /posts/category/:slug
 * - GET /post/:id
 */
import { Hono, type Context } from 'hono';
import type { AppEnv, CategoryRow } from '../../types';
import { getUnlockedPostMap, isPostUnlocked, postPasswordFingerprint } from '../../lib/auth';
import { buildVolumeMap, getZonedParts, parseUtcDate, utcNowSql } from '../../lib/lunar';
import { countArticleWords, extractTocFromHtml, renderMarkdown } from '../../lib/markdown';
import { moduleName, pageTitle } from '../../lib/settings';
import { FrontLayout } from '../../views/layouts/front';
import {
  PostsPage,
  type CategoryWithCount,
  type PostListItem,
} from '../../views/front/posts';
import { PostDetailPage, type NeighborPost, type PostDetailData } from '../../views/front/post';
import { renderNotFoundPage } from '../../views/front/not-found';

const PAGE_SIZE = 15;

export const postsFrontRoute = new Hono<AppEnv>();

async function handlePostsList(c: Context<AppEnv>, categorySlug = '') {
  const settings = c.get('settings');
  const dbReady = c.get('dbReady');
  const isAdmin = c.get('isAdmin');
  const adminUser = c.get('adminUser');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const turnstileActive = c.get('turnstileActive');
  const turnstileSiteKey = c.get('turnstileSiteKey');

  const searchQuery = (c.req.query('q') || '').trim().slice(0, 60);
  const currentTag = (c.req.query('tag') || '').trim().slice(0, 32);
  const rawPage = Number(c.req.query('page') || 1);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  let categories: CategoryWithCount[] = [];
  let posts: PostListItem[] = [];
  let totalCount = 0;
  let allPublishedCount = 0;
  let currentCat: CategoryRow | null = null;
  let volumeMap: Record<number, string> = {};

  if (dbReady && c.env.DB) {
    const db = c.env.DB;
    const now = utcNowSql();

    // 基础可见范围：访客仅见已发布且到达发布时间的公开/加密文章；管理员可见私有文章
    const baseWhere: string[] = ["p.status = 'published'", 'p.published_at <= ?'];
    const baseParams: unknown[] = [now];
    if (!isAdmin) {
      baseWhere.push("p.visibility IN ('public', 'password')");
    }
    const baseWhereSql = baseWhere.join(' AND ');

    // 1. 拉取全部分类与各分类下可见文章计数 + 全站可见总数 + 所有年份用于卷号映射
    const [catRes, allCntRow, yearRows] = await Promise.all([
      db
        .prepare(
          `SELECT c.*,
                  (SELECT COUNT(*) FROM posts p WHERE p.category_id = c.id AND ${baseWhereSql}) AS post_count
           FROM categories c
           WHERE c.type = 'post'
           ORDER BY c.sort DESC, c.id ASC`
        )
        .bind(...baseParams)
        .all<CategoryWithCount>(),
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM posts p WHERE ${baseWhereSql}`)
        .bind(...baseParams)
        .first<{ cnt: number }>(),
      db
        .prepare(`SELECT published_at FROM posts p WHERE ${baseWhereSql}`)
        .bind(...baseParams)
        .all<{ published_at: string }>(),
    ]);

    categories = catRes.results || [];
    allPublishedCount = Number(allCntRow?.cnt || 0);

    const years: number[] = [];
    for (const r of yearRows.results || []) {
      const dt = parseUtcDate(r.published_at);
      if (dt) years.push(getZonedParts(dt, settings.timezone).year);
    }
    volumeMap = buildVolumeMap(years);

    // 2. 若访问分类路由，校验分类存在
    if (categorySlug) {
      currentCat = categories.find((cat) => cat.slug === categorySlug) || null;
      if (!currentCat) {
        return c.html(
          renderNotFoundPage(settings, fontBaseUrl, {
            isAdmin,
            adminUsername: adminUser?.username,
            csrfToken,
            turnstileActive,
            turnstileSiteKey,
          }),
          404
        );
      }
    }

    // 3. 拼装筛选条件
    const where: string[] = [...baseWhere];
    const params: unknown[] = [...baseParams];
    if (currentCat) {
      where.push('p.category_id = ?');
      params.push(currentCat.id);
    }
    if (searchQuery) {
      where.push('(p.title LIKE ? OR p.excerpt LIKE ? OR p.content LIKE ? OR p.tags LIKE ?)');
      const like = `%${searchQuery}%`;
      params.push(like, like, like, like);
    }
    if (currentTag) {
      where.push("(',' || p.tags || ',') LIKE ?");
      params.push(`%,${currentTag},%`);
    }

    const whereSql = where.join(' AND ');
    const cntRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM posts p WHERE ${whereSql}`)
      .bind(...params)
      .first<{ cnt: number }>();
    totalCount = Number(cntRow?.cnt || 0);

    const offset = (page - 1) * PAGE_SIZE;
    const listRes = await db
      .prepare(
        `SELECT p.id, p.category_id, p.title, p.excerpt, p.tags, p.status, p.visibility,
                p.password_hash, p.is_pinned, p.weather, p.mood, p.views, p.comment_count,
                p.published_at, p.created_at, p.updated_at,
                c.name AS category_name, c.slug AS category_slug
         FROM posts p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE ${whereSql}
         ORDER BY p.is_pinned DESC, p.published_at DESC, p.id DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...params, PAGE_SIZE, offset)
      .all<PostListItem>();

    const unlockMap = isAdmin ? {} : await getUnlockedPostMap(c);
    posts = await Promise.all(
      (listRes.results || []).map(async (item) => {
        let unlocked = true;
        if (item.visibility === 'password' && item.password_hash && !isAdmin) {
          const fp = await postPasswordFingerprint(item.password_hash);
          unlocked = unlockMap[`p:${item.id}`] === fp;
        }
        return {
          ...item,
          password_hash: '',
          is_unlocked: unlocked,
        };
      })
    );
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const heading = currentCat
    ? `${currentCat.name} · ${moduleName(settings, 'posts')}`
    : currentTag
      ? `#${currentTag} · ${moduleName(settings, 'posts')}`
      : moduleName(settings, 'posts');

  return c.html(
    <FrontLayout
      title={pageTitle(settings, heading)}
      active="posts"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      isAdmin={isAdmin}
      adminUsername={adminUser?.username}
      csrfToken={csrfToken}
      turnstileActive={turnstileActive}
      turnstileSiteKey={turnstileSiteKey}
      pageCss="posts"
      pageJs="posts"
    >
      <PostsPage
        settings={settings}
        posts={posts}
        categories={categories}
        totalCount={totalCount}
        allPublishedCount={allPublishedCount}
        page={safePage}
        totalPages={totalPages}
        currentCatSlug={categorySlug}
        currentTag={currentTag}
        searchQuery={searchQuery}
        volumeMap={volumeMap}
        isAdmin={isAdmin}
      />
    </FrontLayout>
  );
}

postsFrontRoute.get('/posts', (c) => handlePostsList(c, ''));
postsFrontRoute.get('/posts/category/:slug', (c) => handlePostsList(c, c.req.param('slug') || ''));

postsFrontRoute.get('/post/:id', async (c) => {
  const settings = c.get('settings');
  const dbReady = c.get('dbReady');
  const isAdmin = c.get('isAdmin');
  const adminUser = c.get('adminUser');
  const fontBaseUrl = c.get('fontBaseUrl');
  const csrfToken = c.get('csrfToken');
  const turnstileActive = c.get('turnstileActive');
  const turnstileSiteKey = c.get('turnstileSiteKey');

  const id = Number(c.req.param('id') || 0);
  if (!id || !dbReady || !c.env.DB) {
    return c.html(
      renderNotFoundPage(settings, fontBaseUrl, {
        isAdmin,
        adminUsername: adminUser?.username,
        csrfToken,
        turnstileActive,
        turnstileSiteKey,
      }),
      404
    );
  }

  const db = c.env.DB;
  const now = utcNowSql();
  const post = await db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM posts p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`
    )
    .bind(id)
    .first<PostDetailData>();

  const hiddenFromGuest =
    !post ||
    (!isAdmin &&
      (post.status !== 'published' ||
        post.published_at > now ||
        post.visibility === 'private'));

  if (hiddenFromGuest || !post) {
    return c.html(
      renderNotFoundPage(settings, fontBaseUrl, {
        isAdmin,
        adminUsername: adminUser?.username,
        csrfToken,
        turnstileActive,
        turnstileSiteKey,
      }),
      404
    );
  }

  const unlocked =
    post.visibility !== 'password' || (await isPostUnlocked(c, post.id, post.password_hash || ''));
  const locked = post.visibility === 'password' && !unlocked;

  // 非管理员访问已解锁文章时，原子递增阅读量
  let displayViews = Number(post.views || 0);
  if (!locked && !isAdmin) {
    try {
      await db.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').bind(post.id).run();
      displayViews += 1;
    } catch {
      // 阅读计数不阻断页面展示
    }
  }

  let renderedHtml = '';
  let toc: ReturnType<typeof extractTocFromHtml> = [];
  let words = 0;
  let minutes = 1;

  if (!locked) {
    if (post.content_html && post.content_html.trim()) {
      renderedHtml = post.content_html;
      toc = extractTocFromHtml(renderedHtml);
    } else {
      const rendered = renderMarkdown(post.content || '');
      renderedHtml = rendered.html;
      toc = rendered.toc;
    }
    const stat = countArticleWords(post.content || '');
    words = stat.words;
    minutes = stat.minutes;
  }

  // 查询上一篇（时间更早）与下一篇（时间更新）
  const neighborVis = isAdmin ? '' : "AND visibility IN ('public', 'password')";
  const [prevPost, nextPost] = await Promise.all([
    db
      .prepare(
        `SELECT id, title, visibility FROM posts
         WHERE status = 'published' AND published_at <= ? ${neighborVis}
           AND (published_at < ? OR (published_at = ? AND id < ?))
         ORDER BY published_at DESC, id DESC LIMIT 1`
      )
      .bind(now, post.published_at, post.published_at, post.id)
      .first<NeighborPost>(),
    db
      .prepare(
        `SELECT id, title, visibility FROM posts
         WHERE status = 'published' AND published_at <= ? ${neighborVis}
           AND (published_at > ? OR (published_at = ? AND id > ?))
         ORDER BY published_at ASC, id ASC LIMIT 1`
      )
      .bind(now, post.published_at, post.published_at, post.id)
      .first<NeighborPost>(),
  ]);

  const noindex = post.visibility !== 'public' || post.status !== 'published';
  return c.html(
    <FrontLayout
      title={pageTitle(settings, post.title)}
      active="posts"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      isAdmin={isAdmin}
      adminUsername={adminUser?.username}
      csrfToken={csrfToken}
      turnstileActive={turnstileActive}
      turnstileSiteKey={turnstileSiteKey}
      pageCss="posts"
      pageJs="posts"
      description={locked ? '此篇文字已加封口令。' : post.excerpt || settings.seo_description}
      noindex={noindex}
    >
      <PostDetailPage
        settings={settings}
        post={{ ...post, views: displayViews, password_hash: '' }}
        renderedHtml={renderedHtml}
        toc={toc}
        words={words}
        minutes={minutes}
        locked={locked}
        isAdmin={isAdmin}
        prevPost={prevPost || null}
        nextPost={nextPost || null}
      />
    </FrontLayout>
  );
});
