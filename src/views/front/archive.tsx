import type { FC } from 'hono/jsx';
import type { SiteSettings } from '../../types';
import {
  cnGanzhi,
  cnMonth,
  cnMonthSeason,
  cnShichen,
  cnShichenTitle,
  cnYear,
} from '../../lib/lunar';
import { moduleName, moduleSubtitle } from '../../lib/settings';

export interface ArchiveEntry {
  kind: 'post' | 'album';
  id: number;
  title: string;
  href: string;
  category: string;
  visibility: string;
  isPinned?: boolean;
  photoCount?: number;
  year: number;
  month: number;
  day: number;
  hour: number;
  dateStr: string;
  sortKey: string;
}

export interface ArchivePageProps {
  settings: SiteSettings;
  entries: ArchiveEntry[];
  years: number[];
  postCount: number;
  albumCount: number;
  volumeMap: Record<number, string>;
}

const INITIAL_BATCH = 30;
const CHUNK_SIZE = 25;

export const ArchivePage: FC<ArchivePageProps> = ({
  settings,
  entries,
  years,
  postCount,
  albumCount,
  volumeMap,
}) => {
  const pageHeading = moduleName(settings, 'archive');
  const pageSub = moduleSubtitle(settings, 'archive');

  const firstBatch = entries.slice(0, INITIAL_BATCH);
  const restBatches: ArchiveEntry[][] = [];
  for (let i = INITIAL_BATCH; i < entries.length; i += CHUNK_SIZE) {
    restBatches.push(entries.slice(i, i + CHUNK_SIZE));
  }

  // 跟踪已输出的年份/月份节点，避免跨批次重复生成年头或月头
  let lastYear = 0;
  let lastMonthKey = '';

  const renderEntryNodes = (batch: ArchiveEntry[]) =>
    batch.map((item) => {
      const showYear = item.year !== lastYear;
      const monthKey = `${item.year}-${item.month}`;
      const showMonth = showYear || monthKey !== lastMonthKey;
      lastYear = item.year;
      lastMonthKey = monthKey;

      const shichen = cnShichen(item.hour);
      const shichenTitle = cnShichenTitle(item.hour);
      const dayText = `${String(item.month).padStart(2, '0')}.${String(item.day).padStart(2, '0')}`;

      return (
        <>
          {showYear && (
            <div
              class="timeline-year-head"
              id={`archive-year-${item.year}`}
              data-archive-year={String(item.year)}
            >
              <span class="timeline-year-vol font-serif">{volumeMap[item.year] || '卷一'}</span>
              <h3 class="timeline-year-num font-serif">
                {cnYear(item.year)}年
                <span class="timeline-year-gz font-hand">{cnGanzhi(item.year)}年</span>
              </h3>
            </div>
          )}
          {showMonth && (
            <div class="timeline-month-head font-serif">
              <span>{cnMonth(item.month)}</span>
              <span class="timeline-month-season font-hand">{cnMonthSeason(item.month)}</span>
            </div>
          )}
          <div class="timeline-entry">
            <span class="timeline-dot" aria-hidden="true" />
            <div class="timeline-entry-main">
              <span class="timeline-date font-serif">{dayText}</span>
              <span
                class="timeline-shichen font-serif"
                title={shichenTitle}
                aria-label={shichenTitle}
              >
                {shichen}
              </span>
              <span class={`timeline-kind ${item.kind === 'album' ? 'is-album' : 'is-post'}`}>
                {item.kind === 'album' ? '【影】' : '【志】'}
              </span>
              <a href={item.href} class="timeline-link font-serif">
                {item.visibility === 'password' && (
                  <i class="ph ph-lock-key timeline-lock" aria-hidden="true" />
                )}
                {item.visibility === 'private' && (
                  <i class="ph ph-eye-slash timeline-lock" aria-hidden="true" />
                )}
                <span>{item.title}</span>
              </a>
              <span class="timeline-meta font-hand">
                {item.category}
                {item.kind === 'album' && item.photoCount ? ` · ${item.photoCount} 图` : ''}
              </span>
            </div>
          </div>
        </>
      );
    });

  return (
    <main class="book-main tex-paper">
      <span class="watermark watermark-tl" aria-hidden="true">年</span>
      <span class="watermark watermark-br" aria-hidden="true">谱</span>

      <header class="page-header page-layer">
        <div class="page-header-title">
          <h2>{pageHeading}</h2>
          <p>{pageSub}</p>
        </div>
        <div class="page-header-seal">
          <span class="seal-bg-text" aria-hidden="true">Archive</span>
          <div class="seal-icon hero-seal-lg seal-tilt-archive" aria-hidden="true">
            录
          </div>
        </div>
      </header>

      <section class="archive-summary-bar page-layer">
        <div class="archive-stats font-hand">
          <span>
            共收录 <strong class="font-serif">{entries.length}</strong> 条岁月足迹
          </span>
          <span class="archive-stat-sep" aria-hidden="true">·</span>
          <span>【志】{postCount} 篇</span>
          {albumCount > 0 && (
            <>
              <span class="archive-stat-sep" aria-hidden="true">·</span>
              <span>【影】{albumCount} 册</span>
            </>
          )}
          {years.length > 0 && (
            <>
              <span class="archive-stat-sep" aria-hidden="true">·</span>
              <span>跨越 {years.length} 个春秋</span>
            </>
          )}
        </div>

        {years.length > 1 && (
          <div class="archive-year-picker" id="archive-year-picker">
            <button
              type="button"
              class="archive-year-trigger font-serif"
              id="archive-year-trigger"
              aria-haspopup="listbox"
              aria-expanded="false"
            >
              <i class="ph ph-calendar-blank" aria-hidden="true" />
              <span id="archive-year-label">跳转年份</span>
              <i class="ph ph-caret-down" aria-hidden="true" />
            </button>
            <div class="archive-year-menu hidden" id="archive-year-menu" role="listbox">
              {years.map((y) => (
                <button
                  type="button"
                  class="archive-year-option font-serif"
                  role="option"
                  data-jump-year={String(y)}
                >
                  <span>
                    {volumeMap[y]} · {y} 年
                  </span>
                  <span class="font-hand">{cnGanzhi(y)}年</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section class="archive-timeline-wrap page-layer">
        {entries.length === 0 ? (
          <div class="empty-state font-hand">
            <i class="ph ph-hourglass-low" aria-hidden="true" />
            <p>岁月长卷尚待展开，写下第一篇日志后便会在此刻下时辰印记。</p>
          </div>
        ) : (
          <>
            <div class="archive-timeline" id="archive-timeline">
              {renderEntryNodes(firstBatch)}
            </div>

            {restBatches.map((batch, idx) => (
              <template
                class="archive-batch"
                data-batch-index={String(idx + 1)}
                data-batch-years={Array.from(new Set(batch.map((b) => b.year))).join(',')}
              >
                {renderEntryNodes(batch)}
              </template>
            ))}

            <div
              id="archive-sentinel"
              class={`archive-sentinel font-hand${restBatches.length === 0 ? ' is-done' : ''}`}
            >
              {restBatches.length > 0 ? '向下翻阅，继续展卷...' : '—— 卷尾已至，岁月可期 ——'}
            </div>
          </>
        )}
      </section>
    </main>
  );
};
