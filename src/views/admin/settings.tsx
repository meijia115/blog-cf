import type { FC } from 'hono/jsx';
import type {
  AdminUser,
  BackupRow,
  BusinessKey,
  ModuleKey,
  SiteSettings,
  StorageBindingRow,
  StoragePublicView,
} from '../../types';
import { getSealChar } from '../../lib/seal';
import {
  formatSiteDate,
  MODULE_DEFAULTS,
  MODULE_SUB_DEFAULTS,
  TIMEZONE_OPTIONS,
} from '../../lib/settings';
import { humanSize } from '../../lib/storage/path';
import { SettingsStoragePanel } from './settings-storage';

export interface SettingsPageProps {
  settings: SiteSettings;
  adminUser: AdminUser;
  storages: StoragePublicView[];
  bindings: Record<BusinessKey, StorageBindingRow | null>;
  backups: BackupRow[];
}

const NAV_KEYS: ReadonlyArray<ModuleKey> = [
  'home',
  'posts',
  'albums',
  'drive',
  'nav',
  'archive',
  'guestbook',
  'todo',
];

export const SettingsPage: FC<SettingsPageProps> = ({
  settings,
  adminUser,
  storages,
  bindings,
  backups,
}) => {
  const sealChar = getSealChar(settings.site_seal_text);
  const aiKeySet = Boolean(settings.ai_api_key_enc);
  const tsSecretSet = Boolean(settings.turnstile_secret_key);

  return (
    <div class="admin-page-inner">
      <div class="page-header">
        <div class="page-header-title">
          <h2 class="font-serif">系统设置</h2>
          <p class="font-hand">站点基础信息、存储空间、安全防护与备份计划</p>
        </div>
        <div class="page-header-seal" aria-hidden="true">
          <span class="seal-bg-text font-calli">设置</span>
          <div class="seal-icon">设</div>
        </div>
      </div>

      {/* 顶部 6 个主页签 */}
      <div class="tab-bar" role="tablist" aria-label="系统设置分类">
        <button type="button" class="tab-btn active" data-tab-target="basic" role="tab" aria-selected="true">
          <i class="ph ph-sliders-horizontal" aria-hidden="true" /> 基础设置
        </button>
        <button type="button" class="tab-btn" data-tab-target="storage" role="tab" aria-selected="false">
          <i class="ph ph-hard-drives" aria-hidden="true" /> 存储设置
        </button>
        <button type="button" class="tab-btn" data-tab-target="ai" role="tab" aria-selected="false">
          <i class="ph ph-sparkle" aria-hidden="true" /> AI 助手
        </button>
        <button type="button" class="tab-btn" data-tab-target="security" role="tab" aria-selected="false">
          <i class="ph ph-shield-check" aria-hidden="true" /> 安全设置
        </button>
        <button type="button" class="tab-btn" data-tab-target="timezone" role="tab" aria-selected="false">
          <i class="ph ph-clock" aria-hidden="true" /> 时区设置
        </button>
        <button type="button" class="tab-btn" data-tab-target="backup" role="tab" aria-selected="false">
          <i class="ph ph-archive-box" aria-hidden="true" /> 备份还原
        </button>
      </div>

      {/* 1. 基础设置 */}
      <section id="tab-basic" class="tab-panel active" data-tab-panel="basic" role="tabpanel">
        <form id="form-basic" class="admin-card settings-form" data-settings-section="basic" novalidate>
          <h3 class="section-heading font-serif">站点与印章</h3>
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="cfg-blog-title">
                站点名称 *
              </label>
              <input
                id="cfg-blog-title"
                name="blog_title"
                type="text"
                class="form-input"
                value={settings.blog_title}
                maxLength={40}
                required
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-subtitle">
                书脊副标题
              </label>
              <input
                id="cfg-subtitle"
                name="subtitle"
                type="text"
                class="form-input"
                value={settings.subtitle}
                maxLength={80}
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-seal-text">
                站点印章字（用于浏览器 Favicon）
              </label>
              <div class="seal-preview-row">
                <input
                  id="cfg-seal-text"
                  name="site_seal_text"
                  type="text"
                  class="form-input seal-char-input"
                  value={sealChar}
                  maxLength={2}
                />
                <div class="seal-live-box" id="seal-live-preview" aria-label="印章实时预览">
                  {sealChar}
                </div>
                <span class="field-hint font-hand">填 1 个汉字，如「岁」「立」「茶」</span>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-copyright">
                底部版权落款
              </label>
              <input
                id="cfg-copyright"
                name="copyright"
                type="text"
                class="form-input"
                value={settings.copyright}
              />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="cfg-footer-text">
              书脊页脚短句
            </label>
            <input
              id="cfg-footer-text"
              name="footer_text"
              type="text"
              class="form-input"
              value={settings.footer_text}
            />
          </div>

          <div class="form-group">
            <label class="form-label" for="cfg-epigraph">
              首页卷首题记（支持换行）
            </label>
            <textarea
              id="cfg-epigraph"
              name="epigraph"
              rows={4}
              class="form-input"
            >
              {settings.epigraph}
            </textarea>
          </div>

          <div class="settings-divider" />
          <details class="settings-collapsible" id="nav-labels-collapsible">
            <summary class="settings-collapsible-summary">
              <span class="settings-collapsible-title font-serif">
                <i class="ph ph-caret-right settings-collapsible-arrow" aria-hidden="true" />
                导航菜单与副标题称谓
              </span>
              <span class="settings-collapsible-meta font-hand">默认折叠 · 点击展开自定义古风导航名称</span>
            </summary>
            <div class="settings-collapsible-body">
              <div class="section-head-row">
                <p class="field-hint font-hand">留空即使用默认古风名称与英文副题。</p>
                <button
                  type="button"
                  class="btn btn-outline btn-sm"
                  data-action="reset-nav-labels"
                >
                  恢复默认称谓
                </button>
              </div>

              <div class="nav-label-grid">
                {NAV_KEYS.map((k) => (
                  <div class="nav-label-row">
                    <div class="form-group">
                      <label class="form-label" for={`cfg-nav-${k}`}>
                        {MODULE_DEFAULTS[k]}
                      </label>
                      <input
                        id={`cfg-nav-${k}`}
                        name={`nav_label_${k}`}
                        type="text"
                        class="form-input"
                        value={settings[`nav_label_${k}`] || ''}
                        placeholder={MODULE_DEFAULTS[k]}
                      />
                    </div>
                    {k !== 'home' ? (
                      <div class="form-group">
                        <label class="form-label" for={`cfg-sub-${k}`}>
                          英文副题
                        </label>
                        <input
                          id={`cfg-sub-${k}`}
                          name={`nav_sub_${k}`}
                          type="text"
                          class="form-input"
                          value={settings[`nav_sub_${k}`] || ''}
                          placeholder={MODULE_SUB_DEFAULTS[k]}
                        />
                      </div>
                    ) : (
                      <div class="form-group" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </details>

          <div class="settings-divider" />
          <h3 class="section-heading font-serif">网盘与 SEO</h3>

          <label class="check-inline font-hand mb-3">
            <input
              id="cfg-lyrics-api"
              name="drive_lyrics_api_enabled"
              type="checkbox"
              checked={settings.drive_lyrics_api_enabled !== '0'}
            />
            <span>网盘音频展卷台未找到同目录 LRC 歌词时，允许按歌名自动检索在线歌词</span>
          </label>

          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="cfg-seo-title">
                SEO 标题后缀（留空则使用站点名称）
              </label>
              <input
                id="cfg-seo-title"
                name="seo_title"
                type="text"
                class="form-input"
                value={settings.seo_title}
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-seo-keywords">
                SEO 关键词（逗号分隔）
              </label>
              <input
                id="cfg-seo-keywords"
                name="seo_keywords"
                type="text"
                class="form-input"
                value={settings.seo_keywords}
              />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="cfg-seo-desc">
              SEO 站点描述
            </label>
            <textarea id="cfg-seo-desc" name="seo_description" rows={2} class="form-input">
              {settings.seo_description}
            </textarea>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn btn-primary">
              <i class="ph ph-floppy-disk" aria-hidden="true" /> 保存基础设置
            </button>
          </div>
        </form>
      </section>

      {/* 2. 存储设置（独立子组件） */}
      <SettingsStoragePanel storages={storages} bindings={bindings} />

      {/* 3. AI 助手配置 */}
      <section id="tab-ai" class="tab-panel" data-tab-panel="ai" role="tabpanel">
        <form id="form-ai" class="admin-card settings-form" data-settings-section="ai" novalidate>
          <h3 class="section-heading font-serif">AI 写作助手配置</h3>
          <p class="field-hint font-hand mb-3">
            文章写作台右侧 AI 抽屉将直接调用此处保存的模型凭证；API Key 经 AES-256-GCM 加密后入库，支持保存前拉取可用模型与实时测试连接。
          </p>

          <label class="check-inline font-hand mb-3">
            <input
              id="cfg-ai-enabled"
              name="ai_enabled"
              type="checkbox"
              checked={settings.ai_enabled === '1'}
            />
            <span>启用后台 AI 写作助手（拟纲续写、润色改写、整理排版、提要摘签）</span>
          </label>

          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="cfg-ai-provider">
                服务商协议
              </label>
              <select id="cfg-ai-provider" name="ai_provider" class="form-input">
                <option value="gemini" selected={settings.ai_provider === 'gemini'}>
                  Google Gemini API
                </option>
                <option value="openai" selected={settings.ai_provider === 'openai'}>
                  OpenAI / DeepSeek / 兼容接口
                </option>
                <option value="cloudflare" selected={settings.ai_provider === 'cloudflare'}>
                  Cloudflare Workers AI
                </option>
                <option value="custom" selected={settings.ai_provider === 'custom'}>
                  自定义 OpenAI 兼容网关
                </option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-ai-model">
                模型名称
              </label>
              <div class="ai-model-row">
                <input
                  id="cfg-ai-model"
                  name="ai_model"
                  type="text"
                  class="form-input"
                  value={settings.ai_model}
                  placeholder="如：gemini-2.5-flash / deepseek-chat"
                />
                <button
                  type="button"
                  class="btn btn-outline btn-sm"
                  data-action="fetch-ai-models"
                >
                  <i class="ph ph-arrows-clockwise" aria-hidden="true" /> 拉取模型
                </button>
              </div>
              <select
                id="ai-model-picker"
                class="form-input ai-model-picker hidden"
                aria-label="选择已拉取的模型"
              />
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-ai-base-url">
                接口基址（Base URL，留空使用官方默认）
              </label>
              <input
                id="cfg-ai-base-url"
                name="ai_base_url"
                type="url"
                class="form-input"
                value={settings.ai_base_url}
                placeholder="https://api.deepseek.com/v1"
              />
            </div>
            <div class="form-group" id="ai-account-group">
              <label class="form-label" for="cfg-ai-account-id">
                Cloudflare Account ID（仅 Workers AI 需要）
              </label>
              <input
                id="cfg-ai-account-id"
                name="ai_account_id"
                type="text"
                class="form-input"
                value={settings.ai_account_id}
                placeholder="Cloudflare 控制台右侧 Account ID"
              />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="cfg-ai-key">
              API Key{' '}
              <span
                id="ai-key-badge"
                class={`tag ${aiKeySet ? 'tag-green' : 'tag-gray'}`}
              >
                {aiKeySet ? '已加密保存' : '未配置'}
              </span>
            </label>
            <input
              id="cfg-ai-key"
              name="ai_api_key"
              type="password"
              class="form-input"
              autocomplete="new-password"
              placeholder={aiKeySet ? '已配置，留空表示保持原密钥不变' : '请输入 API Key'}
            />
            {aiKeySet && (
              <label class="check-inline font-hand mt-2">
                <input id="cfg-ai-key-clear" name="ai_api_key_clear" type="checkbox" />
                <span>清空已保存的 API Key</span>
              </label>
            )}
          </div>

          <div id="ai-test-result" class="test-result hidden" role="status" aria-live="polite" />

          <div class="form-actions">
            <button type="button" class="btn btn-outline" data-action="test-ai-conn">
              <i class="ph ph-plugs-connected" aria-hidden="true" /> 测试连接
            </button>
            <button type="submit" class="btn btn-primary">
              <i class="ph ph-floppy-disk" aria-hidden="true" /> 保存 AI 配置
            </button>
          </div>
        </form>
      </section>

      {/* 4. 安全设置 */}
      <section id="tab-security" class="tab-panel" data-tab-panel="security" role="tabpanel">
        <div class="settings-stack">
          <form
            id="form-security"
            class="admin-card settings-form"
            data-settings-section="security"
            novalidate
          >
            <h3 class="section-heading font-serif">登录会话与 Turnstile 真人验证</h3>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" for="cfg-session-days">
                  无状态登录 Cookie 有效天数（1～90 天）
                </label>
                <input
                  id="cfg-session-days"
                  name="session_days"
                  type="number"
                  min={1}
                  max={90}
                  class="form-input"
                  value={settings.session_days || '7'}
                />
              </div>

              <div class="form-group">
                <label class="form-label">待办看板访问权限</label>
                <label class="check-inline font-hand">
                  <input
                    id="cfg-todo-public"
                    name="todo_public"
                    type="checkbox"
                    checked={settings.todo_public === '1'}
                  />
                  <span>允许未登录访客只读查看「我的待办」页面</span>
                </label>
              </div>
            </div>

            <div class="settings-divider" />
            <h4 class="sub-heading font-serif">Cloudflare Turnstile 登录真人验证</h4>
            <p class="field-hint font-hand mb-3">
              仅在开启且同时填写 Site Key 与 Secret Key 后生效；未开启时前台零外部脚本加载。
            </p>

            <label class="check-inline font-hand mb-3">
              <input
                id="cfg-ts-enabled"
                name="turnstile_enabled"
                type="checkbox"
                checked={settings.turnstile_enabled === '1'}
              />
              <span>登录弹窗启用 Cloudflare Turnstile 真人验证</span>
            </label>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" for="cfg-ts-site">
                  Site Key（站点公钥）
                </label>
                <input
                  id="cfg-ts-site"
                  name="turnstile_site_key"
                  type="text"
                  class="form-input"
                  value={settings.turnstile_site_key}
                  placeholder="0x4AAAAAAA..."
                />
              </div>
              <div class="form-group">
                <label class="form-label" for="cfg-ts-secret">
                  Secret Key（服务端私钥）{' '}
                  <span
                    id="ts-secret-badge"
                    class={`tag ${tsSecretSet ? 'tag-green' : 'tag-gray'}`}
                  >
                    {tsSecretSet ? '已加密保存' : '未配置'}
                  </span>
                </label>
                <input
                  id="cfg-ts-secret"
                  name="turnstile_secret_key"
                  type="password"
                  class="form-input"
                  autocomplete="new-password"
                  placeholder={tsSecretSet ? '已加密保存，留空保持不变' : '0x4AAAAAAA...'}
                />
              </div>
            </div>

            <div class="form-actions">
              <button type="submit" class="btn btn-primary">
                <i class="ph ph-floppy-disk" aria-hidden="true" /> 保存安全配置
              </button>
            </div>
          </form>

          <form id="form-password" class="admin-card settings-form" novalidate>
            <h3 class="section-heading font-serif">修改主人名号与印泥密码</h3>
            <p class="field-hint font-hand mb-3">
              修改密码会自动递增 <code>token_version</code>，所有已登录浏览器将在下次请求时立即踢下线。
            </p>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" for="pw-username">
                  管理员名号
                </label>
                <input
                  id="pw-username"
                  name="new_username"
                  type="text"
                  class="form-input"
                  value={adminUser.username}
                  minLength={2}
                  maxLength={40}
                  required
                />
              </div>
              <div class="form-group">
                <label class="form-label" for="pw-old">
                  当前印泥密码 *
                </label>
                <input
                  id="pw-old"
                  name="old_password"
                  type="password"
                  class="form-input"
                  autocomplete="current-password"
                  required
                />
              </div>
              <div class="form-group">
                <label class="form-label" for="pw-new">
                  新印泥密码（至少 6 位）*
                </label>
                <input
                  id="pw-new"
                  name="new_password"
                  type="password"
                  class="form-input"
                  autocomplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              <div class="form-group">
                <label class="form-label" for="pw-confirm">
                  再次确认新密码 *
                </label>
                <input
                  id="pw-confirm"
                  name="confirm_password"
                  type="password"
                  class="form-input"
                  autocomplete="new-password"
                  minLength={6}
                  required
                />
              </div>
            </div>

            <div class="form-actions">
              <button type="submit" class="btn btn-danger">
                <i class="ph ph-key" aria-hidden="true" /> 更换印泥并全端下线
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* 5. 时区设置 */}
      <section id="tab-timezone" class="tab-panel" data-tab-panel="timezone" role="tabpanel">
        <form
          id="form-timezone"
          class="admin-card settings-form"
          data-settings-section="timezone"
          novalidate
        >
          <h3 class="section-heading font-serif">时区与日期呈现格式</h3>
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="cfg-timezone">
                站点时区
              </label>
              <select id="cfg-timezone" name="timezone" class="form-input">
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option value={tz.value} selected={settings.timezone === tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-week-start">
                每周起始日
              </label>
              <select id="cfg-week-start" name="week_start" class="form-input">
                <option value="1" selected={settings.week_start !== '0'}>
                  周一（国内习惯）
                </option>
                <option value="0" selected={settings.week_start === '0'}>
                  周日
                </option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-date-format">
                日期格式
              </label>
              <select id="cfg-date-format" name="date_format" class="form-input">
                <option value="Y-m-d" selected={settings.date_format === 'Y-m-d'}>
                  2026-08-18（ISO 标准）
                </option>
                <option value="Y/m/d" selected={settings.date_format === 'Y/m/d'}>
                  2026/08/18
                </option>
                <option value="Y年n月j日" selected={settings.date_format === 'Y年n月j日'}>
                  2026年8月18日（中文）
                </option>
                <option value="M j, Y" selected={settings.date_format === 'M j, Y'}>
                  Aug 18, 2026
                </option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="cfg-time-format">
                时间格式
              </label>
              <select id="cfg-time-format" name="time_format" class="form-input">
                <option value="H:i" selected={settings.time_format !== 'g:i A'}>
                  24 小时制（21:30）
                </option>
                <option value="g:i A" selected={settings.time_format === 'g:i A'}>
                  12 小时制（9:30 PM）
                </option>
              </select>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn btn-primary">
              <i class="ph ph-floppy-disk" aria-hidden="true" /> 保存时区设置
            </button>
          </div>
        </form>
      </section>

      {/* 6. 备份还原 */}
      <section id="tab-backup" class="tab-panel" data-tab-panel="backup" role="tabpanel">
        <div class="settings-stack">
          <form
            id="form-backup"
            class="admin-card settings-form"
            data-settings-section="backup"
            novalidate
          >
            <h3 class="section-heading font-serif">Cloudflare Cron 定时备份计划</h3>
            <div class="info-banner font-hand">
              <i class="ph ph-clock-clockwise" aria-hidden="true" />
              <span>
                此处先固化定时备份策略与保留份数；D1 全库 JSON 自动导出、一键下载与上传还原将于阶段 6 正式接入执行。
              </span>
            </div>

            <label class="check-inline font-hand mb-3">
              <input
                id="cfg-backup-enabled"
                name="backup_enabled"
                type="checkbox"
                checked={settings.backup_enabled !== '0'}
              />
              <span>启用每日 Cron 自动备份（默认归档至内置 R2 绑定）</span>
            </label>

            <div class="form-grid-3">
              <div class="form-group">
                <label class="form-label" for="cfg-backup-freq">
                  备份频率
                </label>
                <select id="cfg-backup-freq" name="backup_frequency" class="form-input">
                  <option value="daily" selected={settings.backup_frequency === 'daily'}>
                    每天一次
                  </option>
                  <option value="weekly" selected={settings.backup_frequency === 'weekly'}>
                    每周一次
                  </option>
                  <option value="monthly" selected={settings.backup_frequency === 'monthly'}>
                    每月一次
                  </option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="cfg-backup-time">
                  期望时间（站点时区）
                </label>
                <input
                  id="cfg-backup-time"
                  name="backup_time"
                  type="time"
                  class="form-input"
                  value={settings.backup_time || '03:00'}
                />
              </div>
              <div class="form-group">
                <label class="form-label" for="cfg-backup-keep">
                  最多保留份数（超额自动清理）
                </label>
                <input
                  id="cfg-backup-keep"
                  name="backup_keep"
                  type="number"
                  min={1}
                  max={60}
                  class="form-input"
                  value={settings.backup_keep || '7'}
                />
              </div>
            </div>

            <div class="form-actions">
              <button type="submit" class="btn btn-primary">
                <i class="ph ph-floppy-disk" aria-hidden="true" /> 保存备份计划
              </button>
            </div>
          </form>

          <div class="admin-card">
            <div class="card-head">
              <h3 class="card-title font-serif">
                <i class="ph ph-clock-counter-clockwise" aria-hidden="true" /> 备份档案记录
              </h3>
              <span class="tag tag-gray">共 {backups.length} 份</span>
            </div>

            <div class="table-wrap">
              <table id="backup-records-table" class="admin-table">
                <thead>
                  <tr>
                    <th data-sort-key="file" data-sort-type="text">
                      备份文件名
                    </th>
                    <th data-sort-key="size" data-sort-type="number">
                      体积
                    </th>
                    <th data-sort-key="type" data-sort-type="text">
                      方式
                    </th>
                    <th data-sort-key="status" data-sort-type="text">
                      状态
                    </th>
                    <th data-sort-key="created" data-sort-type="date">
                      创建时间
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {backups.length === 0 ? (
                    <tr data-empty-row="1">
                      <td colSpan={5} class="table-empty font-hand">
                        暂无备份记录。阶段 6 上线后将由 Cron 自动生成 JSON 备份并展示于此。
                      </td>
                    </tr>
                  ) : (
                    backups.map((b) => (
                      <tr>
                        <td data-sort-val={b.file} class="font-serif">
                          {b.file}
                        </td>
                        <td data-sort-val={String(b.size)} class="font-hand">
                          {humanSize(b.size)}
                        </td>
                        <td data-sort-val={b.type} class="font-hand">
                          {b.type === 'auto' ? '自动' : '手动'}
                        </td>
                        <td data-sort-val={b.status}>
                          <span class={`tag ${b.status === 'ok' ? 'tag-green' : 'tag-red'}`}>
                            {b.status === 'ok' ? '成功' : '失败'}
                          </span>
                        </td>
                        <td data-sort-val={b.created_at} class="font-hand">
                          {formatSiteDate(b.created_at, settings, true)}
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
    </div>
  );
};
