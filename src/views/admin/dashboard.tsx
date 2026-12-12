import type { FC } from 'hono/jsx';
import {
  APP_VERSION,
  type AdminUser,
  type SiteSettings,
  type StoragePublicView,
} from '../../types';
import { formatSiteDate } from '../../lib/settings';
import { lunarHeading, runningDays as calcRunningDays } from '../../lib/lunar';
import { humanSize } from '../../lib/storage/path';
import { STORAGE_TYPE_LABELS } from '../../lib/storage/manager';

export interface DashboardMetrics {
  postTotal: number;
  postPublished: number;
  postDraft: number;
  albumCount: number;
  photoCount: number;
  driveCount: number;
  driveSize: number;
  unreadComments: number;
  totalComments: number;
  todoPending: number;
  todoTotal: number;
  recentPosts: Array<{
    id: number;
    title: string;
    status: string;
    visibility: string;
    published_at: string;
  }>;
  recentComments: Array<{
    id: number;
    author: string;
    content: string;
    target_type: string;
    is_read: number;
    is_private: number;
    created_at: string;
  }>;
  storages: StoragePublicView[];
  r2Bound: boolean;
  fontConfigured: boolean;
}

export interface DashboardPageProps {
  settings: SiteSettings;
  adminUser: AdminUser;
  metrics: DashboardMetrics;
}

export const DashboardPage: FC<DashboardPageProps> = ({ settings, adminUser, metrics }) => {
  const daysRunning = calcRunningDays(settings.installed_at, settings.timezone);
  const [yearTitle, lunarSub] = lunarHeading(settings.timezone);
  const lunarToday = lunarSub ? `${yearTitle} · ${lunarSub}` : yearTitle;

  return (
    <div class="admin-page-inner">
      <div class="page-header">
        <div class="page-header-title">
          <h2 class="font-serif">管理仪表盘</h2>
          <p class="font-hand">
            今日 {lunarToday} · 站点已稳定运行 {daysRunning} 天
          </p>
        </div>
        <div class="page-header-seal" aria-hidden="true">
          <span class="seal-bg-text font-calli">总览</span>
          <div class="seal-icon">览</div>
        </div>
      </div>

      {/* 6 张核心数据卡 */}
      <section class="dash-stats-grid" aria-label="站点核心指标">
        <a href="/admin/posts" class="admin-card stat-card">
          <div class="stat-icon stat-icon-red">
            <i class="ph ph-pen-nib" aria-hidden="true" />
          </div>
          <div class="stat-body">
            <div class="stat-label font-hand">岁月日志</div>
            <div class="stat-value font-serif">{metrics.postTotal}</div>
            <div class="stat-sub font-hand">
              已发 {metrics.postPublished} · 草稿 {metrics.postDraft}
            </div>
          </div>
        </a>

        <a href="/admin/albums" class="admin-card stat-card">
          <div class="stat-icon stat-icon-gold">
            <i class="ph ph-image" aria-hidden="true" />
          </div>
          <div class="stat-body">
            <div class="stat-label font-hand">生活相册</div>
            <div class="stat-value font-serif">{metrics.albumCount}</div>
            <div class="stat-sub font-hand">共收录 {metrics.photoCount} 张影像</div>
          </div>
        </a>

        <a href="/admin/drive" class="admin-card stat-card">
          <div class="stat-icon stat-icon-ok">
            <i class="ph ph-hard-drives" aria-hidden="true" />
          </div>
          <div class="stat-body">
            <div class="stat-label font-hand">个人网盘</div>
            <div class="stat-value font-serif">{metrics.driveCount}</div>
            <div class="stat-sub font-hand">合计 {humanSize(metrics.driveSize)}</div>
          </div>
        </a>

        <a href="/admin/comments" class="admin-card stat-card">
          <div class="stat-icon stat-icon-red">
            <i class="ph ph-envelope-simple" aria-hidden="true" />
          </div>
          <div class="stat-body">
            <div class="stat-label font-hand">访客留言</div>
            <div class="stat-value font-serif">{metrics.totalComments}</div>
            <div class="stat-sub font-hand">
              {metrics.unreadComments > 0 ? `${metrics.unreadComments} 条未读待阅` : '全部已阅'}
            </div>
          </div>
        </a>

        <a href="/todo" class="admin-card stat-card">
          <div class="stat-icon stat-icon-gold">
            <i class="ph ph-check-square-offset" aria-hidden="true" />
          </div>
          <div class="stat-body">
            <div class="stat-label font-hand">待办事项</div>
            <div class="stat-value font-serif">{metrics.todoPending}</div>
            <div class="stat-sub font-hand">未完成 / 共 {metrics.todoTotal} 项</div>
          </div>
        </a>

        <a href="/admin/settings#storage" class="admin-card stat-card">
          <div class="stat-icon stat-icon-ok">
            <i class="ph ph-cloud-check" aria-hidden="true" />
          </div>
          <div class="stat-body">
            <div class="stat-label font-hand">存储空间</div>
            <div class="stat-value font-serif">{metrics.storages.length}</div>
            <div class="stat-sub font-hand">
              在线 {metrics.storages.filter((s) => s.status === 1).length} 处
            </div>
          </div>
        </a>
      </section>

      {/* 4 枚快捷入口 */}
      <section class="dash-quick-grid" aria-label="常用快捷操作">
        <a href="/admin/post-edit" class="quick-action-card">
          <i class="ph ph-feather" aria-hidden="true" />
          <div>
            <div class="quick-title font-serif">提笔写新文</div>
            <div class="quick-sub font-hand">撰写新篇、分栏预览与 AI 助手</div>
          </div>
        </a>
        <a href="/admin/settings#storage" class="quick-action-card">
          <i class="ph ph-hard-drives" aria-hidden="true" />
          <div>
            <div class="quick-title font-serif">管理存储空间</div>
            <div class="quick-sub font-hand">配置 S3/R2 直传与 OpenList</div>
          </div>
        </a>
        <a href="/admin/settings#security" class="quick-action-card">
          <i class="ph ph-shield-check" aria-hidden="true" />
          <div>
            <div class="quick-title font-serif">安全与人机验证</div>
            <div class="quick-sub font-hand">Turnstile 开关与印泥改密</div>
          </div>
        </a>
        <a href="/admin/settings#basic" class="quick-action-card">
          <i class="ph ph-sliders-horizontal" aria-hidden="true" />
          <div>
            <div class="quick-title font-serif">站点与印章设置</div>
            <div class="quick-sub font-hand">调整抬头、题记与菜单称谓</div>
          </div>
        </a>
      </section>

      {/* 中段对称两列：最近文章 + 最近留言 */}
      <section class="dash-two-col">
        <div class="admin-card">
          <div class="card-head">
            <h3 class="card-title font-serif">
              <i class="ph ph-article" aria-hidden="true" /> 最近文章
            </h3>
            <a href="/admin/posts" class="card-more font-hand">
              全部文章 <i class="ph ph-arrow-right" aria-hidden="true" />
            </a>
          </div>
          {metrics.recentPosts.length === 0 ? (
            <div class="dash-empty font-hand">尚无文章记录，点击上方「提笔写新文」开始创作。</div>
          ) : (
            <ul class="dash-list">
              {metrics.recentPosts.map((p) => (
                <li class="dash-list-item">
                  <div class="dash-item-main">
                    <a href={`/admin/post-edit?id=${p.id}`} class="dash-item-title font-serif">
                      {p.title}
                    </a>
                    <span class="dash-item-meta font-hand">
                      {formatSiteDate(p.published_at, settings, false)}
                    </span>
                  </div>
                  <span class={`tag ${p.status === 'published' ? 'tag-green' : 'tag-gray'}`}>
                    {p.status === 'published' ? '已发布' : '草稿'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div class="admin-card">
          <div class="card-head">
            <h3 class="card-title font-serif">
              <i class="ph ph-chat-teardrop-text" aria-hidden="true" /> 最近留言与评论
            </h3>
            <a href="/admin/comments" class="card-more font-hand">
              前往审阅 <i class="ph ph-arrow-right" aria-hidden="true" />
            </a>
          </div>
          {metrics.recentComments.length === 0 ? (
            <div class="dash-empty font-hand">庭院清幽，尚无访客留言。</div>
          ) : (
            <ul class="dash-list">
              {metrics.recentComments.map((cmt) => (
                <li class="dash-list-item">
                  <div class="dash-item-main">
                    <span class="dash-item-title font-serif">
                      {cmt.author}
                      {cmt.is_private === 1 && <span class="tag tag-yellow ml-1">悄悄话</span>}
                    </span>
                    <span class="dash-item-excerpt font-hand">{cmt.content.slice(0, 60)}</span>
                  </div>
                  <span class={`tag ${cmt.is_read ? 'tag-gray' : 'tag-red'}`}>
                    {cmt.is_read ? '已读' : '未读'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 底部对称两列：存储状态 + 系统运行信息 */}
      <section class="dash-two-col">
        <div class="admin-card">
          <div class="card-head">
            <h3 class="card-title font-serif">
              <i class="ph ph-database" aria-hidden="true" /> 存储空间状态
            </h3>
            <a href="/admin/settings#storage" class="card-more font-hand">
              配置管理 <i class="ph ph-arrow-right" aria-hidden="true" />
            </a>
          </div>
          {metrics.storages.length === 0 ? (
            <div class="dash-empty font-hand">暂无存储空间，请前往「系统设置 → 存储设置」添加。</div>
          ) : (
            <ul class="dash-list">
              {metrics.storages.map((st) => {
                const statusTag =
                  st.status === 1
                    ? { cls: 'tag-green', text: '在线' }
                    : st.status === 0
                      ? { cls: 'tag-gray', text: '已停用' }
                      : { cls: 'tag-red', text: '离线' };
                return (
                  <li class="dash-list-item">
                    <div class="dash-item-main">
                      <span class="dash-item-title font-serif">{st.name}</span>
                      <span class="dash-item-meta font-hand">
                        {STORAGE_TYPE_LABELS[st.type]}
                        {st.bindings.length > 0 ? ` · 已绑定：${st.bindings.join(' / ')}` : ' · 未绑定业务'}
                      </span>
                    </div>
                    <span class={`tag ${statusTag.cls}`}>{statusTag.text}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div class="admin-card">
          <div class="card-head">
            <h3 class="card-title font-serif">
              <i class="ph ph-cpu" aria-hidden="true" /> 系统运行概览
            </h3>
            <span class="tag tag-green">v{APP_VERSION}</span>
          </div>
          <dl class="sys-info-list font-hand">
            <div class="sys-info-row">
              <dt>运行架构</dt>
              <dd>Cloudflare Workers + D1 + R2</dd>
            </div>
            <div class="sys-info-row">
              <dt>原生 R2 绑定</dt>
              <dd>{metrics.r2Bound ? '已就绪（备份与导航图标）' : '未绑定'}</dd>
            </div>
            <div class="sys-info-row">
              <dt>外置字体 R2</dt>
              <dd>{metrics.fontConfigured ? '已接入自定义域名' : '系统宋体优雅降级'}</dd>
            </div>
            <div class="sys-info-row">
              <dt>当前掌印</dt>
              <dd>
                {adminUser.username}
                {adminUser.last_login_at
                  ? `（最近登录 ${formatSiteDate(adminUser.last_login_at, settings, true)}）`
                  : ''}
              </dd>
            </div>
            <div class="sys-info-row">
              <dt>最近定时备份</dt>
              <dd>
                {settings.backup_last_at
                  ? `${formatSiteDate(settings.backup_last_at, settings, true)} · ${settings.backup_last_msg || '正常'}`
                  : '尚未执行（阶段 6 接入 Cron 自动导出）'}
              </dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
};
