import type { FC } from 'hono/jsx';
import type { CategoryRow, PostRow, SiteSettings } from '../../types';
import {
  cnDay,
  cnGanzhi,
  cnMonth,
  cnMonthSeason,
  cnPage,
  cnYear,
  getZonedParts,
  parseUtcDate,
} from '../../lib/lunar';
import { moduleName, moduleSubtitle } from '../../lib/settings';
import { EncryptModal } from '../partials/encrypt-modal';

export interface PostListItem
  extends Pick<
    PostRow,
    | 'id'
    | 'category_id'
    | 'title'
    | 'excerpt'
    | 'tags'
    | 'status'
    | 'visibility'
    | 'password_hash'
    | 'is_pinned'
    | 'weather'
    | 'mood'
    | 'views'
    | 'comment_count'
    | 'published_at'
    | 'created_at'
    | 'updated_at'
  > {
  category_name: string | null;
  category_slug: string | null;
  is_unlocked: boolean;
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
  hasUncat: boolean;
  page: number;
  totalPages: number;
  currentCatSlug: string;
  currentTag: string;
  searchQuery: string;
  volumeMap: Record<number, string>;
  isAdmin: boolean;
}

interface MonthBucket {
  month: number;
  items: Array<{ post: PostListItem; day: number }>;
}

interface YearBucket {
  year: number;
  total: number;
  months: MonthBucket[];
}

function buildFilterQuery(q: string, tag: string, page?: number): string {
  const qs = new URLSearchParams();
  if (q) qs.set('q', q);
  if (tag) qs.set('tag', tag);
  if (page && page > 1) qs.set('page', String(page));
  const s = qs.toString();
  return s ? `?${s}` : '';
}

function buildPageUrl(catSlug: string, q: string, tag: string, page?: number): string {
  const base = catSlug ? `/posts/category/${encodeURIComponent(catSlug)}` : '/posts';
  return `${base}${buildFilterQuery(q, tag, page)}`;
}

export const PostsPage: FC<PostsPageProps> = ({
  settings,
  posts,
  categories,
  totalCount,
  hasUncat,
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

  // 按年份 → 月份聚合为古书目录结构（置顶文章自然融入所属年月组，不另拆区块）
  const yearMap = new Map<number, Map<number, Array<{ post: PostListItem; day: number }>>>();
  for (const post of posts) {
    const dt = parseUtcDate(post.published_at || post.created_at) || new Date();
    const parts = getZonedParts(dt, settings.timezone);
    let mMap = yearMap.get(parts.year);
    if (!mMap) {
      mMap = new Map();
      yearMap.set(parts.year, mMap);
    }
    let list = mMap.get(parts.month);
    if (!list) {
      list = [];
      mMap.set(parts.month, list);
    }
    list.push({ post, day: parts.day });
  }

  const yearBuckets: YearBucket[] = Array.from(yearMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, mMap]) => {
      const months: MonthBucket[] = Array.from(mMap.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([month, items]) => ({ month, items }));
      const total = months.reduce((acc, m) => acc + m.items.length, 0);
      return { year, total, months };
    });

  const firstYear = yearBuckets.length > 0 ? yearBuckets[0].year : 0;
  const searchFormAction = currentCatSlug
    ? `/posts/category/${encodeURIComponent(currentCatSlug)}`
    : '/posts';
  const showUncatLink = hasUncat || currentCatSlug === 'uncategorized';

  const pageNumbers: number[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) {
      pageNumbers.push(p);
    }
  }

  return (
    <main class="book-main tex-paper posts-main">
      <div class="posts-body page-layer">
        <header class="page-header">
          <div class="page-header-title">
            <h2>{pageHeading}</h2>
            <p>{pageSub}</p>
          </div>
          <div class="page-header-seal">
            <span class="seal-bg-text" aria-hidden="true">Journal</span>
            <div class="seal-icon seal-tilt-posts" aria-hidden="true">
              录
            </div>
          </div>
        </header>

        {/* 单行古风分类索引 + 极简底虚线搜索框（与旧版 PHP posts.php 完全一致） */}
        <div class="filter-bar">
          <div class="filter-group">
            <span class="filter-label">分类索引：</span>
            <a
              class={`index-link${!currentCatSlug ? ' active' : ''}`}
              href={buildPageUrl('', searchQuery, currentTag)}
            >
              全部
            </a>
            {categories.map((cat) => (
              <>
                <span class="filter-separator" aria-hidden="true">/</span>
                <a
                  class={`index-link${currentCatSlug === cat.slug ? ' active' : ''}`}
                  href={buildPageUrl(cat.slug, searchQuery, currentTag)}
                >
                  {cat.name}
                </a>
              </>
            ))}
            {showUncatLink && (
              <>
                <span class="filter-separator" aria-hidden="true">/</span>
                <a
                  class={`index-link${currentCatSlug === 'uncategorized' ? ' active' : ''}`}
                  href={buildPageUrl('uncategorized', searchQuery, currentTag)}
                >
                  未分类
                </a>
              </>
            )}
          </div>

          <form class="front-search-form" method="get" action={searchFormAction}>
            {currentTag && <input type="hidden" name="tag" value={currentTag} />}
            <i class="ph ph-magnifying-glass front-search-icon" aria-hidden="true" />
            <input
              type="search"
              name="q"
              value={searchQuery}
              placeholder="检索往事..."
              class="vintage-search"
              maxlength={50}
              aria-label="检索文章"
            />
          </form>
        </div>

        {(searchQuery || currentTag) && (
          <p class="posts-filter-summary font-hand">
            {currentTag && (
              <>
                <span>
                  标签{' '}
                  <span class="post-tag-chip active">
                    <i class="ph ph-tag" aria-hidden="true" /> {currentTag}
                  </span>
                </span>
                <a
                  class="posts-filter-clear"
                  href={buildPageUrl(currentCatSlug, searchQuery, '')}
                >
                  清除标签
                </a>
              </>
            )}
            {searchQuery && (
              <>
                <span>检索「{searchQuery}」</span>
                <a
                  class="posts-filter-clear"
                  href={buildPageUrl(currentCatSlug, '', currentTag)}
                >
                  清除检索
                </a>
              </>
            )}
            <span>，共得 {totalCount} 篇。</span>
          </p>
        )}

        {yearBuckets.length === 0 ? (
          <div class="empty-state font-hand">
            <p class="empty-text">
              {searchQuery || currentTag ? '未寻得相关文字。' : '书页尚空，静待落笔。'}
            </p>
          </div>
        ) : (
          yearBuckets.map((yb) => {
            const isFirst = yb.year === firstYear;
            const volLabel = volumeMap[yb.year] || '卷一';
            return (
              <details open={isFirst} class="posts-year-details">
                <summary>
                  <div class={`section-header posts-year-header${isFirst ? '' : ' is-archived'}`}>
                    <i class="ph ph-caret-right icon-arrow" aria-hidden="true" />
                    <span class="posts-year-title font-serif">
                      {volLabel} · {cnYear(yb.year)}年
                    </span>
                    <span class="year-ganzhi font-serif">{cnGanzhi(yb.year)}年</span>
                    <span class="section-count font-hand">(共 {yb.total} 篇)</span>
                  </div>
                </summary>

                <div class="year-section-month">
                  {yb.months.map((mb) => (
                    <div class="month-group">
                      <h4 class="entry-month">{cnMonthSeason(mb.month)}</h4>
                      <ul class="journal-list">
                        {mb.items.map(({ post, day }) => {
                          const catName = post.category_name || '未分类';
                          const needModalUnlock =
                            post.visibility === 'password' && !post.is_unlocked && !isAdmin;
                          const itemCls = [
                            'journal-entry',
                            isFirst ? '' : 'is-archived',
                            post.visibility === 'password' ? 'entry-encrypted' : '',
                            post.visibility === 'private' ? 'entry-private' : '',
                          ]
                            .filter(Boolean)
                            .join(' ');

                          return (
                            <li class={itemCls} data-category={catName}>
                              <a
                                href={`/post/${post.id}`}
                                class="journal-entry-link"
                                data-encrypted={needModalUnlock ? '1' : undefined}
                                data-post-id={String(post.id)}
                                data-post-title={post.title}
                              >
                                <span class="journal-entry-title-wrap">
                                  <span class="category-tag">【{catName}】</span>
                                  <span class="entry-title-text" title={post.title}>
                                    {post.title}
                                  </span>
                                  {Number(post.is_pinned) === 1 && (
                                    <i
                                      class="ph-fill ph-push-pin status-icon status-pin"
                                      title="置顶"
                                      aria-label="置顶"
                                    />
                                  )}
                                  {post.visibility === 'password' && (
                                    <i
                                      class="ph ph-lock-key status-icon status-lock-key"
                                      title="加密内容"
                                      aria-label="加密内容"
                                    />
                                  )}
                                  {post.visibility === 'private' && (
                                    <i
                                      class="ph ph-eye-slash status-icon status-private"
                                      title="仅自己可见"
                                      aria-label="仅自己可见"
                                    />
                                  )}
                                </span>
                                <span class="toc-leader" aria-hidden="true" />
                                <span
                                  class={`journal-entry-date font-serif${isFirst ? ' is-current' : ''}`}
                                >
                                  {cnMonth(mb.month)}
                                  {cnDay(day)}
                                </span>
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </details>
            );
          })
        )}
      </div>

      {/* 古风中文大写数字分页（【 壹 】【 贰 】） */}
      {totalPages > 1 && (
        <nav class="pagination page-layer" aria-label="文章翻页">
          <a
            href={page > 1 ? buildPageUrl(currentCatSlug, searchQuery, currentTag, page - 1) : '#'}
            class={`pagination-link${page <= 1 ? ' disabled' : ''}`}
            aria-disabled={page <= 1 ? 'true' : undefined}
          >
            上一卷
          </a>
          {pageNumbers.map((num, idx) => {
            const prev = idx > 0 ? pageNumbers[idx - 1] : 0;
            return (
              <>
                {prev > 0 && num - prev > 1 && (
                  <span class="pagination-ellipsis" aria-hidden="true">
                    …
                  </span>
                )}
                <a
                  href={buildPageUrl(currentCatSlug, searchQuery, currentTag, num)}
                  class={`pagination-link${num === page ? ' active' : ''}`}
                  aria-current={num === page ? 'page' : undefined}
                >
                  {cnPage(num)}
                </a>
              </>
            );
          })}
          <a
            href={
              page < totalPages
                ? buildPageUrl(currentCatSlug, searchQuery, currentTag, page + 1)
                : '#'
            }
            class={`pagination-link${page >= totalPages ? ' disabled' : ''}`}
            aria-disabled={page >= totalPages ? 'true' : undefined}
          >
            下一卷
          </a>
        </nav>
      )}

      <EncryptModal />
    </main>
  );
};
