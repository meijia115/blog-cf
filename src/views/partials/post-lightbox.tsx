import type { FC } from 'hono/jsx';

export const PostLightbox: FC = () => (
  <div
    id="post-lightbox"
    class="post-lightbox"
    role="dialog"
    aria-modal="true"
    aria-hidden="true"
    aria-label="图片全屏查看"
  >
    <button
      type="button"
      class="post-lightbox-close"
      data-action="plb-close"
      aria-label="关闭看图"
    >
      <i class="ph ph-x" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="post-lightbox-nav post-lightbox-prev"
      data-action="plb-prev"
      aria-label="上一张"
    >
      <i class="ph ph-caret-left" aria-hidden="true" />
    </button>
    <div class="post-lightbox-frame">
      <img id="plb-img" class="post-lightbox-img" src="" alt="" />
      <p id="plb-caption" class="post-lightbox-caption" />
      <span id="plb-counter" class="post-lightbox-counter" />
    </div>
    <button
      type="button"
      class="post-lightbox-nav post-lightbox-next"
      data-action="plb-next"
      aria-label="下一张"
    >
      <i class="ph ph-caret-right" aria-hidden="true" />
    </button>
  </div>
);
