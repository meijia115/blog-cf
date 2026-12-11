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

export function renderNotFoundPage(
  settings: SiteSettings,
  fontBaseUrl: string,
  isAdmin = false
) {
  return (
    <FrontLayout
      title={pageTitle(settings, '此页已佚')}
      active="not-found"
      settings={settings}
      fontBaseUrl={fontBaseUrl}
      isAdmin={isAdmin}
      pageCss="not-found"
      noindex={true}
      showProgress={false}
    >
      <NotFoundContent />
    </FrontLayout>
  );
}
