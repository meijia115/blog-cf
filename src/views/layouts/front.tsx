import type { FC, PropsWithChildren } from 'hono/jsx';
import { raw } from 'hono/html';
import { APP_VERSION, type ModuleKey, type SiteSettings } from '../../types';
import { getSealChar } from '../../lib/seal';
import { FrontChrome } from '../partials/front-chrome';
import { LoginModal } from '../partials/login-modal';

export interface FrontLayoutProps {
  title: string;
  active: ModuleKey | 'not-found';
  settings: SiteSettings;
  fontBaseUrl: string;
  isAdmin?: boolean;
  adminUsername?: string;
  csrfToken?: string;
  turnstileActive?: boolean;
  turnstileSiteKey?: string;
  pageCss?: string;
  pageJs?: string;
  description?: string;
  keywords?: string;
  noindex?: boolean;
  showProgress?: boolean;
}

export const FrontLayout: FC<PropsWithChildren<FrontLayoutProps>> = ({
  title,
  active,
  settings,
  fontBaseUrl,
  isAdmin = false,
  adminUsername,
  csrfToken = '',
  turnstileActive = false,
  turnstileSiteKey = '',
  pageCss,
  pageJs,
  description,
  keywords,
  noindex = false,
  showProgress = true,
  children,
}) => {
  const sealParam = encodeURIComponent(getSealChar(settings.site_seal_text));
  const desc = description ?? settings.seo_description;
  const kw = keywords ?? settings.seo_keywords;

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
          {csrfToken && <meta name="csrf-token" content={csrfToken} />}
          <title>{title}</title>
          <link
            rel="icon"
            type="image/svg+xml"
            href={`/favicon.svg?v=${APP_VERSION}&c=${sealParam}`}
          />
          {noindex && <meta name="robots" content="noindex, nofollow" />}
          {desc && <meta name="description" content={desc} />}
          {kw && <meta name="keywords" content={kw} />}
          <link rel="stylesheet" href={`/icons/phosphor.css?v=${APP_VERSION}`} />
          <link rel="stylesheet" href={`/css/01-tokens.css?v=${APP_VERSION}`} />
          <link rel="stylesheet" href={`/css/02-layout.css?v=${APP_VERSION}`} />
          <link rel="stylesheet" href={`/css/03-components.css?v=${APP_VERSION}`} />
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
        <body
          class={isAdmin ? 'is-admin' : undefined}
          data-admin={isAdmin ? '1' : '0'}
        >
          {showProgress && (
            <div class="reading-progress" id="reading-progress" aria-hidden="true" />
          )}
          <button
            type="button"
            id="back-to-top"
            class="back-to-top"
            data-action="back-to-top"
            aria-label="回到顶部"
          >
            <i class="ph ph-arrow-up" aria-hidden="true" />
          </button>

          <div class="book-shell">
            <FrontChrome active={active} settings={settings} />
            {children}
          </div>

          <LoginModal
            isAdmin={isAdmin}
            adminUsername={adminUsername}
            turnstileActive={turnstileActive}
            turnstileSiteKey={turnstileSiteKey}
          />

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
