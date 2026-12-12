import type { FC } from 'hono/jsx';

export const PostLightbox: FC = () => (
  <div id="post-lightbox" class="post-lightbox" role="dialog" aria-modal="true" aria-label="图片全屏查看">
    <button type="button" class="plb-close" data-action="plb-close" aria-label="关闭看图">
      <i class="ph ph-x" aria-hidden="true" />
    </button>
    <button type="button" class="plb-nav plb-prev" data-action="plb-prev" aria-label="上一张">
      <i class="ph ph-caret-left" aria-hidden="true" />
    </button>
    <img id="plb-img" class="plb-img" src="" alt="" />
    <button type="button" class="plb-nav plb-next" data-action="plb-next" aria-label="下一张">
      <i class="ph ph-caret-right" aria-hidden="true" />
    </button>
    <div id="plb-caption" class="plb-caption" />
    <div id="plb-counter" class="plb-counter" />
  </div>
);
