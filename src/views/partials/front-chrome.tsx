import type { FC } from 'hono/jsx';
import type { ModuleKey, SiteSettings } from '../../types';
import { moduleName } from '../../lib/settings';

interface FrontChromeProps {
  active: ModuleKey | 'not-found';
  settings: SiteSettings;
}

const PUBLIC_NAV: ReadonlyArray<{ key: ModuleKey; href: string; icon: string }> = [
  { key: 'home', href: '/', icon: 'ph-house' },
  { key: 'posts', href: '/posts', icon: 'ph-pen-nib' },
  { key: 'albums', href: '/albums', icon: 'ph-image' },
  { key: 'drive', href: '/drive', icon: 'ph-hard-drives' },
  { key: 'nav', href: '/nav', icon: 'ph-compass' },
  { key: 'archive', href: '/archive', icon: 'ph-archive' },
  { key: 'guestbook', href: '/guestbook', icon: 'ph-envelope-simple' },
];

export const FrontChrome: FC<FrontChromeProps> = ({ active, settings }) => {
  return (
    <>
      <header class="mobile-header tex-spine">
        <button
          type="button"
          class="mobile-menu-btn"
          data-action="toggle-drawer"
          aria-label="打开菜单"
          aria-controls="sidebar"
          aria-expanded="false"
        >
          <i class="ph ph-list" aria-hidden="true" />
        </button>
        <a href="/" class="mobile-header-title font-calli">
          {settings.blog_title}
        </a>
        <button
          type="button"
          class="seal-btn mobile-seal-btn"
          data-action="seal-trigger"
          title="主人印信"
          aria-label="主人印信"
        >
          主
        </button>
      </header>

      <div
        id="mobile-backdrop"
        class="drawer-backdrop"
        data-action="close-drawer"
        aria-hidden="true"
      />

      <aside id="sidebar" class="book-spine tex-spine" aria-label="站点导航">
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
              <a href="/" class="spine-title-link">
                {settings.blog_title}
              </a>
            </h1>
            <button
              type="button"
              class="seal-btn spine-seal-btn"
              data-action="seal-trigger"
              title="主人印信"
              aria-label="主人印信"
            >
              主
            </button>
          </div>
          <p class="spine-subtitle font-hand">{settings.subtitle}</p>
          <p class="spine-en font-serif">The Chronicle</p>
        </div>

        <nav class="spine-nav">
          <ul class="spine-nav-list">
            {PUBLIC_NAV.map((item) => (
              <li>
                <a
                  href={item.href}
                  class={active === item.key ? 'nav-link active' : 'nav-link'}
                  aria-current={active === item.key ? 'page' : undefined}
                >
                  <i class={`ph ${item.icon}`} aria-hidden="true" />
                  <span class="menu-item-text">{moduleName(settings, item.key)}</span>
                </a>
              </li>
            ))}

            <li class="admin-menu-item nav-divider" aria-hidden="true" />
            <li class="admin-menu-item">
              <a
                href="/todo"
                class={active === 'todo' ? 'nav-link admin-nav-link active' : 'nav-link admin-nav-link'}
              >
                <i class="ph ph-check-square-offset" aria-hidden="true" />
                <span class="menu-item-text">{moduleName(settings, 'todo')}</span>
              </a>
            </li>
            <li class="admin-menu-item">
              <a href="/admin" class="nav-link admin-nav-link">
                <i class="ph ph-gear" aria-hidden="true" />
                <span class="menu-item-text">后台管理</span>
              </a>
            </li>
          </ul>
        </nav>

        <div class="spine-foot">
          <p>{settings.copyright}</p>
          <p class="spine-foot-sub font-serif">{settings.footer_text}</p>
        </div>
      </aside>
    </>
  );
};
