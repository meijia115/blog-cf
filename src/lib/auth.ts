/**
 * 无状态加密 Cookie 鉴权、加密文章解锁凭证、CSRF 双重提交防护、登录防爆破与 Turnstile 真人验证
 */
import type { Context, MiddlewareHandler } from 'hono';
import type { AdminUser, AppEnv } from '../types';
import {
  constantTimeEqualStr,
  decryptSecret,
  hmacSha256,
  openUrlToken,
  randomHex,
  sealUrlToken,
  sha256Hex,
  toBase64Url,
} from './crypto';
import { isTurnstileActive } from './settings';
import { utcNowSql } from './lunar';

export const SESSION_COOKIE = 'sy_session';
export const CSRF_COOKIE = 'sy_csrf';
export const UNLOCK_COOKIE = 'sy_unlock';

const SESSION_DOMAIN = 'sy-session-v1';
const CSRF_DOMAIN = 'sy-csrf-v1';
const UNLOCK_DOMAIN = 'sy-unlock-v1';
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_ATTEMPTS = 5;
const UNLOCK_COOKIE_DAYS = 7;

interface SessionPayload {
  uid: number;
  un: string;
  tv: number;
  exp: number;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = val;
  }
  return map;
}

function isHttpsRequest(c: Context<AppEnv>): boolean {
  try {
    if (c.req.header('X-Forwarded-Proto') === 'https') return true;
    return new URL(c.req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

function appendSetCookie(
  c: Context<AppEnv>,
  name: string,
  value: string,
  options: { maxAge?: number; httpOnly?: boolean; sameSite?: 'Lax' | 'Strict' } = {}
): void {
  const parts = [`${name}=${value}`, 'Path=/'];
  if (typeof options.maxAge === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  }
  if (options.httpOnly !== false) {
    parts.push('HttpOnly');
  }
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`);
  if (isHttpsRequest(c)) {
    parts.push('Secure');
  }
  c.header('Set-Cookie', parts.join('; '), { append: true });
}

export function getClientIp(c: Context<AppEnv>): string {
  const cfIp = (c.req.header('CF-Connecting-IP') || '').trim();
  if (cfIp) return cfIp;
  const xff = (c.req.header('X-Forwarded-For') || '').split(',')[0]?.trim();
  if (xff) return xff;
  return '127.0.0.1';
}

async function signCsrfNonce(nonce: string, secret: string): Promise<string> {
  if (!secret) return nonce;
  const sig = await hmacSha256(`${CSRF_DOMAIN}:${secret}`, nonce);
  return `${nonce}.${toBase64Url(sig)}`;
}

async function isValidCsrfToken(token: string, secret: string): Promise<boolean> {
  if (!token || token.length < 16 || token.length > 160) return false;
  if (!secret) return /^[a-f0-9]{32}$/.test(token);
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const nonce = token.slice(0, dot);
  if (!/^[a-f0-9]{32}$/.test(nonce)) return false;
  const expected = await signCsrfNonce(nonce, secret);
  return constantTimeEqualStr(token, expected);
}

/** 创建并下发无状态加密登录 Cookie */
export async function issueSessionCookie(
  c: Context<AppEnv>,
  user: AdminUser,
  sessionDays: number
): Promise<void> {
  const secret = (c.env.APP_SECRET || '').trim();
  if (!secret) {
    throw new Error('APP_SECRET 未配置，无法签发加密登录凭证');
  }
  const days = Math.min(90, Math.max(1, Math.floor(sessionDays || 7)));
  const maxAge = days * 86400;
  const payload: SessionPayload = {
    uid: user.id,
    un: user.username,
    tv: Number(user.token_version || 1),
    exp: Math.floor(Date.now() / 1000) + maxAge,
  };
  const token = await sealUrlToken(JSON.stringify(payload), secret, SESSION_DOMAIN);
  appendSetCookie(c, SESSION_COOKIE, token, { maxAge, httpOnly: true, sameSite: 'Lax' });
}

/** 清除登录 Cookie */
export function clearSessionCookie(c: Context<AppEnv>): void {
  appendSetCookie(c, SESSION_COOKIE, '', { maxAge: 0, httpOnly: true, sameSite: 'Lax' });
}

/** 生成文章密码哈希短指纹（文章改密后旧 Cookie 自动失效） */
export async function postPasswordFingerprint(passwordHash: string): Promise<string> {
  const digest = await sha256Hex(`sy-post-fp:${passwordHash}`);
  return digest.slice(0, 16);
}

/** 读取当前访客已解锁的加密文章映射 { "postId": "fingerprint" } */
export async function getUnlockedPostMap(c: Context<AppEnv>): Promise<Record<string, string>> {
  const secret = (c.env.APP_SECRET || '').trim();
  if (!secret) return {};
  const cookies = parseCookies(c.req.header('Cookie'));
  const raw = cookies[UNLOCK_COOKIE];
  if (!raw) return {};
  const plain = await openUrlToken(raw, secret, UNLOCK_DOMAIN);
  if (!plain) return {};
  try {
    const parsed = JSON.parse(plain) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.length <= 32) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** 判断某篇加密文章是否已被当前访客解锁（或当前为管理员） */
export async function isPostUnlocked(
  c: Context<AppEnv>,
  postId: number,
  passwordHash: string
): Promise<boolean> {
  if (c.get('isAdmin')) return true;
  if (!passwordHash) return true;
  const map = await getUnlockedPostMap(c);
  const storedFp = map[`p:${postId}`];
  if (!storedFp) return false;
  const expected = await postPasswordFingerprint(passwordHash);
  return constantTimeEqualStr(storedFp, expected);
}

/** 将已验证口令的加密文章写入无状态加密 Cookie（最多保留最近 40 篇防超长） */
export async function grantPostUnlock(
  c: Context<AppEnv>,
  postId: number,
  passwordHash: string
): Promise<void> {
  const secret = (c.env.APP_SECRET || '').trim();
  if (!secret) return;
  const map = await getUnlockedPostMap(c);
  const key = `p:${postId}`;
  delete map[key];
  map[key] = await postPasswordFingerprint(passwordHash);

  const keys = Object.keys(map);
  if (keys.length > 40) {
    for (const oldKey of keys.slice(0, keys.length - 40)) {
      delete map[oldKey];
    }
  }
  const token = await sealUrlToken(JSON.stringify(map), secret, UNLOCK_DOMAIN);
  appendSetCookie(c, UNLOCK_COOKIE, token, {
    maxAge: UNLOCK_COOKIE_DAYS * 86400,
    httpOnly: true,
    sameSite: 'Lax',
  });
}

/** 全局鉴权与 CSRF 中间件：校验无状态 Cookie 并比对 users.token_version */
export const resolveAuthMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const settings = c.get('settings');
  const turnstileActive = isTurnstileActive(settings);
  c.set('turnstileActive', turnstileActive);
  c.set('turnstileSiteKey', turnstileActive ? settings.turnstile_site_key.trim() : '');
  c.set('isAdmin', false);
  c.set('adminUser', null);

  const secret = (c.env.APP_SECRET || '').trim();
  const cookies = parseCookies(c.req.header('Cookie'));

  // 1. 维护 HttpOnly 签名 CSRF Cookie（并通过 HTML <meta> 或 /api/auth/me 提供给同源脚本）
  let csrfToken = cookies[CSRF_COOKIE] || '';
  if (!(await isValidCsrfToken(csrfToken, secret))) {
    csrfToken = await signCsrfNonce(randomHex(16), secret);
    appendSetCookie(c, CSRF_COOKIE, csrfToken, {
      maxAge: 86400 * 30,
      httpOnly: true,
      sameSite: 'Lax',
    });
  }
  c.set('csrfToken', csrfToken);

  // 2. 校验无状态加密登录 Cookie
  const sessionRaw = cookies[SESSION_COOKIE];
  if (sessionRaw && secret && c.env.DB && c.get('dbReady')) {
    let valid = false;
    const plain = await openUrlToken(sessionRaw, secret, SESSION_DOMAIN);
    if (plain) {
      try {
        const payload = JSON.parse(plain) as Partial<SessionPayload>;
        const nowSec = Math.floor(Date.now() / 1000);
        if (
          typeof payload.uid === 'number' &&
          typeof payload.tv === 'number' &&
          typeof payload.exp === 'number' &&
          payload.exp > nowSec
        ) {
          const user = await c.env.DB.prepare(
            'SELECT id, username, token_version, last_login_at FROM users WHERE id = ?'
          )
            .bind(payload.uid)
            .first<AdminUser>();
          if (user && Number(user.token_version) === payload.tv) {
            c.set('isAdmin', true);
            c.set('adminUser', user);
            valid = true;
          }
        }
      } catch {
        valid = false;
      }
    }
    if (!valid) {
      clearSessionCookie(c);
    }
  }

  await next();
};

/** 校验写接口 CSRF Token 与同源 Origin */
export async function verifyCsrfRequest(c: Context<AppEnv>): Promise<boolean> {
  const origin = c.req.header('Origin');
  if (origin) {
    try {
      const reqOrigin = new URL(c.req.url).origin;
      if (origin !== reqOrigin) return false;
    } catch {
      return false;
    }
  }
  const cookies = parseCookies(c.req.header('Cookie'));
  const cookieToken = cookies[CSRF_COOKIE] || '';
  const headerToken = (c.req.header('X-CSRF-Token') || '').trim();
  if (!cookieToken || !headerToken) return false;
  if (!constantTimeEqualStr(cookieToken, headerToken)) return false;
  const secret = (c.env.APP_SECRET || '').trim();
  return isValidCsrfToken(cookieToken, secret);
}

/** 后台页面路由守卫：未登录则跳回首页并唤起登录弹窗 */
export const requireAdminPage: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('isAdmin')) {
    const url = new URL(c.req.url);
    const target = `${url.pathname}${url.search}`;
    return c.redirect(`/?login=1&redirect=${encodeURIComponent(target)}`, 302);
  }
  await next();
};

/** 后台 API 路由守卫：强制鉴权 + 写请求校验 CSRF */
export const requireAdminApi: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('isAdmin')) {
    return c.json({ ok: false, error: '请先加盖主人私印（登录已失效）' }, 401);
  }
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const csrfOk = await verifyCsrfRequest(c);
    if (!csrfOk) {
      return c.json({ ok: false, error: '安全校验失效，请刷新页面后重试' }, 403);
    }
  }
  await next();
};

/** 登录防爆破检查（基于 CF-Connecting-IP + D1 login_attempts） */
export async function checkLoginRateLimit(
  db: D1Database,
  ip: string
): Promise<{ allowed: boolean; waitMinutes: number }> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60_000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  const row = await db
    .prepare(
      'SELECT COUNT(*) AS cnt, MIN(created_at) AS oldest FROM login_attempts WHERE ip = ? AND created_at >= ?'
    )
    .bind(ip, since)
    .first<{ cnt: number; oldest: string | null }>();

  const cnt = Number(row?.cnt ?? 0);
  if (cnt < LOGIN_MAX_ATTEMPTS) {
    return { allowed: true, waitMinutes: 0 };
  }

  let waitMinutes = LOGIN_WINDOW_MINUTES;
  if (row?.oldest) {
    const oldestMs = Date.parse(row.oldest.replace(' ', 'T') + 'Z');
    if (!Number.isNaN(oldestMs)) {
      const unlockMs = oldestMs + LOGIN_WINDOW_MINUTES * 60_000;
      waitMinutes = Math.max(1, Math.ceil((unlockMs - Date.now()) / 60_000));
    }
  }
  return { allowed: false, waitMinutes };
}

export async function recordLoginFailure(db: D1Database, ip: string): Promise<void> {
  const now = utcNowSql();
  const pruneBefore = new Date(Date.now() - 86400_000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
  await db.batch([
    db.prepare('INSERT INTO login_attempts (ip, created_at) VALUES (?, ?)').bind(ip, now),
    db.prepare('DELETE FROM login_attempts WHERE created_at < ?').bind(pruneBefore),
  ]);
}

export async function clearLoginFailures(db: D1Database, ip: string): Promise<void> {
  await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run();
}

/** 校验 Cloudflare Turnstile 真人令牌 */
export async function verifyTurnstileToken(
  token: string,
  encryptedSecret: string,
  appSecret: string,
  ip: string
): Promise<{ ok: boolean; error?: string }> {
  if (!token) {
    return { ok: false, error: '请先完成人机验证' };
  }
  let secretKey = '';
  try {
    secretKey = encryptedSecret.startsWith('v1:')
      ? await decryptSecret(encryptedSecret, appSecret)
      : encryptedSecret;
  } catch {
    return { ok: false, error: 'Turnstile 密钥解密失败，请检查 APP_SECRET 配置' };
  }
  if (!secretKey) {
    return { ok: false, error: 'Turnstile 密钥未正确配置' };
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secretKey);
    form.set('response', token);
    if (ip && ip !== '127.0.0.1') {
      form.set('remoteip', ip);
    }
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!resp.ok) {
      return { ok: false, error: '人机验证服务暂不可用，请稍后重试' };
    }
    const data = (await resp.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (data.success) {
      return { ok: true };
    }
    return { ok: false, error: '人机验证未通过，请刷新验证后重试' };
  } catch {
    return { ok: false, error: '无法连接人机验证服务，请稍后重试' };
  }
}

/** 校验站内安全跳转路径（防开放重定向） */
export function sanitizeRedirectPath(raw: string | undefined): string {
  const path = (raw || '').trim();
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return '/admin';
  }
  return path;
}
