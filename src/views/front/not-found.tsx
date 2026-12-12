import type { FC } from 'hono/jsx';
import type { SiteSettings } from '../../types';
import { pageTitle } from '../../lib/settings';
import { FrontLayout } from '../layouts/front';

export const NotFoundContent: FC = () => {
  return (
    <main class="book-main tex-paper">
      <div class="not-found-wrap">
        <div class="hero-seal not-found-seal" aria-hidden="true">佚</div>
        <h2 class="not-found-title font-serif">此页已佚</h2>
        <p class="not-found-desc font-hand">你要找的那一页，或许被风吹走了。</p>
        <a href="/" class="btn btn-hero">
          <i class="ph ph-arrow-left" aria-hidden="true" /> 回到首页
        </a>
      </div>
    </main>
  );
};

export interface NotFoundOptions {
  isAdmin?: boolean;
  adminUsername?: string;
  csrfToken?: string;
  turnstileActive?: boolean;
  turnstileSiteKey?: string;
}

export function renderNotFoundPage(
  settings: SiteSettings,
  fontBaseUrl: string,
  options: NotFoundOptions = {}
) {
  return (
    <FrontLayout
      title={pageTitle(settings, '此页已佚')}
      active="not-found"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      isAdmin={options.isAdmin}
      adminUsername={options.adminUsername}
      csrfToken={options.csrfToken}
      turnstileActive={options.turnstileActive}
      turnstileSiteKey={options.turnstileSiteKey}
      pageCss="not-found"
      noindex={true}
      showProgress={false}
    >
      <NotFoundContent />
    </FrontLayout>
  );
}
