import type { FC } from 'hono/jsx';

export interface AdminPlaceholderProps {
  title: string;
  subtitle: string;
  sealChar: string;
  phaseLabel: string;
  summary: string;
}

export const AdminPlaceholderPage: FC<AdminPlaceholderProps> = ({
  title,
  subtitle,
  sealChar,
  phaseLabel,
  summary,
}) => {
  return (
    <div class="admin-page-inner">
      <div class="page-header">
        <div class="page-header-title">
          <h2 class="font-serif">{title}</h2>
          <p class="font-hand">{subtitle}</p>
        </div>
        <div class="page-header-seal" aria-hidden="true">
          <span class="seal-bg-text font-calli">{title.slice(0, 2)}</span>
          <div class="seal-icon">{sealChar}</div>
        </div>
      </div>

      <section class="admin-card placeholder-card">
        <div class="placeholder-seal" aria-hidden="true">
          {sealChar}
        </div>
        <h3 class="font-serif placeholder-title">{title}将于 {phaseLabel} 开放</h3>
        <p class="font-hand placeholder-desc">{summary}</p>
        <div class="placeholder-actions">
          <a href="/admin" class="btn btn-primary">
            <i class="ph ph-gauge" aria-hidden="true" />
            <span>返回管理仪表盘</span>
          </a>
          <a href="/admin/settings#storage" class="btn btn-outline">
            <i class="ph ph-hard-drives" aria-hidden="true" />
            <span>先配置存储空间</span>
          </a>
        </div>
      </section>
    </div>
  );
};
