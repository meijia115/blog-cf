import type { FC, PropsWithChildren } from 'hono/jsx';
import { raw } from 'hono/html';
import { APP_VERSION, type AdminMenuKey, type SiteSettings } from '../../types';
import { getSealChar } from '../../lib/seal';
import { AdminChrome } from '../partials/admin-chrome';

export interface AdminLayoutProps {
  title: string;
  active: AdminMenuKey;
  settings: SiteSettings;
  fontBaseUrl: string;
  csrfToken: string;
  adminUsername: string;
  unreadComments?: number;
  pageCss?: string;
  pageJs?: string;
}

export const AdminLayout: FC<PropsWithChildren<AdminLayoutProps>> = ({
  title,
  active,
  settings,
  fontBaseUrl,
  csrfToken,
  adminUsername,
  unreadComments = 0,
  pageCss,
  pageJs,
  children,
}) => {
  const sealParam = encodeURIComponent(getSealChar(settings.site_seal_text));

  let fontOrigin = '';
  if (fontBaseUrl) {
    try {
      fontOrigin = new URL(fontBaseUrl).origin;
    } catch {
      fontOrigin = '';
    }
  }

  return (
    <>
      {raw('<!DOCTYPE html>')}
      <html lang="zh-CN">
        <head>
          <meta charset="UTF-8" />
          <meta
            name="viewport"
            content="width=device-width, initial-scale=1.0, viewport-fit=cover"
          />
          <meta name="robots" content="noindex, nofollow" />
          <meta name="csrf-token" content={csrfToken} />
          <title>{`${title} - ${settings.blog_title}后台`}</title>
          <link
            rel="icon"
            type="image/svg+xml"
            href={`/favicon.svg?v=${APP_VERSION}&c=${sealParam}`}
          />
          <link rel="stylesheet" href={`/icons/phosphor.css?v=${APP_VERSION}`} />
          <link rel="stylesheet" href={`/css/01-tokens.css?v=${APP_VERSION}`} />
          <link rel="stylesheet" href={`/css/02-layout.css?v=${APP_VERSION}`} />
          <link rel="stylesheet" href={`/css/03-components.css?v=${APP_VERSION}`} />
          <link rel="stylesheet" href={`/css/pages/admin.css?v=${APP_VERSION}`} />
          {pageCss && (
            <link rel="stylesheet" href={`/css/pages/${pageCss}.css?v=${APP_VERSION}`} />
          )}
          {fontBaseUrl && fontOrigin && (
            <link rel="preconnect" href={fontOrigin} crossorigin="anonymous" />
          )}
          {fontBaseUrl && (
            <link rel="stylesheet" href={`${fontBaseUrl}/fonts.css?v=${APP_VERSION}`} />
          )}
        </head>
        <body class="is-admin is-admin-panel" data-admin="1">
          <div class="book-shell">
            <AdminChrome
              active={active}
              settings={settings}
              unreadComments={unreadComments}
              adminUsername={adminUsername}
            />
            <main class="book-main tex-paper admin-main">{children}</main>
          </div>

          <div id="sy-toast" class="toast" role="status" aria-live="polite" />
          <script type="module" src={`/js/core.js?v=${APP_VERSION}`} />
          {pageJs && (
            <script type="module" src={`/js/pages/${pageJs}.js?v=${APP_VERSION}`} />
          )}
        </body>
      </html>
    </>
  );
};
