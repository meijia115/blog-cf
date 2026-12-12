/**
 * 后台系统设置 API：/api/admin/settings/save、/api/admin/settings/password
 */
import { Hono } from 'hono';
import type { AppEnv } from '../../types';
import { encryptSecret, hashPassword, verifyPassword } from '../../lib/crypto';
import { utcNowSql } from '../../lib/lunar';
import { getSealChar } from '../../lib/seal';
import { isTurnstileActive, saveSettings } from '../../lib/settings';
import { clearSessionCookie, requireAdminApi } from '../../lib/auth';

export const settingsApiRoute = new Hono<AppEnv>();

settingsApiRoute.use('*', requireAdminApi);

const BASIC_TEXT_KEYS = [
  'blog_title',
  'subtitle',
  'site_seal_text',
  'footer_text',
  'copyright',
  'epigraph',
  'seo_title',
  'seo_keywords',
  'seo_description',
  'nav_label_home',
  'nav_label_posts',
  'nav_label_albums',
  'nav_label_drive',
  'nav_label_nav',
  'nav_label_archive',
  'nav_label_guestbook',
  'nav_label_todo',
  'nav_sub_posts',
  'nav_sub_albums',
  'nav_sub_drive',
  'nav_sub_nav',
  'nav_sub_archive',
  'nav_sub_guestbook',
  'nav_sub_todo',
] as const;

const ALLOWED_AI_PROVIDERS = new Set(['gemini', 'openai', 'cloudflare', 'custom']);
const ALLOWED_DATE_FORMATS = new Set(['Y-m-d', 'Y/m/d', 'Y年n月j日', 'M j, Y']);
const ALLOWED_TIME_FORMATS = new Set(['H:i', 'g:i A']);
const ALLOWED_BACKUP_FREQ = new Set(['daily', 'weekly', 'monthly']);

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

settingsApiRoute.post('/save', async (c) => {
  let body: { section?: string; data?: Record<string, unknown> };
  try {
    body = (await c.req.json()) as { section?: string; data?: Record<string, unknown> };
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const section = String(body.section || '').trim();
  const data = body.data && typeof body.data === 'object' ? body.data : {};
  const current = c.get('settings');
  const appSecret = (c.env.APP_SECRET || '').trim();
  const updates: Record<string, string> = {};

  try {
    if (section === 'basic') {
      for (const key of BASIC_TEXT_KEYS) {
        if (key in data) {
          const val = String(data[key] ?? '').trim();
          updates[key] = key === 'site_seal_text' ? getSealChar(val) : val;
        }
      }
      if ('blog_title' in updates && !updates.blog_title) {
        return c.json({ ok: false, error: '站点名称不能为空' }, 400);
      }
      updates.drive_lyrics_api_enabled =
        data.drive_lyrics_api_enabled === true || data.drive_lyrics_api_enabled === '1' ? '1' : '0';
    } else if (section === 'ai') {
      const provider = String(data.ai_provider || current.ai_provider || 'gemini').trim();
      if (!ALLOWED_AI_PROVIDERS.has(provider)) {
        return c.json({ ok: false, error: '不支持的 AI 服务商类型' }, 400);
      }
      updates.ai_enabled = data.ai_enabled === true || data.ai_enabled === '1' ? '1' : '0';
      updates.ai_provider = provider;
      updates.ai_base_url = String(data.ai_base_url ?? '').trim().replace(/\/+$/, '');
      updates.ai_account_id = String(data.ai_account_id ?? '').trim();
      updates.ai_model = String(data.ai_model ?? '').trim();

      const clearKey = data.ai_api_key_clear === true || data.ai_api_key_clear === '1';
      const newKey = String(data.ai_api_key ?? '').trim();
      if (clearKey) {
        updates.ai_api_key_enc = '';
      } else if (newKey) {
        updates.ai_api_key_enc = await encryptSecret(newKey, appSecret);
      }
    } else if (section === 'security') {
      const rawDays = Number(data.session_days ?? current.session_days ?? 7);
      const sessionDays = Math.min(90, Math.max(1, Math.floor(Number.isFinite(rawDays) ? rawDays : 7)));
      updates.session_days = String(sessionDays);
      updates.todo_public = data.todo_public === true || data.todo_public === '1' ? '1' : '0';

      const tsEnabled = data.turnstile_enabled === true || data.turnstile_enabled === '1';
      const siteKey = String(data.turnstile_site_key ?? '').trim();
      const secretInput = String(data.turnstile_secret_key ?? '').trim();
      const clearSecret = data.turnstile_secret_clear === true || data.turnstile_secret_clear === '1';

      let nextSecretEnc = current.turnstile_secret_key || '';
      if (clearSecret) {
        nextSecretEnc = '';
      } else if (secretInput) {
        nextSecretEnc = await encryptSecret(secretInput, appSecret);
      }

      if (tsEnabled && (!siteKey || !nextSecretEnc)) {
        return c.json(
          { ok: false, error: '开启 Turnstile 人机验证前，请先填写 Site Key 与 Secret Key' },
          400
        );
      }

      updates.turnstile_enabled = tsEnabled ? '1' : '0';
      updates.turnstile_site_key = siteKey;
      if (clearSecret || secretInput) {
        updates.turnstile_secret_key = nextSecretEnc;
      }
    } else if (section === 'timezone') {
      const tz = String(data.timezone || 'Asia/Shanghai').trim();
      if (!isValidTimeZone(tz)) {
        return c.json({ ok: false, error: `无效的时区标识：${tz}` }, 400);
      }
      const dateFmt = String(data.date_format || 'Y-m-d').trim();
      const timeFmt = String(data.time_format || 'H:i').trim();
      const weekStart = String(data.week_start || '1').trim() === '0' ? '0' : '1';
      updates.timezone = tz;
      updates.date_format = ALLOWED_DATE_FORMATS.has(dateFmt) ? dateFmt : 'Y-m-d';
      updates.time_format = ALLOWED_TIME_FORMATS.has(timeFmt) ? timeFmt : 'H:i';
      updates.week_start = weekStart;
    } else if (section === 'backup') {
      const freq = String(data.backup_frequency || 'daily').trim();
      const timeStr = String(data.backup_time || '03:00').trim();
      const keepNum = Number(data.backup_keep ?? 7);
      const keep = Math.min(60, Math.max(1, Math.floor(Number.isFinite(keepNum) ? keepNum : 7)));
      updates.backup_enabled = data.backup_enabled === true || data.backup_enabled === '1' ? '1' : '0';
      updates.backup_frequency = ALLOWED_BACKUP_FREQ.has(freq) ? freq : 'daily';
      updates.backup_time = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '03:00';
      updates.backup_keep = String(keep);
    } else {
      return c.json({ ok: false, error: '未知的设置分组' }, 400);
    }

    await saveSettings(c.env.DB, updates);
    const merged = { ...current, ...updates };

    return c.json({
      ok: true,
      message: '设置已保存',
      section,
      turnstileActive: isTurnstileActive(merged),
      aiKeySet: Boolean(merged.ai_api_key_enc),
      turnstileSecretSet: Boolean(merged.turnstile_secret_key),
      sealChar: getSealChar(merged.site_seal_text),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '保存设置失败';
    return c.json({ ok: false, error: msg }, 500);
  }
});

settingsApiRoute.post('/password', async (c) => {
  const adminUser = c.get('adminUser');
  if (!adminUser) {
    return c.json({ ok: false, error: '未登录' }, 401);
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ ok: false, error: '请求格式错误' }, 400);
  }

  const oldPass = String(body.old_password || '');
  const newPass = String(body.new_password || '');
  const confirmPass = String(body.confirm_password || '');
  const newUsername = String(body.new_username || '').trim();

  if (!oldPass || !newPass) {
    return c.json({ ok: false, error: '请填写当前密码与新密码' }, 400);
  }
  if (newPass.length < 6 || newPass.length > 128) {
    return c.json({ ok: false, error: '新密码长度需在 6～128 位之间' }, 400);
  }
  if (newPass !== confirmPass) {
    return c.json({ ok: false, error: '两次输入的新密码不一致' }, 400);
  }
  if (newUsername && (newUsername.length < 2 || newUsername.length > 40)) {
    return c.json({ ok: false, error: '管理员名号长度需在 2～40 字之间' }, 400);
  }

  const userRow = await c.env.DB.prepare(
    'SELECT id, username, password_hash, token_version FROM users WHERE id = ?'
  )
    .bind(adminUser.id)
    .first<{ id: number; username: string; password_hash: string; token_version: number }>();

  if (!userRow || !(await verifyPassword(oldPass, userRow.password_hash))) {
    return c.json({ ok: false, error: '当前印泥密码不正确' }, 400);
  }

  const nextUsername = newUsername || userRow.username;
  if (nextUsername !== userRow.username) {
    const dup = await c.env.DB.prepare('SELECT id FROM users WHERE username = ? AND id != ?')
      .bind(nextUsername, userRow.id)
      .first<{ id: number }>();
    if (dup) {
      return c.json({ ok: false, error: '该名号已被占用' }, 400);
    }
  }

  const newHash = await hashPassword(newPass);
  const now = utcNowSql();
  await c.env.DB.prepare(
    `UPDATE users
     SET username = ?, password_hash = ?, token_version = token_version + 1, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextUsername, newHash, now, userRow.id)
    .run();

  clearSessionCookie(c);

  return c.json({
    ok: true,
    relogin: true,
    message: '印泥密码已更新，所有设备的登录态已即时失效，请重新加盖私印',
  });
});
