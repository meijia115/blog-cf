import type { FC } from 'hono/jsx';
import type { SiteSettings } from '../../types';
import {
  cnDay,
  cnGanzhi,
  cnMonth,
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
  visibility: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  exactTime: string;
  hasTime: boolean;
  monthOnly: boolean;
  sortKey: string;
}

export interface YearStat {
  posts: number;
  albums: number;
}

export interface ArchivePageProps {
  settings: SiteSettings;
  entries: ArchiveEntry[];
  years: number[];
  yearStats: Record<number, YearStat>;
  postCount: number;
  albumCount: number;
  today: string;
}

interface DayGroup {
  type: 'dated' | 'month_only';
  year: number;
  month: number;
  day: number;
  items: ArchiveEntry[];
}

interface BatchSegment {
  year: number;
  openYear: boolean;
  groups: DayGroup[];
}

interface BatchChunk {
  itemCount: number;
  segments: BatchSegment[];
  years: number[];
}

const BATCH_SIZE = 8;

function formatYearStat(st?: YearStat): string {
  const parts: string[] = [];
  if ((st?.posts || 0) > 0) parts.push(`${st!.posts} 篇`);
  if ((st?.albums || 0) > 0) parts.push(`${st!.albums} 册`);
  return parts.length > 0 ? parts.join(' · ') : '0 篇';
}

function buildArchiveBatches(entries: ArchiveEntry[], years: number[]): BatchChunk[] {
  // 1. 按年 → 按日（或仅月）聚合
  const yearGroups = new Map<number, DayGroup[]>();
  for (const y of years) yearGroups.set(y, []);

  for (const item of entries) {
    const list = yearGroups.get(item.year);
    if (!list) continue;
    const type: 'dated' | 'month_only' = item.monthOnly ? 'month_only' : 'dated';
    const last = list[list.length - 1];
    if (
      last &&
      last.type === type &&
      last.month === item.month &&
      (type === 'month_only' || last.day === item.day)
    ) {
      last.items.push(item);
    } else {
      list.push({
        type,
        year: item.year,
        month: item.month,
        day: item.day,
        items: [item],
      });
    }
  }

  // 2. 切成首屏直出 + 若干惰性批次（每批约 8 条，同一天分组不拆散）
  const rawChunks: Array<{
    itemCount: number;
    parts: Array<{ year: number; openYear: boolean; group: DayGroup }>;
  }> = [];
  let cur = {
    itemCount: 0,
    parts: [] as Array<{ year: number; openYear: boolean; group: DayGroup }>,
  };

  for (const y of years) {
    const groups = yearGroups.get(y) || [];
    let isNewYear = true;
    for (const group of groups) {
      cur.parts.push({ year: y, openYear: isNewYear, group });
      cur.itemCount += group.items.length;
      isNewYear = false;
      if (cur.itemCount >= BATCH_SIZE) {
        rawChunks.push(cur);
        cur = { itemCount: 0, parts: [] };
      }
    }
  }
  if (cur.parts.length > 0) {
    rawChunks.push(cur);
  }

  // 3. 合并同批内连续同年的分组
  return rawChunks.map((chunk) => {
    const segments: BatchSegment[] = [];
    for (const part of chunk.parts) {
      const last = segments[segments.length - 1];
      if (last && last.year === part.year) {
        last.groups.push(part.group);
      } else {
        segments.push({
          year: part.year,
          openYear: part.openYear,
          groups: [part.group],
        });
      }
    }
    const chunkYears = Array.from(new Set(segments.map((s) => s.year)));
    return {
      itemCount: chunk.itemCount,
      segments,
      years: chunkYears,
    };
  });
}

export const ArchivePage: FC<ArchivePageProps> = ({
  settings,
  entries,
  years,
  yearStats,
  postCount,
  albumCount,
  today,
}) => {
  const pageHeading = moduleName(settings, 'archive');
  const pageSub = moduleSubtitle(settings, 'archive');
  const totalAll = postCount + albumCount;
  const spanYears = years.length;
  const batches = buildArchiveBatches(entries, years);
  const firstBatch = batches[0] || null;
  const restBatches = batches.slice(1);
  const firstLoaded = firstBatch ? firstBatch.itemCount : 0;

  const pad = (n: number) => String(n).padStart(2, '0');

  const renderYearMarker = (year: number) => (
    <div class="year-marker">
      <div class="year-marker-inner">
        <span class="year-cn">{cnYear(year)}年</span>
        <span class="year-ganzhi">· {cnGanzhi(year)}</span>
        <span class="year-count">（{formatYearStat(yearStats[year])}）</span>
      </div>
    </div>
  );

  const renderDayGroup = (g: DayGroup) => {
    const isMonthOnly = g.type === 'month_only';
    const isToday =
      !isMonthOnly && `${g.year}-${pad(g.month)}-${pad(g.day)}` === today;
    const cls = [
      'day-group',
      isMonthOnly ? 'day-group-month-only' : '',
      isToday ? 'today' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div class={cls}>
        <div class="date-col">
          {isMonthOnly ? (
            <span class="month-label month-only">{cnMonth(g.month)}</span>
          ) : (
            <>
              <span class="day-num">{cnDay(g.day)}</span>
              <span class="month-label">{cnMonth(g.month)}</span>
            </>
          )}
        </div>
        <div class="day-entries">
          {g.items.map((it) => {
            const isAlbum = it.kind === 'album';
            const isPrivate = it.visibility === 'private';
            const isEnc = it.visibility === 'password';
            const itemCls = [
              'archive-item',
              isAlbum ? 'archive-item-album' : 'archive-item-post',
              isPrivate ? 'entry-private' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const shichen = cnShichen(it.hour);
            const shichenTitle = cnShichenTitle(it.hour, it.exactTime);

            return (
              <div class={itemCls}>
                <span class={`kind-tag ${isAlbum ? 'kind-album' : 'kind-post'}`}>
                  {isAlbum ? '【影】' : '【志】'}
                </span>
                <a href={it.href} class="entry-title">
                  {it.title}
                </a>
                <span class="entry-meta">
                  {isPrivate && (
                    <span class="private-tag">
                      <i class="ph ph-eye-slash" aria-hidden="true" /> 私密
                    </span>
                  )}
                  {isEnc && (
                    <span class="private-tag">
                      <i class="ph ph-lock-key" aria-hidden="true" /> 加密
                    </span>
                  )}
                  {it.hasTime && (
                    <span class="time-tag" title={shichenTitle} aria-label={shichenTitle}>
                      {shichen}
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <main class="book-main tex-paper archive-main">
      <div class="archive-inner page-layer">
        <header class="page-header">
          <div class="page-header-title">
            <h2>{pageHeading}</h2>
            <p>{pageSub}</p>
          </div>
          <div class="page-header-seal">
            <span class="seal-bg-text" aria-hidden="true">Archive</span>
            <div class="seal-icon seal-tilt-archive" aria-hidden="true">
              年
            </div>
          </div>
        </header>

        {/* 透明底虚线统计与岁次直达栏（与旧版 PHP archive.php 一致，无额外白框） */}
        <div class="filter-bar archive-bar">
          <div class="archive-summary">
            {totalAll > 0 ? (
              <>
                <span class="archive-stat-item">
                  共 <strong>{postCount}</strong> 篇日志
                </span>
                <span class="filter-separator" aria-hidden="true">·</span>
                <span class="archive-stat-item">
                  <strong>{albumCount}</strong> 册相册
                </span>
                <span class="filter-separator" aria-hidden="true">·</span>
                <span class="archive-stat-item">
                  历经 <strong>{spanYears}</strong> 载
                </span>
              </>
            ) : (
              <span class="archive-stat-item">{pageHeading}尚空</span>
            )}
          </div>

          {spanYears > 1 && (
            <div class="archive-year-jump">
              <span class="filter-label">岁次：</span>
              <div class="archive-dropdown" id="archive-dropdown">
                <button
                  type="button"
                  class="archive-dropdown-btn"
                  id="archive-dropdown-btn"
                  aria-haspopup="listbox"
                  aria-expanded="false"
                  aria-controls="archive-year-menu"
                >
                  <span id="archive-dropdown-label">直达年份…</span>
                  <i class="ph ph-caret-down archive-dd-arrow" aria-hidden="true" />
                </button>
                <div
                  class="archive-dropdown-menu"
                  id="archive-year-menu"
                  role="listbox"
                  tabindex={-1}
                >
                  {years.map((yk) => (
                    <button
                      type="button"
                      class="archive-dropdown-opt"
                      role="option"
                      aria-selected="false"
                      data-year={String(yk)}
                      data-target={`year-${yk}`}
                      data-label={`${yk}年 · ${cnGanzhi(yk)}`}
                    >
                      <span class="dd-opt-year">
                        <strong>{yk}</strong>
                        <span class="dd-opt-gz">· {cnGanzhi(yk)}</span>
                      </span>
                      <span class="dd-opt-stat">{formatYearStat(yearStats[yk])}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div class="timeline" id="archive-timeline">
          {!firstBatch ? (
            <div class="empty-state font-hand">
              <p class="empty-text">长卷尚空。</p>
            </div>
          ) : (
            firstBatch.segments.map((seg) => (
              <section class="year-block" id={`year-${seg.year}`}>
                {renderYearMarker(seg.year)}
                <div class="year-entries">{seg.groups.map(renderDayGroup)}</div>
              </section>
            ))
          )}
        </div>

        {restBatches.map((batch) => (
          <template
            class="archive-batch"
            data-years={batch.years.join(',')}
            data-items={String(batch.itemCount)}
          >
            {batch.segments.map((seg) =>
              seg.openYear ? (
                <section class="year-block" id={`year-${seg.year}`}>
                  {renderYearMarker(seg.year)}
                  <div class="year-entries">{seg.groups.map(renderDayGroup)}</div>
                </section>
              ) : (
                <div class="year-cont" data-append-to={`year-${seg.year}`}>
                  {seg.groups.map(renderDayGroup)}
                </div>
              )
            )}
          </template>
        ))}

        {totalAll > 0 && (
          <div
            id="archive-sentinel"
            class={`archive-scroll-status${restBatches.length > 0 ? ' is-loading' : ''}`}
            data-loaded={String(firstLoaded)}
            data-total={String(totalAll)}
          >
            {restBatches.length > 0 ? (
              <>
                <i class="ph ph-scroll" aria-hidden="true" />{' '}
                <span>
                  向下滚动继续展卷（已展 {firstLoaded} / {totalAll} 项）
                </span>
              </>
            ) : (
              <>
                <i class="ph ph-seal-check" aria-hidden="true" />{' '}
                <span>已展至长卷尽头（共 {totalAll} 项）</span>
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
};
