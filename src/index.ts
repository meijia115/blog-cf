import { Hono } from 'hono';
import { APP_VERSION, type AppEnv, type Bindings } from './types';
import { ensureBootstrapped } from './lib/bootstrap';
import { defaultSettings, loadSettings, normalizeFontBaseUrl } from './lib/settings';
import { resolveAuthMiddleware } from './lib/auth';
import { renderSealSvg } from './lib/seal';
import { homeRoute } from './routes/front/home';
import { postsFrontRoute } from './routes/front/posts';
import { archiveFrontRoute } from './routes/front/archive';
import { adminRoute } from './routes/admin/index';
import { authApiRoute } from './routes/api/auth';
import { settingsApiRoute } from './routes/api/settings';
import { storageApiRoute } from './routes/api/storage';
import { postsAdminApiRoute, postsPublicApiRoute } from './routes/api/posts';
import { aiApiRoute } from './routes/api/ai';
import { renderNotFoundPage } from './views/front/not-found';

const app = new Hono<AppEnv>();

/** 1. 全局安全响应头中间件（零第三方 CDN；按需动态放行 Turnstile 与 S3 浏览器直传 Origin） */
app.use('*', async (c, next) => {
  const fontBaseUrl = normalizeFontBaseUrl(c.env.FONT_BASE_URL);
  c.set('fontBaseUrl', fontBaseUrl);
  c.set('isAdmin', false);
  c.set('adminUser', null);
  c.set('csrfToken', '');
  c.set('turnstileActive', false);
  c.set('turnstileSiteKey', '');
  c.set('cspConnectOrigins', []);

  await next();

  let fontOrigin = '';
  if (fontBaseUrl) {
    try {
      fontOrigin = new URL(fontBaseUrl).origin;
    } catch {
      fontOrigin = '';
    }
  }

  const turnstileActive = c.get('turnstileActive');
  const extraConnect = Array.from(
    new Set((c.get('cspConnectOrigins') || []).filter((o) => /^https?:\/\/[^/\s;]+$/i.test(o)))
  );
  const scriptSrc = turnstileActive
    ? "'self' https://challenges.cloudflare.com"
    : "'self'";
  const frameSrc = turnstileActive
    ? "'self' https://challenges.cloudflare.com"
    : "'self'";
  const styleSrc = fontOrigin ? `'self' ${fontOrigin}` : "'self'";
  const fontSrc = fontOrigin ? `'self' data: ${fontOrigin}` : "'self' data:";
  const connectSrc = extraConnect.length > 0 ? `'self' ${extraConnect.join(' ')}` : "'self'";

  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    `font-src ${fontSrc}`,
    "img-src 'self' data: blob: https:",
    `connect-src ${connectSrc}`,
    `frame-src ${frameSrc}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  c.header('Content-Security-Policy', csp);
});

/** 2. 首次自动初始化管理员 & 加载站点配置中间件 */
app.use('*', async (c, next) => {
  if (c.env.DB) {
    await ensureBootstrapped(c.env);
    const { settings, dbReady } = await loadSettings(c.env.DB);
    c.set('settings', settings);
    c.set('dbReady', dbReady);
  } else {
    c.set('settings', defaultSettings());
    c.set('dbReady', false);
  }
  await next();
});

/** 3. 无状态加密 Cookie 鉴权与 CSRF 中间件 */
app.use('*', resolveAuthMiddleware);

/** 4. 朱砂阳文印站点图标 */
app.get('/favicon.svg', (c) => {
  const settings = c.get('settings');
  const svg = renderSealSvg(settings.site_seal_text);
  return c.body(svg, 200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=86400',
  });
});

/** 5. 轻量自检接口（仅返回就绪状态与版本号，不泄露任何敏感信息） */
app.get('/health', async (c) => {
  const dbReady = c.get('dbReady');
  let adminInitialized = false;
  if (dbReady && c.env.DB) {
    try {
      const row = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>();
      adminInitialized = Number(row?.cnt ?? 0) > 0;
    } catch {
      adminInitialized = false;
    }
  }
  return c.json({
    ok: true,
    version: APP_VERSION,
    dbReady,
    r2Bound: Boolean(c.env.R2),
    adminInitialized,
    fontConfigured: Boolean(c.get('fontBaseUrl')),
  });
});

/** 6. API 与页面路由挂载 */
app.route('/api/auth', authApiRoute);
app.route('/api/admin/settings', settingsApiRoute);
app.route('/api/admin/storage', storageApiRoute);
app.route('/api/admin/posts', postsAdminApiRoute);
app.route('/api/admin/ai', aiApiRoute);
app.route('/api', postsPublicApiRoute);
app.route('/admin', adminRoute);
app.route('/', homeRoute);
app.route('/', postsFrontRoute);
app.route('/', archiveFrontRoute);

/** 7. 古风 404 兜底 */
app.notFound((c) => {
  return c.html(
    renderNotFoundPage(c.get('settings'), c.get('fontBaseUrl'), {
      isAdmin: c.get('isAdmin'),
      adminUsername: c.get('adminUser')?.username,
      csrfToken: c.get('csrfToken'),
      turnstileActive: c.get('turnstileActive'),
      turnstileSiteKey: c.get('turnstileSiteKey'),
    }),
    404
  );
});

/** 8. 导出 Worker fetch 与 Cron 定时任务占位入口（阶段 6 实现全库 JSON 备份） */
export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Bindings, _ctx: ExecutionContext) {
    if (env.DB) {
      await ensureBootstrapped(env);
    }
  },
};
