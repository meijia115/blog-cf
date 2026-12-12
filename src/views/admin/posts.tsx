import type { FC } from 'hono/jsx';
import type { CategoryRow, PostRow, SiteSettings } from '../../types';
import { formatSiteDate } from '../../lib/settings';
import { utcNowSql } from '../../lib/lunar';
import { Pagination } from '../partials/pagination';

export interface AdminPostListItem extends PostRow {
  category_name?: string | null;
  attachment_count?: number;
}

export interface AdminCategoryItem extends CategoryRow {
  post_count: number;
}

export interface AdminPostsPageProps {
  settings: SiteSettings;
  posts: AdminPostListItem[];
  categories: AdminCategoryItem[];
  totalCount: number;
  page: number;
  totalPages: number;
  filters: {
    cat: number;
    status: string;
    visibility: string;
    q: string;
  };
  pinnedCount: number;
}

export const AdminPostsPage: FC<AdminPostsPageProps> = ({
  settings,
  posts,
  categories,
  totalCount,
  page,
  totalPages,
  filters,
  pinnedCount,
}) => {
  const nowSql = utcNowSql();

  const buildPageHref = (targetPage: number): string => {
    const qs = new URLSearchParams();
    if (filters.cat) qs.set('cat', String(filters.cat));
    if (filters.status) qs.set('status', filters.status);
    if (filters.visibility) qs.set('visibility', filters.visibility);
    if (filters.q) qs.set('q', filters.q);
    if (targetPage > 1) qs.set('page', String(targetPage));
    const str = qs.toString();
    return str ? `/admin/posts?${str}` : '/admin/posts';
  };

  return (
    <div class="admin-page-inner">
      <div class="page-header">
        <div class="page-header-title">
          <h2 class="font-serif">文章管理</h2>
          <p class="font-hand">岁月日志编目、置顶（最多 2 篇）、批量管理与分类维护</p>
        </div>
        <div class="posts-head-cta">
          <a href="/admin/post-edit" class="btn btn-primary">
            <i class="ph ph-feather" aria-hidden="true" /> 写新文章
          </a>
        </div>
      </div>

      {/* 页签切换：文章列表 / 分类管理 */}
      <div class="tab-bar" role="tablist" aria-label="文章管理分类">
        <button
          type="button"
          class="tab-btn active"
          data-tab-target="posts-list"
          role="tab"
          aria-selected="true"
        >
          <i class="ph ph-article" aria-hidden="true" /> 文章列表
          <span class="tab-count">{totalCount}</span>
        </button>
        <button
          type="button"
          class="tab-btn"
          data-tab-target="posts-categories"
          role="tab"
          aria-selected="false"
        >
          <i class="ph ph-bookmarks-simple" aria-hidden="true" /> 分类管理
          <span class="tab-count">{categories.length}</span>
        </button>
      </div>

      {/* 1. 文章列表页签 */}
      <section id="tab-posts-list" class="tab-panel active" data-tab-panel="posts-list" role="tabpanel">
        <div class="admin-card posts-filter-card">
          <form class="posts-filter-form" method="get" action="/admin/posts">
            <select name="cat" class="form-input" aria-label="按分类筛选">
              <option value="">全部分类</option>
              {categories.map((cat) => (
                <option value={String(cat.id)} selected={filters.cat === cat.id}>
                  {cat.name}（{cat.post_count}）
                </option>
              ))}
            </select>

            <select name="status" class="form-input" aria-label="按状态筛选">
              <option value="" selected={!filters.status}>
                全部状态
              </option>
              <option value="published" selected={filters.status === 'published'}>
                已发布
              </option>
              <option value="scheduled" selected={filters.status === 'scheduled'}>
                定时发布
              </option>
              <option value="draft" selected={filters.status === 'draft'}>
                草稿
              </option>
            </select>

            <select name="visibility" class="form-input" aria-label="按可见性筛选">
              <option value="" selected={!filters.visibility}>
                全部可见性
              </option>
              <option value="public" selected={filters.visibility === 'public'}>
                公开
              </option>
              <option value="password" selected={filters.visibility === 'password'}>
                密码保护
              </option>
              <option value="private" selected={filters.visibility === 'private'}>
                仅主人可见
              </option>
            </select>

            <input
              type="search"
              name="q"
              class="form-input posts-filter-kw"
              value={filters.q}
              placeholder="搜索标题、标签或正文..."
              aria-label="搜索文章关键词"
            />

            <div class="posts-filter-btns">
              <button type="submit" class="btn btn-primary btn-sm">
                <i class="ph ph-funnel" aria-hidden="true" /> 筛选
              </button>
              {(filters.cat || filters.status || filters.visibility || filters.q) && (
                <a href="/admin/posts" class="btn btn-outline btn-sm">
                  重置
                </a>
              )}
            </div>
          </form>
        </div>

        {/* 批量操作条（由 batch-selector.js 控制显示与计数文本） */}
        <div id="posts-batch-bar" class="batch-bar hidden">
          <strong id="posts-batch-count" class="batch-count">
            已选 0 项
          </strong>
          <div class="batch-actions">
            <select id="batch-cat-select" class="form-input batch-cat-select" aria-label="批量修改目标分类">
              <option value="0">归为未分类</option>
              {categories.map((cat) => (
                <option value={String(cat.id)}>{cat.name}</option>
              ))}
            </select>
            <button type="button" class="btn btn-outline btn-sm" data-action="batch-change-cat">
              批量改分类
            </button>
            <button type="button" class="btn btn-outline btn-sm" data-action="batch-export-md">
              <i class="ph ph-download-simple" aria-hidden="true" /> 导出 Markdown
            </button>
            <button type="button" class="btn btn-danger btn-sm" data-action="batch-delete-posts">
              <i class="ph ph-trash" aria-hidden="true" /> 批量删除
            </button>
          </div>
        </div>

        <div class="admin-card">
          <div class="card-head">
            <h3 class="card-title font-serif">
              <i class="ph ph-books" aria-hidden="true" /> 共 {totalCount} 篇文章
            </h3>
            <span class="tag tag-gray">当前置顶 {pinnedCount} / 2</span>
          </div>

          <div class="table-wrap">
            <table id="admin-posts-table" class="admin-table">
              <thead>
                <tr>
                  <th class="col-check">
                    <input
                      id="posts-select-all"
                      type="checkbox"
                      aria-label="全选本页文章"
                    />
                  </th>
                  <th data-sort-key="title" data-sort-type="text">
                    标题
                  </th>
                  <th data-sort-key="category" data-sort-type="text">
                    分类
                  </th>
                  <th data-sort-key="status" data-sort-type="text">
                    状态 / 可见性
                  </th>
                  <th data-sort-key="views" data-sort-type="number">
                    阅读
                  </th>
                  <th data-sort-key="published" data-sort-type="date">
                    发布时间
                  </th>
                  <th class="col-actions">操作</th>
                </tr>
              </thead>
              <tbody>
                {posts.length === 0 ? (
                  <tr data-empty-row="1">
                    <td colSpan={7} class="table-empty font-hand">
                      暂无匹配文章，点击右上角「写新文章」落笔记录吧。
                    </td>
                  </tr>
                ) : (
                  posts.map((p) => {
                    const isScheduled = p.status === 'published' && p.published_at > nowSql;
                    const statusLabel =
                      p.status === 'draft' ? '草稿' : isScheduled ? '定时发布' : '已发布';
                    const statusTagClass =
                      p.status === 'draft'
                        ? 'tag-gray'
                        : isScheduled
                          ? 'tag-yellow'
                          : 'tag-green';
                    const visLabel =
                      p.visibility === 'password'
                        ? '密码'
                        : p.visibility === 'private'
                          ? '私有'
                          : '公开';
                    const visTagClass =
                      p.visibility === 'password'
                        ? 'tag-yellow'
                        : p.visibility === 'private'
                          ? 'tag-red'
                          : 'tag-gray';
                    const isPinned = Number(p.is_pinned) === 1;

                    return (
                      <tr data-post-row={String(p.id)}>
                        <td class="col-check">
                          <input
                            type="checkbox"
                            data-batch-item="1"
                            value={String(p.id)}
                            aria-label={`选择 ${p.title}`}
                          />
                        </td>
                        <td data-sort-val={p.title}>
                          <div class="post-title-cell">
                            <a href={`/admin/post-edit?id=${p.id}`} class="post-table-title font-serif">
                              {isPinned && <span class="tag tag-yellow">置顶</span>}
                              <span>{p.title}</span>
                            </a>
                            {(p.weather || p.mood || p.tags) && (
                              <div class="post-table-sub font-hand">
                                {p.weather && <span>{p.weather}</span>}
                                {p.mood && <span>{p.mood}</span>}
                                {p.tags && <span>#{p.tags.split(',').slice(0, 3).join(' #')}</span>}
                              </div>
                            )}
                          </div>
                        </td>
                        <td data-sort-val={p.category_name || '未分类'} class="font-hand">
                          {p.category_name || '未分类'}
                        </td>
                        <td data-sort-val={`${statusLabel}-${visLabel}`}>
                          <div class="post-status-cell">
                            <span class={`tag ${statusTagClass}`}>{statusLabel}</span>
                            <span class={`tag ${visTagClass}`}>{visLabel}</span>
                          </div>
                        </td>
                        <td data-sort-val={String(p.views || 0)} class="font-hand">
                          {p.views || 0}
                        </td>
                        <td data-sort-val={p.published_at || p.created_at} class="font-hand">
                          {formatSiteDate(p.published_at || p.created_at, settings, true)}
                        </td>
                        <td class="col-actions">
                          <div class="row-actions">
                            <a
                              href={`/admin/post-edit?id=${p.id}`}
                              class="btn btn-outline btn-xs"
                              title="编辑文章"
                            >
                              编辑
                            </a>
                            <a
                              href={`/post/${p.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              class="btn btn-outline btn-xs"
                              title="前台查看"
                            >
                              查看
                            </a>
                            <button
                              type="button"
                              class={`btn btn-outline btn-xs${isPinned ? ' is-pinned' : ''}`}
                              data-action="toggle-pin"
                              data-id={String(p.id)}
                            >
                              {isPinned ? '取消置顶' : '置顶'}
                            </button>
                            <button
                              type="button"
                              class="btn btn-outline btn-xs"
                              data-action="open-attachments"
                              data-att-count-btn={String(p.id)}
                              data-id={String(p.id)}
                              data-title={p.title}
                            >
                              附件{Number(p.attachment_count || 0) > 0 ? `(${p.attachment_count})` : ''}
                            </button>
                            <button
                              type="button"
                              class="btn btn-danger btn-xs"
                              data-action="delete-post"
                              data-id={String(p.id)}
                              data-title={p.title}
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pagination page={page} totalPages={totalPages} buildHref={buildPageHref} />
        </div>
      </section>

      {/* 2. 分类管理页签 */}
      <section id="tab-posts-categories" class="tab-panel" data-tab-panel="posts-categories" role="tabpanel">
        <div class="categories-grid">
          <form id="category-form" class="admin-card settings-form" novalidate>
            <input id="cat-id" name="id" type="hidden" value="0" />
            <h3 id="cat-form-title" class="section-heading font-serif">
              新增文章分类
            </h3>
            <div class="form-group">
              <label class="form-label" for="cat-name">
                分类名称 *
              </label>
              <input
                id="cat-name"
                name="name"
                type="text"
                class="form-input"
                placeholder="如：生活随笔、读书笔记、技术手记"
                maxLength={40}
                required
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="cat-slug">
                URL 别名（Slug，留空自动生成）
              </label>
              <input
                id="cat-slug"
                name="slug"
                type="text"
                class="form-input"
                placeholder="如：essay / reading"
                maxLength={48}
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="cat-sort">
                排序权重（越大越靠前）
              </label>
              <input
                id="cat-sort"
                name="sort"
                type="number"
                class="form-input"
                value="0"
              />
            </div>
            <div class="form-actions">
              <button
                type="button"
                id="cat-cancel-edit"
                class="btn btn-outline hidden"
                data-action="reset-cat-form"
              >
                取消编辑
              </button>
              <button type="submit" class="btn btn-primary">
                <i class="ph ph-floppy-disk" aria-hidden="true" /> 保存分类
              </button>
            </div>
          </form>

          <div class="admin-card">
            <div class="card-head">
              <h3 class="card-title font-serif">
                <i class="ph ph-bookmarks-simple" aria-hidden="true" /> 已有分类（{categories.length}）
              </h3>
            </div>

            <div id="cats-batch-bar" class="batch-bar hidden">
              <strong id="cats-batch-count" class="batch-count">
                已选 0 项
              </strong>
              <div class="batch-actions">
                <button type="button" class="btn btn-danger btn-sm" data-action="batch-delete-cats">
                  <i class="ph ph-trash" aria-hidden="true" /> 批量删除分类
                </button>
              </div>
            </div>

            <div class="table-wrap">
              <table id="admin-categories-table" class="admin-table">
                <thead>
                  <tr>
                    <th class="col-check">
                      <input id="cats-select-all" type="checkbox" aria-label="全选分类" />
                    </th>
                    <th>名称</th>
                    <th>Slug</th>
                    <th>排序</th>
                    <th>文章数</th>
                    <th class="col-actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.length === 0 ? (
                    <tr data-empty-row="1">
                      <td colSpan={6} class="table-empty font-hand">
                        暂无分类，可在左侧创建一个新分类。
                      </td>
                    </tr>
                  ) : (
                    categories.map((cat) => (
                      <tr>
                        <td class="col-check">
                          <input
                            type="checkbox"
                            data-batch-item="1"
                            value={String(cat.id)}
                            aria-label={`选择分类 ${cat.name}`}
                          />
                        </td>
                        <td class="font-serif">{cat.name}</td>
                        <td class="font-hand">
                          <span class="path-badge">{cat.slug}</span>
                        </td>
                        <td class="font-hand">{cat.sort}</td>
                        <td class="font-hand">{cat.post_count}</td>
                        <td class="col-actions">
                          <div class="row-actions">
                            <button
                              type="button"
                              class="btn btn-outline btn-xs"
                              data-action="edit-cat"
                              data-id={String(cat.id)}
                              data-name={cat.name}
                              data-slug={cat.slug}
                              data-sort={String(cat.sort)}
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              class="btn btn-danger btn-xs"
                              data-action="delete-cat"
                              data-id={String(cat.id)}
                              data-name={cat.name}
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 单篇文章附件管理弹窗（对齐 03-components.css 宣纸模态样式） */}
      <div
        id="post-attachments-modal"
        class="modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-hidden="true"
        aria-labelledby="att-modal-title"
      >
        <div class="modal-content modal-wide">
          <div class="modal-head">
            <h3 id="att-modal-title" class="font-serif">
              <i class="ph ph-paperclip" aria-hidden="true" /> 文章附件管理
            </h3>
            <button
              type="button"
              class="sy-dialog-close"
              data-action="close-attachments-modal"
              aria-label="关闭"
            >
              <i class="ph ph-x" aria-hidden="true" />
            </button>
          </div>
          <div id="att-modal-body" class="modal-body">
            <div class="sb-empty font-hand">正在读取附件清单...</div>
          </div>
        </div>
      </div>
    </div>
  );
};
