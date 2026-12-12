import type { FC } from 'hono/jsx';
import type { CategoryRow, PostRow, SiteSettings } from '../../types';
import {
  cnDay,
  cnGanzhi,
  cnMonth,
  cnMonthSeason,
  cnYear,
  getZonedParts,
  parseUtcDate,
} from '../../lib/lunar';
import { moduleName, moduleSubtitle } from '../../lib/settings';
import { Pagination } from '../partials/pagination';
import { EncryptModal } from '../partials/encrypt-modal';

export interface PostListItem extends PostRow {
  category_name?: string | null;
  category_slug?: string | null;
  is_unlocked?: boolean;
}

export interface CategoryWithCount extends CategoryRow {
  post_count: number;
}

export interface PostsPageProps {
  settings: SiteSettings;
  posts: PostListItem[];
  categories: CategoryWithCount[];
  totalCount: number;
  allPublishedCount: number;
  page: number;
  totalPages: number;
  currentCatSlug: string;
  currentTag: string;
  searchQuery: string;
  volumeMap: Record<number, string>;
  isAdmin: boolean;
}

interface MonthGroup {
  month: number;
  items: PostListItem[];
}

interface YearGroup {
  year: number;
  volume: string;
  ganzhi: string;
  count: number;
  months: MonthGroup[];
}

function groupPostsByYearMonth(
  posts: PostListItem[],
  timeZone: string,
  volumeMap: Record<number, string>
): YearGroup[] {
  const yearMap = new Map<number, Map<number, PostListItem[]>>();
  for (const post of posts) {
    const dt = parseUtcDate(post.published_at || post.created_at) || new Date();
    const parts = getZonedParts(dt, timeZone);
    let mMap = yearMap.get(parts.year);
    if (!mMap) {
      mMap = new Map<number, PostListItem[]>();
      yearMap.set(parts.year, mMap);
    }
    const list = mMap.get(parts.month) || [];
    list.push(post);
    mMap.set(parts.month, list);
  }

  const years = Array.from(yearMap.keys()).sort((a, b) => b - a);
  return years.map((y) => {
    const mMap = yearMap.get(y)!;
    const months = Array.from(mMap.keys())
      .sort((a, b) => b - a)
      .map((m) => ({ month: m, items: mMap.get(m)! }));
    const count = months.reduce((acc, m) => acc + m.items.length, 0);
    return {
      year: y,
      volume: volumeMap[y] || '卷一',
      ganzhi: cnGanzhi(y),
      count,
      months,
    };
  });
}

function formatDayBadge(rawSql: string, timeZone: string): string {
  const dt = parseUtcDate(rawSql);
  if (!dt) return '';
  const p = getZonedParts(dt, timeZone);
  return cnDay(p.day);
}

export const PostsPage: FC<PostsPageProps> = ({
  settings,
  posts,
  categories,
  totalCount,
  allPublishedCount,
  page,
  totalPages,
  currentCatSlug,
  currentTag,
  searchQuery,
  volumeMap,
  isAdmin,
}) => {
  const pageHeading = moduleName(settings, 'posts');
  const pageSub = moduleSubtitle(settings, 'posts');

  const pinnedPosts = posts.filter((p) => Number(p.is_pinned) === 1);
  const regularPosts = posts.filter((p) => Number(p.is_pinned) !== 1);
  const yearGroups = groupPostsByYearMonth(regularPosts, settings.timezone, volumeMap);

  const buildPageHref = (targetPage: number): string => {
    const base = currentCatSlug
      ? `/posts/category/${encodeURIComponent(currentCatSlug)}`
      : '/posts';
    const qs = new URLSearchParams();
    if (searchQuery) qs.set('q', searchQuery);
    if (currentTag) qs.set('tag', currentTag);
    if (targetPage > 1) qs.set('page', String(targetPage));
    const qStr = qs.toString();
    return qStr ? `${base}?${qStr}` : base;
  };

  const renderEntryCard = (post: PostListItem, showPinnedBadge = false) => {
    const isEncrypted = post.visibility === 'password' && !post.is_unlocked && !isAdmin;
    const isPrivate = post.visibility === 'private';
    const tagList = (post.tags || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 4);

    return (
      <article class="post-book-item">
        <div class="post-book-row">
          <div class="post-book-main">
            <a
              href={`/post/${post.id}`}
              class="post-book-link"
              data-encrypted={isEncrypted ? '1' : undefined}
              data-post-id={isEncrypted ? String(post.id) : undefined}
              data-post-title={isEncrypted ? post.title : undefined}
            >
              {showPinnedBadge && Number(post.is_pinned) === 1 && (
                <span class="post-pin-badge" title="置顶文章">
                  <i class="ph ph-push-pin" aria-hidden="true" /> 置顶
                </span>
              )}
              {post.visibility === 'password' && (
                <span
                  class={`post-status-icon is-lock${post.is_unlocked ? ' is-unlocked' : ''}`}
                  title={post.is_unlocked ? '已解锁加密文章' : '密码保护，点击输入口令'}
                >
                  <i class={`ph ${post.is_unlocked ? 'ph-lock-open' : 'ph-lock-key'}`} aria-hidden="true" />
                </span>
              )}
              {isPrivate && (
                <span class="post-status-icon is-private" title="仅主人可见">
                  <i class="ph ph-eye-slash" aria-hidden="true" />
                </span>
              )}
              <span class="post-book-title font-serif">{post.title}</span>
            </a>

            {!isEncrypted && post.excerpt && (
              <p class="post-book-excerpt font-hand">{post.excerpt}</p>
            )}
            {isEncrypted && (
              <p class="post-book-excerpt is-locked font-hand">
                此篇已加封口令，点击标题输入口令即可启封阅览。
              </p>
            )}

            <div class="post-book-meta">
              {post.category_name && (
                <a
                  href={`/posts/category/${encodeURIComponent(post.category_slug || '')}`}
                  class="post-meta-cat"
                >
                  {post.category_name}
                </a>
              )}
              {post.weather && <span class="post-meta-chip">{post.weather}</span>}
              {post.mood && <span class="post-meta-chip is-mood">{post.mood}</span>}
              {tagList.map((tg) => (
                <a href={`/posts?tag=${encodeURIComponent(tg)}`} class="post-meta-tag">
                  #{tg}
                </a>
              ))}
              {Number(post.views || 0) > 0 && (
                <span class="post-meta-views">
                  <i class="ph ph-eye" aria-hidden="true" /> {post.views}
                </span>
              )}
            </div>
          </div>

          <time class="post-book-day font-serif" dateTime={post.published_at}>
            {formatDayBadge(post.published_at || post.created_at, settings.timezone)}
          </time>
        </div>
      </article>
    );
  };

  return (
    <main class="book-main tex-paper">
      <span class="watermark watermark-tl" aria-hidden="true">志</span>
      <span class="watermark watermark-br" aria-hidden="true">卷</span>

      <header class="page-header page-layer">
        <div class="page-header-title">
          <h2>{pageHeading}</h2>
          <p>{pageSub}</p>
        </div>
        <div class="page-header-seal">
          <span class="seal-bg-text" aria-hidden="true">Journal</span>
          <div class="seal-icon hero-seal-lg seal-tilt-posts" aria-hidden="true">
            文
          </div>
        </div>
      </header>

      <section class="posts-toolbar page-layer" aria-label="日志筛选与检索">
        <div class="filter-bar">
          <a href="/posts" class={`filter-btn${!currentCatSlug ? ' active' : ''}`}>
            全部 <span class="filter-count">{allPublishedCount}</span>
          </a>
          {categories.map((cat) => (
            <a
              href={`/posts/category/${encodeURIComponent(cat.slug)}`}
              class={`filter-btn${currentCatSlug === cat.slug ? ' active' : ''}`}
            >
              {cat.name} <span class="filter-count">{cat.post_count}</span>
            </a>
          ))}
        </div>

        <form
          class="vintage-search"
          method="get"
          action={currentCatSlug ? `/posts/category/${encodeURIComponent(currentCatSlug)}` : '/posts'}
        >
          {currentTag && <input type="hidden" name="tag" value={currentTag} />}
          <input
            type="search"
            name="q"
            value={searchQuery}
            placeholder="寻字觅句，搜标题、正文或标签..."
            aria-label="搜索文章"
          />
          {searchQuery && (
            <a
              href={
                currentCatSlug
                  ? `/posts/category/${encodeURIComponent(currentCatSlug)}${currentTag ? `?tag=${encodeURIComponent(currentTag)}` : ''}`
                  : `/posts${currentTag ? `?tag=${encodeURIComponent(currentTag)}` : ''}`
              }
              class="vintage-search-clear"
              aria-label="清除搜索"
            >
              <i class="ph ph-x" aria-hidden="true" />
            </a>
          )}
          <button type="submit" class="vintage-search-btn" aria-label="搜索">
            <i class="ph ph-magnifying-glass" aria-hidden="true" />
          </button>
        </form>
      </section>

      {(currentTag || searchQuery) && (
        <div class="posts-active-filter page-layer font-hand">
          <span>
            当前筛选：
            {currentTag && <strong class="filter-pill">标签 #{currentTag}</strong>}
            {searchQuery && <strong class="filter-pill">关键词「{searchQuery}」</strong>}
            ，共寻得 {totalCount} 篇
          </span>
          <a
            href={currentCatSlug ? `/posts/category/${encodeURIComponent(currentCatSlug)}` : '/posts'}
            class="filter-reset-link"
          >
            <i class="ph ph-arrow-counter-clockwise" aria-hidden="true" /> 清除筛选
          </a>
        </div>
      )}

      <div class="posts-catalog page-layer">
        {posts.length === 0 ? (
          <div class="empty-state font-hand">
            <i class="ph ph-feather" aria-hidden="true" />
            <p>{searchQuery || currentTag ? '未寻得匹配篇章，不妨换个词再翻翻。' : '书页尚空，静待主人落笔。'}</p>
          </div>
        ) : (
          <>
            {pinnedPosts.length > 0 && (
              <section class="posts-pinned-section" aria-label="置顶篇章">
                <div class="posts-pinned-head">
                  <span class="font-serif">
                    <i class="ph ph-push-pin" aria-hidden="true" /> 卷首置顶
                  </span>
                </div>
                <div class="posts-month-list">
                  {pinnedPosts.map((post) => renderEntryCard(post, true))}
                </div>
              </section>
            )}

            {yearGroups.map((yg) => (
              <section class="year-volume" data-year-volume={String(yg.year)}>
                <button
                  type="button"
                  class="year-volume-head"
                  data-action="toggle-volume"
                  aria-expanded="true"
                >
                  <span class="year-volume-title font-serif">
                    <span class="year-vol-tag">{yg.volume}</span>
                    <span class="year-vol-dot" aria-hidden="true">·</span>
                    <span>{cnYear(yg.year)}年</span>
                    <span class="year-vol-gz font-hand">{yg.ganzhi}年</span>
                  </span>
                  <span class="year-volume-right font-hand">
                    <span>{yg.count} 篇</span>
                    <i class="ph ph-caret-down year-volume-caret" aria-hidden="true" />
                  </span>
                </button>

                <div class="year-volume-body">
                  {yg.months.map((mg) => (
                    <div class="month-chapter">
                      <h3 class="month-chapter-head font-serif">
                        <span class="month-chapter-name">{cnMonth(mg.month)}</span>
                        <span class="month-chapter-season font-hand">
                          {cnMonthSeason(mg.month)}
                        </span>
                        <span class="month-chapter-line" aria-hidden="true" />
                      </h3>
                      <div class="posts-month-list">
                        {mg.items.map((post) => renderEntryCard(post, false))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}

            <Pagination page={page} totalPages={totalPages} buildHref={buildPageHref} />
          </>
        )}
      </div>

      <EncryptModal />
    </main>
  );
};
