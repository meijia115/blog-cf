/**
 * 鉴权 API：/api/auth/me、/api/auth/login、/api/auth/logout
 */
import { Hono } from 'hono';
import type { AppEnv } from '../../types';
import { verifyPassword } from '../../lib/crypto';
import { utcNowSql } from '../../lib/lunar';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  clearSessionCookie,
  getClientIp,
  issueSessionCookie,
  recordLoginFailure,
  sanitizeRedirectPath,
  verifyCsrfRequest,
  verifyTurnstileToken,
} from '../../lib/auth';

export const authApiRoute = new Hono<AppEnv>();

authApiRoute.get('/me', (c) => {
  const adminUser = c.get('adminUser');
  return c.json({
    ok: true,
    isAdmin: c.get('isAdmin'),
    user: adminUser
      ? {
          id: adminUser.id,
          username: adminUser.username,
          last_login_at: adminUser.last_login_at,
        }
      : null,
    csrfToken: c.get('csrfToken'),
    turnstileActive: c.get('turnstileActive'),
    turnstileSiteKey: c.get('turnstileSiteKey'),
  });
});

authApiRoute.post('/login', async (c) => {
  if (!(await verifyCsrfRequest(c))) {
    return c.json({ ok: false, error: '安全校验失效，请刷新页面后重试' }, 403);
  }
  if (!c.get('dbReady') || !c.env.DB) {
    return c.json({ ok: false, error: '数据库尚未初始化，请先执行 D1 建表迁移' }, 503);
  }
  const appSecret = (c.env.APP_SECRET || '').trim();
  if (!appSecret) {
    return c.json(
      { ok: false, error: '服务端未配置 APP_SECRET 密钥，请先在 Cloudflare Secrets 中设置' },
      500
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const ip = getClientIp(c);
  const limit = await checkLoginRateLimit(c.env.DB, ip);
  if (!limit.allowed) {
    return c.json(
      {
        ok: false,
        error: `登录尝试过于频繁，请约 ${limit.waitMinutes} 分钟后再试`,
      },
      429
    );
  }

  const settings = c.get('settings');
  if (c.get('turnstileActive')) {
    const turnstileToken = String(body.turnstile_token || '').trim();
    const tsCheck = await verifyTurnstileToken(
      turnstileToken,
      settings.turnstile_secret_key,
      appSecret,
      ip
    );
    if (!tsCheck.ok) {
      return c.json({ ok: false, error: tsCheck.error || '人机验证未通过' }, 400);
    }
  }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) {
    return c.json({ ok: false, error: '请填写主人名号与印泥密码' }, 400);
  }

  const user = await c.env.DB.prepare(
    'SELECT id, username, password_hash, token_version, last_login_at FROM users WHERE username = ?'
  )
    .bind(username)
    .first<{
      id: number;
      username: string;
      password_hash: string;
      token_version: number;
      last_login_at: string | null;
    }>();

  if (!user || !(await verifyPassword(password, user.password_hash))) {
    await recordLoginFailure(c.env.DB, ip);
    return c.json({ ok: false, error: '名号或印泥密码不正确' }, 401);
  }

  const now = utcNowSql();
  await Promise.all([
    clearLoginFailures(c.env.DB, ip),
    c.env.DB.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
      .bind(now, now, user.id)
      .run(),
  ]);

  const sessionDays = Number(settings.session_days) || 7;
  await issueSessionCookie(
    c,
    {
      id: user.id,
      username: user.username,
      token_version: Number(user.token_version || 1),
      last_login_at: now,
    },
    sessionDays
  );

  return c.json({
    ok: true,
    username: user.username,
    redirect: sanitizeRedirectPath(String(body.redirect || '/admin')),
  });
});

authApiRoute.post('/logout', async (c) => {
  if (!(await verifyCsrfRequest(c))) {
    return c.json({ ok: false, error: '安全校验失效，请刷新页面后重试' }, 403);
  }
  clearSessionCookie(c);
  return c.json({ ok: true, message: '已收起主人私印' });
});
