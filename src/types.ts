export const APP_VERSION = '2.0.0-p1';

export type ModuleKey =
  | 'home'
  | 'posts'
  | 'albums'
  | 'drive'
  | 'nav'
  | 'archive'
  | 'guestbook'
  | 'todo';

export interface SiteSettings {
  blog_title: string;
  subtitle: string;
  footer_text: string;
  copyright: string;
  site_seal_text: string;
  epigraph: string;
  seo_title: string;
  seo_keywords: string;
  seo_description: string;
  timezone: string;
  date_format: string;
  time_format: string;
  week_start: string;
  installed_at: string;
  comment_moderation: string;
  comment_captcha: string;
  comment_block_words: string;
  comment_block_ips: string;
  comment_block_emails: string;
  host_message: string;
  host_signature: string;
  todo_public: string;
  session_days: string;
  turnstile_enabled: string;
  turnstile_site_key: string;
  turnstile_secret_key: string;
  backup_enabled: string;
  backup_frequency: string;
  backup_time: string;
  backup_keep: string;
  backup_last_at: string;
  backup_last_msg: string;
  mail_enabled: string;
  mail_provider: string;
  mail_to: string;
  mail_from: string;
  mail_api_key_enc: string;
  nav_label_home: string;
  nav_label_posts: string;
  nav_label_albums: string;
  nav_label_drive: string;
  nav_label_nav: string;
  nav_label_archive: string;
  nav_label_guestbook: string;
  nav_label_todo: string;
  nav_sub_posts: string;
  nav_sub_albums: string;
  nav_sub_drive: string;
  nav_sub_nav: string;
  nav_sub_archive: string;
  nav_sub_guestbook: string;
  nav_sub_todo: string;
  ai_enabled: string;
  ai_provider: string;
  ai_base_url: string;
  ai_account_id: string;
  ai_model: string;
  ai_api_key_enc: string;
  drive_lyrics_api_enabled: string;
  [key: string]: string;
}

export interface Bindings {
  DB: D1Database;
  R2: R2Bucket;
  ASSETS: Fetcher;
  FONT_BASE_URL?: string;
  APP_SECRET?: string;
  INIT_ADMIN_USER?: string;
  INIT_ADMIN_PASS?: string;
}

export interface Variables {
  settings: SiteSettings;
  dbReady: boolean;
  isAdmin: boolean;
  fontBaseUrl: string;
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: Variables;
}

export interface HomePostCard {
  id: number;
  title: string;
  excerpt: string;
  published_at: string;
  is_pinned: number;
  category_name: string | null;
}

export interface HomeAlbumCard {
  id: number;
  slug: string;
  title: string;
  album_date: string;
  location: string;
  description: string;
  cover_url: string;
  photo_count: number;
  category_name: string | null;
}
