import type { FC } from 'hono/jsx';
import type { AdminMenuKey, SiteSettings } from '../../types';

interface AdminChromeProps {
  active: AdminMenuKey;
  settings: SiteSettings;
  unreadComments: number;
  adminUsername: string;
}

const ADMIN_MENUS: ReadonlyArray<{
  key: AdminMenuKey;
  href: string;
  icon: string;
  label: string;
}> = [
  { key: 'dashboard', href: '/admin', icon: 'ph-gauge', label: '管理仪表盘' },
  { key: 'posts', href: '/admin/posts', icon: 'ph-pen-nib', label: '文章管理' },
  { key: 'albums', href: '/admin/albums', icon: 'ph-image', label: '相册管理' },
  { key: 'drive', href: '/admin/drive', icon: 'ph-hard-drives', label: '网盘管理' },
  { key: 'nav', href: '/admin/nav', icon: 'ph-compass', label: '导航管理' },
  { key: 'comments', href: '/admin/comments', icon: 'ph-envelope-simple', label: '留言管理' },
  { key: 'settings', href: '/admin/settings', icon: 'ph-gear', label: '系统设置' },
];

export const AdminChrome: FC<AdminChromeProps> = ({
  active,
  settings,
  unreadComments,
  adminUsername,
}) => {
  return (
    <>
      <header class="mobile-header tex-spine">
        <button
          type="button"
          class="mobile-menu-btn"
          data-action="toggle-drawer"
          aria-label="打开后台菜单"
          aria-controls="sidebar"
          aria-expanded="false"
        >
          <i class="ph ph-list" aria-hidden="true" />
        </button>
        <a href="/admin" class="mobile-header-title font-calli">
          后台管理
        </a>
        <a
          href="/"
          class="seal-btn mobile-seal-btn seal-btn-return"
          title="返回博客前台"
          aria-label="返回博客前台"
        >
          返
        </a>
      </header>

      <div
        id="mobile-backdrop"
        class="drawer-backdrop"
        data-action="close-drawer"
        aria-hidden="true"
      />

      <aside id="sidebar" class="book-spine tex-spine" aria-label="后台导航">
        <button
          type="button"
          class="spine-close-btn"
          data-action="close-drawer"
          aria-label="关闭菜单"
        >
          <i class="ph ph-x" aria-hidden="true" />
        </button>

        <div class="spine-head">
          <div class="spine-brand-row">
            <h1 class="spine-title font-calli">
              <a href="/admin" class="spine-title-link">
                后台管理
              </a>
            </h1>
            <a
              href="/"
              class="seal-btn spine-seal-btn seal-btn-return"
              title="返回博客前台"
              aria-label="返回博客前台"
            >
              返
            </a>
          </div>
          <p class="spine-subtitle font-hand">内容管理 · 系统配置</p>
          <p class="spine-en font-serif">Admin Panel</p>
        </div>

        <nav class="spine-nav">
          <ul class="spine-nav-list">
            {ADMIN_MENUS.map((item) => (
              <li>
                <a
                  href={item.href}
                  class={active === item.key ? 'nav-link active' : 'nav-link'}
                  aria-current={active === item.key ? 'page' : undefined}
                >
                  <i class={`ph ${item.icon}`} aria-hidden="true" />
                  <span class="menu-item-text">{item.label}</span>
                  {item.key === 'comments' && unreadComments > 0 && (
                    <span class="nav-badge">{unreadComments > 99 ? '99+' : unreadComments}</span>
                  )}
                </a>
              </li>
            ))}

            <li class="nav-divider" aria-hidden="true" />
            <li>
              <button
                type="button"
                class="nav-link nav-link-btn nav-link-logout"
                data-action="admin-logout"
              >
                <i class="ph ph-sign-out" aria-hidden="true" />
                <span class="menu-item-text">收起私印</span>
              </button>
            </li>
          </ul>
        </nav>

        <div class="spine-foot">
          <p>{settings.blog_title}</p>
          <p class="spine-foot-sub font-serif">当前掌印：{adminUsername}</p>
        </div>
      </aside>
    </>
  );
};
