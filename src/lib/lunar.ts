/**
 * 农历（1900–2100）、中文日期、四季雅称、十二时辰、干支卷名与时区转换工具
 * 服务端直出，确保首屏无闪烁且严格按站点时区计算自然日
 */

const LUNAR_INFO: readonly number[] = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06aa0, 0x1a6c4, 0x0aae0,
  0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a4d0, 0x0d150, 0x0f252,
  0x0d520,
];

const DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
const MONTH_NAMES = [
  '', '一月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '十一月', '腊月',
] as const;
const MONTH_SEASONS = [
  '', '孟春', '仲春', '季春', '孟夏', '仲夏', '季夏',
  '孟秋', '仲秋', '季秋', '孟冬', '仲冬', '季冬',
] as const;
const LUNAR_MONTHS = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'] as const;
const LUNAR_DAYS = [
  '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
] as const;
const CAPS = ['', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾'] as const;

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  leap: boolean;
}

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function leapMonth(y: number): number {
  return LUNAR_INFO[y - 1900] & 0xf;
}

function leapDays(y: number): number {
  return leapMonth(y) ? (LUNAR_INFO[y - 1900] & 0x10000 ? 30 : 29) : 0;
}

function monthDays(y: number, m: number): number {
  return LUNAR_INFO[y - 1900] & (0x10000 >> m) ? 30 : 29;
}

function yearDays(y: number): number {
  let sum = 348;
  for (let i = 0x8000; i > 0x8; i >>= 1) {
    sum += LUNAR_INFO[y - 1900] & i ? 1 : 0;
  }
  return sum + leapDays(y);
}

/** 公历 → 农历（支持 1900–2100 年） */
export function solarToLunar(y: number, m: number, d: number): LunarDate | null {
  if (y < 1900 || y > 2100) return null;
  let offset = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86_400_000);
  if (offset < 0) return null;

  let ly = 1900;
  while (ly <= 2100) {
    const days = yearDays(ly);
    if (offset < days) break;
    offset -= days;
    ly++;
  }
  if (ly > 2100) return null;

  const leap = leapMonth(ly);
  for (let lm = 1; lm <= 12; lm++) {
    let days = monthDays(ly, lm);
    if (offset < days) {
      return { year: ly, month: lm, day: offset + 1, leap: false };
    }
    offset -= days;
    if (lm === leap) {
      days = leapDays(ly);
      if (offset < days) {
        return { year: ly, month: lm, day: offset + 1, leap: true };
      }
      offset -= days;
    }
  }
  return null;
}

/** 2026 → 二零二六 */
export function cnYear(y: number): string {
  return String(y)
    .split('')
    .map((ch) => DIGITS[Number(ch)] ?? ch)
    .join('');
}

/** 1–99 中文数字（1→一、10→十、12→十二、23→二十三） */
export function cnNumber(n: number): string {
  const num = Math.max(0, Math.floor(n));
  if (num < 10) return DIGITS[num];
  if (num < 20) return `十${num % 10 === 0 ? '' : DIGITS[num % 10]}`;
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const ones = num % 10;
    return `${DIGITS[tens]}十${ones === 0 ? '' : DIGITS[ones]}`;
  }
  return String(num);
}

/** 1 → 卷一 */
export function cnVolume(idx: number): string {
  return `卷${cnNumber(Math.max(1, idx))}`;
}

/**
 * 根据全部有效年份生成固定卷号表：最早年份为卷一，依次递增（与旧版 PHP CnDate::volumeMap 一致）
 */
export function buildVolumeMap(years: number[]): Record<number, string> {
  const unique = Array.from(new Set(years.filter((y) => y > 0))).sort((a, b) => a - b);
  const map: Record<number, string> = {};
  unique.forEach((y, i) => {
    map[y] = cnVolume(i + 1);
  });
  return map;
}

/** 月份数字 → 中文月名（5 → 五月，12 → 腊月） */
export function cnMonth(m: number): string {
  return MONTH_NAMES[m] || `${m}月`;
}

/** 月份数字 → 月份与时令雅称（5 → 五月 · 仲夏，与旧版 CnDate::monthSeason 一致） */
export function cnMonthSeason(m: number): string {
  const season = MONTH_SEASONS[m] || '';
  return season ? `${cnMonth(m)} · ${season}` : cnMonth(m);
}

/** 1–31 → 初一 … 二十、廿一 … 三十、卅一（与旧版 CnDate::day 一致） */
export function cnDay(d: number): string {
  const day = Math.max(1, Math.min(31, Math.floor(d)));
  if (day <= 10) return `初${day === 10 ? '十' : DIGITS[day]}`;
  if (day < 20) return `十${DIGITS[day - 10]}`;
  if (day === 20) return '二十';
  if (day < 30) return `廿${DIGITS[day - 20]}`;
  return day === 30 ? '三十' : `卅${DIGITS[day - 30]}`;
}

/** 2026 → 丙午 */
export function cnGanzhi(year: number): string {
  const i = year - 4;
  return `${GAN[((i % 10) + 10) % 10]}${ZHI[((i % 12) + 12) % 12]}`;
}

/** 小时 → 时辰地支（如 21 → 亥） */
export function cnShichen(hour: number): string {
  return ZHI[Math.floor(((hour + 1) % 24) / 2)];
}

/** 小时 → 完整时辰说明（如：亥时（21:00–23:00）· 21:30） */
export function cnShichenTitle(hour: number, exactTime = ''): string {
  const idx = Math.floor(((hour + 1) % 24) / 2);
  const start = (idx * 2 + 23) % 24;
  const end = (start + 2) % 24;
  const pad = (n: number) => String(n).padStart(2, '0');
  const title = `${ZHI[idx]}时（${pad(start)}:00–${pad(end)}:00）`;
  return exactTime ? `${title} · ${exactTime}` : title;
}

/** 1 → 【 壹 】，超过十用阿拉伯数字 */
export function cnPage(n: number): string {
  return `【 ${n <= 10 ? CAPS[n] : String(n)} 】`;
}

/** 按目标时区拆解年月日时分（无效时区自动回退 Asia/Shanghai） */
export function getZonedParts(date: Date, timeZone = 'Asia/Shanghai'): ZonedDateParts {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    });
  }
  const map: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
  };
}

/** 将站点时区的 datetime-local 字符串（YYYY-MM-DDTHH:MM）转为数据库 UTC SQL 字符串 */
export function localDateTimeToUtcSql(
  localStr: string | null | undefined,
  timeZone = 'Asia/Shanghai'
): string | null {
  const raw = (localStr || '').trim();
  if (!raw) return null;
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, ys, ms, ds, hs, mins, secs] = m;
  const y = Number(ys);
  const mo = Number(ms);
  const d = Number(ds);
  const h = Number(hs);
  const mi = Number(mins);
  const s = Number(secs || '0');

  let utcMs = Date.UTC(y, mo - 1, d, h, mi, s);
  for (let i = 0; i < 2; i++) {
    const p = getZonedParts(new Date(utcMs), timeZone);
    const zonedAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, s);
    const targetAsUtc = Date.UTC(y, mo - 1, d, h, mi, s);
    utcMs += targetAsUtc - zonedAsUtc;
  }
  return utcNowSql(new Date(utcMs));
}

/** 将数据库 UTC SQL 字符串转为站点时区的 datetime-local 值（YYYY-MM-DDTHH:MM） */
export function utcSqlToLocalDateTime(
  utcStr: string | null | undefined,
  timeZone = 'Asia/Shanghai'
): string {
  const dt = parseUtcDate(utcStr);
  if (!dt) return '';
  const p = getZonedParts(dt, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** 首页抬头：['二零二六年', '农历 丙午年 十月十七'] */
export function lunarHeading(timeZone = 'Asia/Shanghai', now = new Date()): [string, string] {
  const p = getZonedParts(now, timeZone);
  const title = `${cnYear(p.year)}年`;
  const lunar = solarToLunar(p.year, p.month, p.day);
  if (!lunar) return [title, ''];
  const sub = `农历 ${cnGanzhi(lunar.year)}年 ${lunar.leap ? '闰' : ''}${LUNAR_MONTHS[lunar.month]}月${LUNAR_DAYS[lunar.day]}`;
  return [title, sub];
}

/** 当前 UTC 时间（YYYY-MM-DD HH:MM:SS，用于 D1 落库） */
export function utcNowSql(now = new Date()): string {
  return now.toISOString().slice(0, 19).replace('T', ' ');
}

/** 解析数据库 UTC 时间字符串为 Date */
export function parseUtcDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const iso = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const withZ = /Z$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(withZ);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 2026.12.11 样式（卡片日期展示） */
export function formatDotDate(utcStr: string | null | undefined, timeZone = 'Asia/Shanghai'): string {
  const dt = parseUtcDate(utcStr);
  if (!dt) return '';
  const p = getZonedParts(dt, timeZone);
  return `${p.year}.${String(p.month).padStart(2, '0')}.${String(p.day).padStart(2, '0')}`;
}

/** 站点时区中文日期（2026年12月11日，与旧版 Time::cn 一致） */
export function formatCnDate(utcStr: string | null | undefined, timeZone = 'Asia/Shanghai'): string {
  const dt = parseUtcDate(utcStr);
  if (!dt) return '';
  const p = getZonedParts(dt, timeZone);
  return `${p.year}年${p.month}月${p.day}日`;
}

/** 计算站点稳定运行天数（按站点时区自然日，建站当天为第 1 天） */
export function runningDays(
  installedAt: string | null | undefined,
  timeZone = 'Asia/Shanghai',
  now = new Date()
): number {
  const today = getZonedParts(now, timeZone);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);

  const raw = (installedAt || '').trim();
  if (!raw) return 1;

  let startUtc: number;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    startUtc = Date.UTC(y, m - 1, d);
  } else {
    const dt = parseUtcDate(raw);
    if (!dt) return 1;
    const sp = getZonedParts(dt, timeZone);
    startUtc = Date.UTC(sp.year, sp.month - 1, sp.day);
  }

  if (todayUtc <= startUtc) return 1;
  return Math.floor((todayUtc - startUtc) / 86_400_000) + 1;
}
