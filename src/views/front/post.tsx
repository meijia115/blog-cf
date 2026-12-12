import type { FC } from 'hono/jsx';
import { raw } from 'hono/html';
import type { PostRow, SiteSettings } from '../../types';
import type { TocHeading } from '../../lib/markdown';
import { formatCnDate } from '../../lib/lunar';
import { moduleName } from '../../lib/settings';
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
  const pubCnDate = formatCnDate(post.published_at || post.created_at, settings.timezone);

  return (
    <main class="book-main tex-paper post-detail-main">
      <div class="post-detail-shell page-layer">
        <header class="post-detail-header">
          <div class="post-header-top">
            <a href="/posts" class="back-link">
              <i class="ph ph-arrow-left" aria-hidden="true" /> 返回{moduleName(settings, 'posts')}
            </a>
            {isAdmin && (
              <a href={`/admin/post-edit?id=${post.id}`} class="post-edit-link font-serif">
                <i class="ph ph-pencil-simple" aria-hidden="true" /> 编辑
              </a>
            )}
          </div>

          <h2 class="post-detail-title font-serif">{post.title}</h2>

          <div class="post-meta-row font-hand">
            <span class="post-meta-item">
              <i class="ph ph-calendar-blank" aria-hidden="true" /> {pubCnDate}
            </span>
            {post.category_name && post.category_slug ? (
              <a
                href={`/posts/category/${encodeURIComponent(post.category_slug)}`}
                class="post-meta-item post-cat-link"
              >
                <i class="ph ph-folder" aria-hidden="true" /> {post.category_name}
              </a>
            ) : (
              <span class="post-meta-item">
                <i class="ph ph-folder" aria-hidden="true" /> 未分类
              </span>
            )}
            <span class="post-meta-item">
              <i class="ph ph-eye" aria-hidden="true" /> {post.views || 0} 阅
            </span>
            {!locked && words > 0 && (
              <span class="post-meta-item">
                <i class="ph ph-book-open-text" aria-hidden="true" /> 约 {words.toLocaleString('zh-CN')} 字 · 阅读约 {minutes} 分钟
              </span>
            )}
            {Number(post.is_pinned) === 1 && (
              <span class="post-meta-item post-meta-accent">
                <i class="ph-fill ph-push-pin" aria-hidden="true" /> 置顶
              </span>
            )}
            {post.visibility === 'password' && (
              <span class="post-meta-item post-meta-accent">
                <i class="ph ph-lock-key" aria-hidden="true" /> 加密
              </span>
            )}
            {post.visibility === 'private' && (
              <span class="post-meta-item post-meta-accent">
                <i class="ph ph-eye-slash" aria-hidden="true" /> 仅自己可见
              </span>
            )}
            {post.status === 'draft' && <span class="tag tag-gray">草稿预览</span>}

            {(post.weather || post.mood) && (
              <span class="post-seals" aria-label="天气与心情印章">
                {post.weather && (
                  <span class="post-seal-item">
                    <span class="article-seal article-seal-weather">{post.weather}</span>
                    <span class="post-seal-label">天气</span>
                  </span>
                )}
                {post.mood && (
                  <span class="post-seal-item">
                    <span class="article-seal article-seal-mood">{post.mood}</span>
                    <span class="post-seal-label">心情</span>
                  </span>
                )}
              </span>
            )}
          </div>
        </header>

        {locked ? (
          <section class="locked-article">
            <div class="hero-seal" aria-hidden="true">
              密
            </div>
            <p class="locked-article-hint font-hand">此篇已封缄，需凭口令启阅。</p>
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
                <i class="ph ph-lock-key-open" aria-hidden="true" /> 启封阅览
              </button>
            </form>
            <p id="post-inline-error" class="form-error hidden" role="alert" />
          </section>
        ) : (
          <>
            <div class={`post-layout${showToc ? ' has-toc' : ''}`}>
              {showToc && (
                <aside class="article-toc-aside" id="article-toc" aria-label="章节目次">
                  <button
                    type="button"
                    class="toc-head"
                    id="article-toc-toggle"
                    data-action="toggle-article-toc"
                    aria-expanded="true"
                  >
                    <span>
                      <i class="ph ph-list-dashes" aria-hidden="true" /> 章节目次
                    </span>
                    <i class="ph ph-caret-down toc-caret" aria-hidden="true" />
                  </button>
                  <ol class="toc-list" id="article-toc-list">
                    {toc.map((h) => (
                      <li class={`toc-item toc-lv-${h.level}`}>
                        <a href={`#${h.id}`} data-toc-id={h.id}>
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ol>
                </aside>
              )}

              <article class="article-body" id="post-article-body">
                {raw(renderedHtml)}
              </article>
            </div>

            {tagList.length > 0 && (
              <div class="post-detail-tags">
                <span class="post-detail-tags-label font-serif">
                  <i class="ph ph-tag" aria-hidden="true" /> 文章标签：
                </span>
                {tagList.map((tg) => (
                  <a href={`/posts?tag=${encodeURIComponent(tg)}`} class="post-tag-chip">
                    <i class="ph ph-tag" aria-hidden="true" /> {tg}
                  </a>
                ))}
              </div>
            )}
          </>
        )}

        {(prevPost || nextPost) && (
          <nav class="post-prev-next font-serif" aria-label="上下篇切换">
            {prevPost ? (
              <a href={`/post/${prevPost.id}`} class="post-nav-link is-prev">
                <span class="post-nav-dir">← 前尘</span>
                <span class="post-nav-title">上一篇：{prevPost.title}</span>
              </a>
            ) : (
              <span />
            )}

            {nextPost && (
              <a href={`/post/${nextPost.id}`} class="post-nav-link is-next">
                <span class="post-nav-dir">后记 →</span>
                <span class="post-nav-title">下一篇：{nextPost.title}</span>
              </a>
            )}
          </nav>
        )}

        {/* 文末「书后留笺」占位（阶段 5 接入真实评论与邮件通知） */}
        {!locked && (
          <section class="cmt-section cmt-placeholder" aria-label="书后留笺">
            <span class="cmt-corner cmt-corner-tl" aria-hidden="true" />
            <span class="cmt-corner cmt-corner-br" aria-hidden="true" />
            <h3 class="cmt-title">
              <i class="ph ph-feather" aria-hidden="true" />
              <span>书后留笺</span>
              <span class="cmt-count">（暂未启笺）</span>
            </h3>
            <p class="cmt-placeholder-text font-hand">
              素笺已备，待阶段 5 接入留言板与评论流后即可在此挥毫交流。
            </p>
          </section>
        )}
      </div>

      <PostLightbox />
    </main>
  );
};
