import type { FC } from 'hono/jsx';
import { raw } from 'hono/html';
import type { PostRow, SiteSettings } from '../../types';
import type { TocHeading } from '../../lib/markdown';
import { formatSiteDate, moduleName } from '../../lib/settings';
import { PostLightbox } from '../partials/post-lightbox';

export interface PostDetailData extends PostRow {
  category_name?: string | null;
  category_slug?: string | null;
}

export interface NeighborPost {
  id: number;
  title: string;
  visibility: string;
}

export interface PostDetailPageProps {
  settings: SiteSettings;
  post: PostDetailData;
  renderedHtml: string;
  toc: TocHeading[];
  words: number;
  minutes: number;
  locked: boolean;
  isAdmin: boolean;
  prevPost: NeighborPost | null;
  nextPost: NeighborPost | null;
}

export const PostDetailPage: FC<PostDetailPageProps> = ({
  settings,
  post,
  renderedHtml,
  toc,
  words,
  minutes,
  locked,
  isAdmin,
  prevPost,
  nextPost,
}) => {
  const showToc = !locked && toc.length >= 2;
  const tagList = (post.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <main class="book-main tex-paper">
      <span class="watermark watermark-tl" aria-hidden="true">读</span>
      <span class="watermark watermark-br" aria-hidden="true">思</span>

      <div class="post-top-nav page-layer">
        <a href="/posts" class="post-back-link font-serif">
          <i class="ph ph-arrow-left" aria-hidden="true" /> 返回{moduleName(settings, 'posts')}
        </a>
        <div class="post-top-actions">
          {showToc && (
            <button
              type="button"
              class="btn btn-outline btn-sm post-toc-mobile-btn"
              data-action="toggle-mobile-toc"
            >
              <i class="ph ph-list-bullets" aria-hidden="true" /> 目录
            </button>
          )}
          {isAdmin && (
            <a href={`/admin/post-edit?id=${post.id}`} class="btn btn-outline btn-sm">
              <i class="ph ph-pencil-simple" aria-hidden="true" /> 编辑此篇
            </a>
          )}
        </div>
      </div>

      <article class="post-detail-shell page-layer">
        <header class="post-detail-header">
          <div class="post-detail-badges">
            {Number(post.is_pinned) === 1 && <span class="tag tag-yellow">置顶</span>}
            {post.status === 'draft' && <span class="tag tag-gray">草稿预览</span>}
            {post.visibility === 'password' && <span class="tag tag-yellow">加密篇章</span>}
            {post.visibility === 'private' && <span class="tag tag-red">仅主人可见</span>}
          </div>

          <h1 class="post-detail-title font-serif">{post.title}</h1>

          <div class="post-detail-meta font-hand">
            <span>
              <i class="ph ph-calendar-blank" aria-hidden="true" />{' '}
              {formatSiteDate(post.published_at || post.created_at, settings, false)}
            </span>
            {post.category_name && (
              <a
                href={`/posts/category/${encodeURIComponent(post.category_slug || '')}`}
                class="post-detail-cat"
              >
                <i class="ph ph-bookmark-simple" aria-hidden="true" /> {post.category_name}
              </a>
            )}
            <span>
              <i class="ph ph-eye" aria-hidden="true" /> {post.views || 0} 次阅读
            </span>
            {!locked && (
              <span>
                <i class="ph ph-text-aa" aria-hidden="true" /> 约 {words} 字 · 预计 {minutes} 分钟
              </span>
            )}
          </div>

          {(post.weather || post.mood) && (
            <div class="article-seals" aria-label="写作时的天气与心情">
              {post.weather && (
                <span class="article-seal seal-weather">
                  <i class="ph ph-cloud-sun" aria-hidden="true" /> {post.weather}
                </span>
              )}
              {post.mood && (
                <span class="article-seal seal-mood">
                  <i class="ph ph-heart" aria-hidden="true" /> {post.mood}
                </span>
              )}
            </div>
          )}
        </header>

        {locked ? (
          <section class="post-lock-card">
            <div class="post-lock-seal" aria-hidden="true">
              密
            </div>
            <h2 class="font-serif">此篇文字已加封口令</h2>
            <p class="font-hand">输入口令后将为您在当前浏览器签发 7 日通行凭证，无需重复验证。</p>
            <form
              id="post-inline-unlock-form"
              class="post-lock-form"
              data-post-id={String(post.id)}
              novalidate
            >
              <input
                id="post-inline-password"
                name="password"
                type="password"
                class="form-input encrypt-password-input"
                placeholder="请输入访问口令"
                autocomplete="off"
                required
              />
              <button type="submit" id="post-inline-submit" class="btn btn-primary">
                启封阅览
              </button>
            </form>
            <p id="post-inline-error" class="form-error hidden" role="alert" />
          </section>
        ) : (
          <div class={`post-reading-layout${showToc ? ' has-toc' : ''}`}>
            <div class="article-body" id="post-article-body">
              {raw(renderedHtml)}
            </div>

            {showToc && (
              <aside class="article-toc-aside" id="article-toc-aside" aria-label="文章目录">
                <div class="article-toc-head">
                  <span class="font-serif">篇章目录</span>
                  <button
                    type="button"
                    class="article-toc-close"
                    data-action="close-mobile-toc"
                    aria-label="收起目录"
                  >
                    <i class="ph ph-x" aria-hidden="true" />
                  </button>
                </div>
                <nav class="article-toc-list" id="article-toc-list">
                  {toc.map((h) => (
                    <a
                      href={`#${h.id}`}
                      class={`toc-link toc-lv-${h.level}`}
                      data-toc-id={h.id}
                    >
                      {h.text}
                    </a>
                  ))}
                </nav>
              </aside>
            )}
          </div>
        )}

        {!locked && tagList.length > 0 && (
          <div class="post-detail-tags">
            <span class="post-tags-label font-serif">标签：</span>
            {tagList.map((tg) => (
              <a href={`/posts?tag=${encodeURIComponent(tg)}`} class="tag tag-gray post-tag-link">
                #{tg}
              </a>
            ))}
          </div>
        )}

        <nav class="post-neighbors" aria-label="上下篇切换">
          {prevPost ? (
            <a href={`/post/${prevPost.id}`} class="neighbor-card is-prev">
              <span class="neighbor-label font-hand">
                <i class="ph ph-arrow-left" aria-hidden="true" /> 上一篇
              </span>
              <strong class="neighbor-title font-serif">{prevPost.title}</strong>
            </a>
          ) : (
            <div class="neighbor-card is-empty font-hand">已是开卷首篇</div>
          )}

          {nextPost ? (
            <a href={`/post/${nextPost.id}`} class="neighbor-card is-next">
              <span class="neighbor-label font-hand">
                下一篇 <i class="ph ph-arrow-right" aria-hidden="true" />
              </span>
              <strong class="neighbor-title font-serif">{nextPost.title}</strong>
            </a>
          ) : (
            <div class="neighbor-card is-empty is-next font-hand">已是最新一篇</div>
          )}
        </nav>
      </article>

      <PostLightbox />
    </main>
  );
};
