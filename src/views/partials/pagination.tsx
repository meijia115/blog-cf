import type { FC } from 'hono/jsx';
import { cnPage } from '../../lib/lunar';

export interface PaginationProps {
  page: number;
  totalPages: number;
  buildHref: (page: number) => string;
}

export const Pagination: FC<PaginationProps> = ({ page, totalPages, buildHref }) => {
  if (totalPages <= 1) return null;

  const pages: Array<number | 'ellipsis'> = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) {
      pages.push(p);
    } else if (pages[pages.length - 1] !== 'ellipsis') {
      pages.push('ellipsis');
    }
  }

  return (
    <nav class="pagination-book" aria-label="页码导航">
      {page > 1 ? (
        <a href={buildHref(page - 1)} class="page-arrow" aria-label="上一页">
          <i class="ph ph-caret-left" aria-hidden="true" />
        </a>
      ) : (
        <span class="page-arrow disabled" aria-disabled="true">
          <i class="ph ph-caret-left" aria-hidden="true" />
        </span>
      )}

      {pages.map((item) =>
        item === 'ellipsis' ? (
          <span class="page-ellipsis" aria-hidden="true">
            ···
          </span>
        ) : item === page ? (
          <span class="page-num active" aria-current="page">
            {cnPage(item)}
          </span>
        ) : (
          <a href={buildHref(item)} class="page-num">
            {cnPage(item)}
          </a>
        )
      )}

      {page < totalPages ? (
        <a href={buildHref(page + 1)} class="page-arrow" aria-label="下一页">
          <i class="ph ph-caret-right" aria-hidden="true" />
        </a>
      ) : (
        <span class="page-arrow disabled" aria-disabled="true">
          <i class="ph ph-caret-right" aria-hidden="true" />
        </span>
      )}
    </nav>
  );
};
