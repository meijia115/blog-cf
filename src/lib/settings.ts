import type { ModuleKey, SiteSettings } from '../types';

/** 瘦身后的默认站点设置（已剔除旧版孤儿配置 per_page / font_mode / font_cdn 与 SMTP 项） */
export function defaultSettings(): SiteSettings {
  return {
    blog_title: '三十而立',
    subtitle: '记录 · 沉淀 · 回忆',
    footer_text: '朝花夕拾 · 岁月静好',
    copyright: '© 2024 - 2064',
    site_seal_text: '岁',
    epigraph:
      '欢迎来到我的数字庭院。\n这里没有算法推荐，没有红点通知，只有我三十岁以后的生活琐碎。我把这里当作一本泛黄的旧书，希望当你偶然翻开时，能闻到一点时间的味道。',
    seo_title: '',
    seo_keywords: '',
    seo_description:
      '记录三十岁以后的生活琐碎。没有算法推荐，没有红点通知，只有一方安静的岁月自留地。',
    timezone: 'Asia/Shanghai',
    date_format: 'Y-m-d',
    time_format: 'H:i',
    week_start: '1',
    installed_at: '',
    comment_moderation: '0',
    comment_captcha: '0',
    comment_block_words: '',
    comment_block_ips: '',
    comment_block_emails: '',
    host_message: '来者皆是客，不必拘礼。\n留下一言半语，便是缘分。',
    host_signature: '博主敬上',
    todo_public: '0',
    session_days: '7',
    turnstile_enabled: '0',
    turnstile_site_key: '',
    turnstile_secret_key: '',
    backup_enabled: '1',
    backup_frequency: 'daily',
    backup_time: '03:00',
    backup_keep: '7',
    backup_last_at: '',
    backup_last_msg: '',
    mail_enabled: '0',
    mail_provider: 'resend',
    mail_to: '',
    mail_from: '',
    mail_api_key_enc: '',
    nav_label_home: '',
    nav_label_posts: '',
    nav_label_albums: '',
    nav_label_drive: '',
    nav_label_nav: '',
    nav_label_archive: '',
    nav_label_guestbook: '',
    nav_label_todo: '',
    nav_sub_posts: '',
    nav_sub_albums: '',
    nav_sub_drive: '',
    nav_sub_nav: '',
    nav_sub_archive: '',
    nav_sub_guestbook: '',
    nav_sub_todo: '',
    ai_enabled: '0',
    ai_provider: 'gemini',
    ai_base_url: '',
    ai_account_id: '',
    ai_model: '',
    ai_api_key_enc: '',
    drive_lyrics_api_enabled: '1',
  };
}

export const MODULE_DEFAULTS: Record<ModuleKey, string> = {
  home: '博客首页',
  posts: '岁月日志',
  albums: '生活相册',
  drive: '个人网盘',
  nav: '常用导航',
  archive: '文章归档',
  guestbook: '访客留言',
  todo: '我的待办',
};

export const MODULE_SUB_DEFAULTS: Record<Exclude<ModuleKey, 'home'>, string> = {
  posts: 'Journal & Essays',
  albums: 'Moments & Memories',
  drive: 'Files & Archives',
  nav: 'Links & Bookmarks',
  archive: 'Chronicle & Timeline',
  guestbook: 'Guestbook & Letters',
  todo: 'Focus & Reflections',
};

export function moduleName(settings: SiteSettings, key: ModuleKey): string {
  const custom = (settings[`nav_label_${key}`] || '').trim();
  return custom || MODULE_DEFAULTS[key];
}

export function moduleSubtitle(settings: SiteSettings, key: Exclude<ModuleKey, 'home'>): string {
  const custom = (settings[`nav_sub_${key}`] || '').trim();
  return custom || MODULE_SUB_DEFAULTS[key];
}

export function normalizeFontBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) return '';
  return trimmed;
}

export function pageTitle(settings: SiteSettings, subTitle?: string): string {
  const site = (settings.seo_title || settings.blog_title || '三十而立').trim();
  if (!subTitle) return site;
  return `${subTitle} - ${site}`;
}

export async function loadSettings(
  db: D1Database
): Promise<{ settings: SiteSettings; dbReady: boolean }> {
  const merged = defaultSettings();
  try {
    const res = await db.prepare('SELECT name, value FROM settings').all<{
      name: string;
      value: string;
    }>();
    for (const row of res.results || []) {
      merged[row.name] = String(row.value ?? '');
    }
    return { settings: merged, dbReady: true };
  } catch {
    return { settings: merged, dbReady: false };
  }
}
