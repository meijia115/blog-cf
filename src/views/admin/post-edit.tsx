import type { FC } from 'hono/jsx';
import type { CategoryRow, PostRow, SiteSettings } from '../../types';
import { utcNowSql, utcSqlToLocalDateTime } from '../../lib/lunar';
import { safeJsonForScript } from '../../lib/markdown';

export interface PostEditAttachment {
  id: number;
  name: string;
  size_text: string;
  url: string;
  is_image: boolean;
}

export interface PostEditPageProps {
  settings: SiteSettings;
  post: PostRow | null;
  categories: CategoryRow[];
  existingTags: string[];
  attachments: PostEditAttachment[];
  aiReady: boolean;
  aiModel: string;
  storageLabel: string;
  storageMode: 's3' | 'r2_native' | 'none';
  storageNotice?: string;
}

const WEATHER_PRESETS = ['晴朗', '多云', '微风', '小雨', '骤雨', '落雪', '秋凉', '月夜'];
const MOOD_PRESETS = ['宁静', '欢喜', '松弛', '思索', '微醺', '感怀', '充实', '淡然'];

export const PostEditPage: FC<PostEditPageProps> = ({
  settings,
  post,
  categories,
  existingTags,
  attachments,
  aiReady,
  aiModel,
  storageLabel,
  storageMode,
  storageNotice,
}) => {
  const isEdit = Boolean(post);
  const postId = post?.id ?? 0;
  const nowSql = utcNowSql();
  const isScheduled = Boolean(post && post.status === 'published' && post.published_at > nowSql);
  const pubLocal = post?.published_at
    ? utcSqlToLocalDateTime(post.published_at, settings.timezone)
    : utcSqlToLocalDateTime(nowSql, settings.timezone);

  const initData = safeJsonForScript({
    postId,
    postStatus: post?.status || 'draft',
    siteTimezone: settings.timezone,
    aiReady,
    aiModel,
    storageMode,
    storageLabel,
    passwordSet: Boolean(post?.password_hash),
    attachments,
    updatedAt: post?.updated_at || '',
  });

  return (
    <div class="editor-page-shell" id="editor-page-shell">
      <script
        id="post-editor-initial-data"
        type="application/json"
        dangerouslySetInnerHTML={{ __html: initData }}
      />

      {/* 1. 顶部粘性工具与状态栏（含自动保存呼吸灯） */}
      <header class="editor-topbar">
        <div class="editor-topbar-left">
          <a href="/admin/posts" class="btn btn-outline btn-sm">
            <i class="ph ph-arrow-left" aria-hidden="true" /> 返回列表
          </a>
          <div class="autosave-pill" id="autosave-pill" title="编辑内容将自动暂存到本地与草稿">
            <span class="autosave-dot" id="autosave-dot" aria-hidden="true" />
            <span id="autosave-text" class="font-hand">
              {isEdit ? '已载入云端稿件' : '新稿待落笔'}
            </span>
          </div>
          <span id="editor-word-stat" class="editor-word-stat font-hand">
            0 字 · 约 1 分钟
          </span>
        </div>

        <div class="editor-topbar-right">
          <span class="tag tag-gray editor-storage-tag" title="粘贴截图或拖拽文件时的目标存储">
            <i class="ph ph-cloud-arrow-up" aria-hidden="true" /> {storageLabel}
          </span>
          <a
            id="editor-view-link"
            href={postId ? `/post/${postId}` : '#'}
            target="_blank"
            rel="noopener noreferrer"
            class={`btn btn-outline btn-sm${postId ? '' : ' hidden'}`}
          >
            <i class="ph ph-arrow-square-out" aria-hidden="true" /> 查看
          </a>
          <button type="button" class="btn btn-outline btn-sm" id="btn-save-draft" data-action="save-draft">
            <i class="ph ph-floppy-disk" aria-hidden="true" /> 存草稿
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-publish-post" data-action="publish-post">
            <i class="ph ph-paper-plane-tilt" aria-hidden="true" />{' '}
            {post?.status === 'published' ? '更新文章' : '发布文章'}
          </button>
        </div>
      </header>

      {/* 存储回退提醒（如文章存储绑定了 OpenList 而回退到内置 R2） */}
      {storageNotice && (
        <div class="info-banner font-hand" role="status">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{storageNotice}</span>
        </div>
      )}

      {/* 定时发布状态提醒 */}
      {isScheduled && (
        <div id="scheduled-publish-banner" class="scheduled-banner font-hand" role="status">
          <i class="ph ph-clock-countdown" aria-hidden="true" />
          <span>
            定时发布已设定：本篇将于 <strong>{pubLocal.replace('T', ' ')}</strong>（{settings.timezone}）自动公开展示，此前仅主人可见。
          </span>
        </div>
      )}

      {/* 2. 浏览器本机暂存防丢恢复横幅 */}
      <div id="draft-recovery-banner" class="recovery-banner hidden" role="status">
        <div class="recovery-banner-text font-hand">
          <i class="ph ph-clock-counter-clockwise" aria-hidden="true" />
          <span id="draft-recovery-msg">检测到浏览器本机存在更新的未提交暂存稿件，是否恢复？</span>
        </div>
        <div class="recovery-banner-actions">
          <button type="button" class="btn btn-primary btn-xs" data-action="restore-local-draft">
            恢复暂存
          </button>
          <button type="button" class="btn btn-outline btn-xs" data-action="dismiss-local-draft">
            忽略
          </button>
        </div>
      </div>

      {/* 3. 可折叠文章属性胶囊区 */}
      <section class="editor-meta-card">
        <div class="editor-capsules-bar">
          <button
            type="button"
            class="meta-capsule"
            data-capsule-toggle="meta-panel-basic"
            aria-expanded="false"
          >
            <i class="ph ph-sliders-horizontal" aria-hidden="true" />
            <span id="cap-label-cat">分类与可见性</span>
            <i class="ph ph-caret-down" aria-hidden="true" />
          </button>

          <button
            type="button"
            class="meta-capsule"
            data-capsule-toggle="meta-panel-stamp"
            aria-expanded="false"
          >
            <i class="ph ph-stamp" aria-hidden="true" />
            <span id="cap-label-stamp">天气与心情印章</span>
            <i class="ph ph-caret-down" aria-hidden="true" />
          </button>

          <button
            type="button"
            class="meta-capsule"
            data-capsule-toggle="meta-panel-seo"
            aria-expanded="false"
          >
            <i class="ph ph-tag" aria-hidden="true" />
            <span id="cap-label-tags">摘要与标签</span>
            <i class="ph ph-caret-down" aria-hidden="true" />
          </button>

          <button
            type="button"
            class="meta-capsule"
            data-capsule-toggle="meta-panel-attachments"
            aria-expanded="false"
          >
            <i class="ph ph-paperclip" aria-hidden="true" />
            <span id="cap-label-att">附件清单（{attachments.length}）</span>
            <i class="ph ph-caret-down" aria-hidden="true" />
          </button>
        </div>

        {/* 胶囊面板 A：分类、可见性、密码、置顶、定时发布 */}
        <div id="meta-panel-basic" class="meta-capsule-panel hidden">
          <div class="meta-panel-grid">
            <div class="form-group">
              <label class="form-label" for="post-category">
                所属分类
              </label>
              <select id="post-category" class="form-input">
                <option value="0">-- 未分类 --</option>
                {categories.map((c) => (
                  <option value={String(c.id)} selected={post?.category_id === c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="post-visibility">
                可见性
              </label>
              <select id="post-visibility" class="form-input">
                <option value="public" selected={!post || post.visibility === 'public'}>
                  公开可见
                </option>
                <option value="password" selected={post?.visibility === 'password'}>
                  密码保护（加密篇章）
                </option>
                <option value="private" selected={post?.visibility === 'private'}>
                  仅主人可见（私密）
                </option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="post-published-at">
                发布时间（设未来时间即定时发布）
              </label>
              <div class="pubtime-row">
                <input
                  id="post-published-at"
                  type="datetime-local"
                  class="form-input"
                  value={pubLocal}
                />
                <button
                  type="button"
                  class="btn btn-outline btn-xs"
                  data-action="set-now-time"
                  title="设为当前站点时刻"
                >
                  此刻
                </button>
              </div>
            </div>

            <div
              class={`form-group${post?.visibility === 'password' ? '' : ' hidden'}`}
              id="post-password-group"
            >
              <label class="form-label" for="post-password">
                访问口令 {post?.password_hash ? '（已设，留空保持不变）' : '*'}
              </label>
              <input
                id="post-password"
                type="password"
                class="form-input"
                autocomplete="new-password"
                placeholder={post?.password_hash ? '已加密保存，留空则不修改' : '输入访问口令（2～64 位）'}
              />
            </div>
          </div>

          <label class="check-inline font-hand mt-2">
            <input id="post-is-pinned" type="checkbox" checked={Number(post?.is_pinned) === 1} />
            <span>置顶此篇文章（全站最多同时置顶 2 篇）</span>
          </label>
        </div>

        {/* 胶囊面板 B：天气与心情快捷印章 */}
        <div id="meta-panel-stamp" class="meta-capsule-panel hidden">
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="post-weather">
                天气印章（朱砂印）
              </label>
              <input
                id="post-weather"
                type="text"
                class="form-input"
                value={post?.weather || ''}
                maxLength={20}
                placeholder="自由填写或点选下方快捷印章"
              />
              <div class="stamp-chips">
                {WEATHER_PRESETS.map((w) => (
                  <button
                    type="button"
                    class="stamp-chip"
                    data-stamp-target="post-weather"
                    data-stamp-value={w}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="post-mood">
                心情印章（青黛印）
              </label>
              <input
                id="post-mood"
                type="text"
                class="form-input"
                value={post?.mood || ''}
                maxLength={20}
                placeholder="自由填写或点选下方快捷印章"
              />
              <div class="stamp-chips">
                {MOOD_PRESETS.map((m) => (
                  <button
                    type="button"
                    class="stamp-chip is-mood"
                    data-stamp-target="post-mood"
                    data-stamp-value={m}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 胶囊面板 C：摘要与标签 */}
        <div id="meta-panel-seo" class="meta-capsule-panel hidden">
          <div class="form-group">
            <label class="form-label" for="post-tags">
              文章标签（逗号分隔，最多 12 个）
            </label>
            <input
              id="post-tags"
              type="text"
              class="form-input"
              value={post?.tags || ''}
              placeholder="如：日常, 读书, 随想"
            />
            {existingTags.length > 0 && (
              <div class="stamp-chips" aria-label="站点已有标签快捷点选">
                {existingTags.slice(0, 16).map((tg) => (
                  <button type="button" class="stamp-chip" data-add-tag={tg}>
                    #{tg}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div class="form-group">
            <label class="form-label" for="post-excerpt">
              文章摘要（留空时保存自动摘取正文前 140 字）
            </label>
            <textarea
              id="post-excerpt"
              rows={2}
              class="form-input"
              maxLength={260}
              placeholder="简述文章大意，用于搜索引擎与文章提要..."
            >
              {post?.excerpt || ''}
            </textarea>
          </div>
        </div>

        {/* 胶囊面板 D：已上传附件清单 */}
        <div id="meta-panel-attachments" class="meta-capsule-panel hidden">
          <div class="att-panel-head">
            <span class="field-hint font-hand">
              支持直接在编辑区粘贴截图（Ctrl+V）或拖拽图片/文件上传，亦可点击下方按钮选取文件。
            </span>
            <button type="button" class="btn btn-outline btn-xs" data-action="trigger-upload">
              <i class="ph ph-upload-simple" aria-hidden="true" /> 上传附件
            </button>
          </div>
          <div id="editor-attachments-list" class="editor-att-list" />
        </div>
      </section>

      {/* 4. 沉浸式稿纸写作区（支持左右分栏预览与全屏专注模式） */}
      <section class="editor-workspace" id="editor-workspace">
        <div class="editor-title-wrap">
          <input
            id="post-title"
            type="text"
            class="editor-title-input font-serif"
            value={post?.title || ''}
            maxLength={180}
            placeholder="在此落下文章标题..."
            aria-label="文章标题"
          />
        </div>

        {/* 强制复用阶段 2 封装的 md-toolbar.js */}
        <div id="editor-md-toolbar" class="md-toolbar editor-md-toolbar" />

        <input
          id="editor-file-input"
          type="file"
          class="hidden"
          multiple
          aria-label="上传图片或附件"
        />

        <div class="editor-panes" id="editor-panes">
          <div class="editor-write-pane" id="editor-write-pane">
            <textarea
              id="post-content"
              class="editor-textarea"
              placeholder="宣纸已铺展，支持标准 Markdown 语法；可直接粘贴截图或拖拽文件至此上传..."
              aria-label="文章正文 Markdown"
            >
              {post?.content || ''}
            </textarea>
            <div id="editor-drop-overlay" class="editor-drop-overlay hidden" aria-hidden="true">
              <div class="editor-drop-box font-serif">
                <i class="ph ph-cloud-arrow-up" aria-hidden="true" />
                <span>松开鼠标即可上传并插入正文</span>
              </div>
            </div>
          </div>

          <div class="editor-preview-pane hidden" id="editor-preview-pane">
            <div class="editor-preview-head font-hand">
              <span>实时排版预览</span>
              <button
                type="button"
                class="btn btn-outline btn-xs"
                data-action="close-preview-pane"
              >
                收起预览
              </button>
            </div>
            <div id="editor-preview-body" class="article-body editor-preview-body" />
          </div>
        </div>
      </section>

      {/* 5. AI 写作助手右侧滑出抽屉 */}
      <div id="ai-drawer-backdrop" class="ai-drawer-backdrop" />
      <aside
        id="ai-drawer"
        class="ai-drawer"
        role="dialog"
        aria-modal="false"
        aria-label="AI 写作助手"
      >
        <div class="ai-drawer-header">
          <div class="ai-drawer-title">
            <i class="ph ph-sparkle" aria-hidden="true" />
            <div>
              <h3 class="font-serif">AI 写作助手</h3>
              <p class="font-hand">
                {aiReady ? `当前模型：${aiModel}` : '尚未启用模型，请前往系统设置配置'}
              </p>
            </div>
          </div>
          <button
            type="button"
            class="sy-dialog-close"
            data-action="close-ai-drawer"
            aria-label="关闭 AI 助手"
          >
            <i class="ph ph-x" aria-hidden="true" />
          </button>
        </div>

        {!aiReady ? (
          <div class="ai-drawer-body">
            <div class="ai-unconfigured-box">
              <i class="ph ph-sliders-horizontal" aria-hidden="true" />
              <h4 class="font-serif">尚未开启 AI 写作助手</h4>
              <p class="font-hand">
                支持 Google Gemini、Cloudflare Workers AI 及 OpenAI / DeepSeek 兼容接口，密钥采用 AES-256-GCM 加密存库。
              </p>
              <a href="/admin/settings#ai" class="btn btn-primary btn-sm">
                前往配置 AI 模型
              </a>
            </div>
          </div>
        ) : (
          <div class="ai-drawer-body">
            <div class="ai-mode-tabs" role="tablist">
              <button
                type="button"
                class="ai-mode-tab active"
                data-ai-tab="write"
                role="tab"
                aria-selected="true"
              >
                拟纲续写
              </button>
              <button
                type="button"
                class="ai-mode-tab"
                data-ai-tab="polish"
                role="tab"
                aria-selected="false"
              >
                润色改写
              </button>
              <button
                type="button"
                class="ai-mode-tab"
                data-ai-tab="format"
                role="tab"
                aria-selected="false"
              >
                整理排版
              </button>
              <button
                type="button"
                class="ai-mode-tab"
                data-ai-tab="meta"
                role="tab"
                aria-selected="false"
              >
                提要摘签
              </button>
            </div>

            {/* 选项区 A：拟纲续写 */}
            <div class="ai-task-opts" data-ai-panel="write">
              <label class="form-label">创作模式</label>
              <div class="ai-chip-row">
                <button type="button" class="ai-chip active" data-ai-opt="writeMode" data-val="outline">
                  拟定提纲
                </button>
                <button type="button" class="ai-chip" data-ai-opt="writeMode" data-val="continue">
                  自然续写
                </button>
                <button type="button" class="ai-chip" data-ai-opt="writeMode" data-val="expand">
                  细节扩写
                </button>
              </div>
              <p class="field-hint font-hand">
                选中文字时将围绕选区扩写或续写；未选中时参考标题与上下文生成。
              </p>
            </div>

            {/* 选项区 B：润色改写 */}
            <div class="ai-task-opts hidden" data-ai-panel="polish">
              <label class="form-label">润色范围</label>
              <div class="ai-chip-row">
                <button type="button" class="ai-chip active" data-ai-opt="polishScope" data-val="selection">
                  划词选区
                </button>
                <button type="button" class="ai-chip" data-ai-opt="polishScope" data-val="paragraph">
                  当前段落
                </button>
                <button type="button" class="ai-chip" data-ai-opt="polishScope" data-val="full">
                  全文润色
                </button>
              </div>
              <label class="form-label mt-2">行文风格</label>
              <div class="ai-chip-row">
                <button type="button" class="ai-chip active" data-ai-opt="polishStyle" data-val="natural">
                  温润自然
                </button>
                <button type="button" class="ai-chip" data-ai-opt="polishStyle" data-val="concise">
                  精炼克制
                </button>
                <button type="button" class="ai-chip" data-ai-opt="polishStyle" data-val="literary">
                  书卷雅致
                </button>
                <button type="button" class="ai-chip" data-ai-opt="polishStyle" data-val="formal">
                  清晰严谨
                </button>
              </div>
            </div>

            {/* 选项区 C：整理排版 */}
            <div class="ai-task-opts hidden" data-ai-panel="format">
              <div class="info-banner font-hand">
                <i class="ph ph-shield-check" aria-hidden="true" />
                <span>
                  整理排版会自动为代码块、行内代码、图片与链接加注占位符保护，仅优化段落层级、标点与空行，确保结构不被破坏。
                </span>
              </div>
            </div>

            {/* 选项区 D：提要摘签 */}
            <div class="ai-task-opts hidden" data-ai-panel="meta">
              <p class="field-hint font-hand">
                将自动读取当前标题与正文，生成凝练摘要，并优先参考站点已有标签推荐 3～5 个标签。
              </p>
            </div>

            <div class="form-group mt-2" id="ai-instruction-group">
              <label class="form-label" for="ai-instruction">
                补充要求（可选）
              </label>
              <input
                id="ai-instruction"
                type="text"
                class="form-input"
                placeholder="如：保持第一人称、更偏日常散文口吻..."
              />
            </div>

            <div class="ai-run-row">
              <button type="button" class="btn btn-primary" id="btn-ai-run" data-action="run-ai-task">
                <i class="ph ph-sparkle" aria-hidden="true" /> 开始生成
              </button>
              <button
                type="button"
                class="btn btn-outline hidden"
                id="btn-ai-undo"
                data-action="undo-ai-apply"
              >
                <i class="ph ph-arrow-u-up-left" aria-hidden="true" /> 一键撤回上次修改
              </button>
            </div>

            <div id="ai-status-box" class="ai-status-box hidden" role="status" />

            {/* 文本对照结果区（拟纲续写 / 润色改写 / 整理排版） */}
            <div id="ai-diff-panel" class="ai-diff-panel hidden">
              <div class="ai-compare-block" id="ai-original-block">
                <span class="ai-compare-label font-serif">原文参考</span>
                <pre id="ai-original-preview" class="ai-original-preview" />
              </div>
              <div class="ai-compare-block">
                <span class="ai-compare-label font-serif">AI 建议稿（可微调后再应用）</span>
                <textarea id="ai-suggestion-text" rows={9} class="form-input ai-suggestion-textarea" />
              </div>
              <div class="ai-apply-actions">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  id="btn-ai-apply"
                  data-action="apply-ai-suggestion"
                >
                  <i class="ph ph-check" aria-hidden="true" /> 应用到正文
                </button>
                <button
                  type="button"
                  class="btn btn-outline btn-sm"
                  data-action="append-ai-suggestion"
                >
                  追加至文末
                </button>
              </div>
            </div>

            {/* 提要摘签结果区 */}
            <div id="ai-meta-panel" class="ai-diff-panel hidden">
              <div class="form-group">
                <label class="form-label" for="ai-meta-excerpt">
                  建议摘要
                </label>
                <textarea id="ai-meta-excerpt" rows={3} class="form-input" />
              </div>
              <div class="form-group">
                <label class="form-label" for="ai-meta-tags">
                  建议标签（逗号分隔）
                </label>
                <input id="ai-meta-tags" type="text" class="form-input" />
              </div>
              <div class="ai-apply-actions">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  data-action="apply-ai-meta"
                >
                  <i class="ph ph-check" aria-hidden="true" /> 一键填入摘要与标签
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
