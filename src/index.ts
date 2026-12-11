import { Hono } from 'hono';
import { APP_VERSION, type AppEnv, type Bindings } from './types';
import { ensureBootstrapped } from './lib/bootstrap';
import { loadSettings, normalizeFontBaseUrl } from './lib/settings';
import { renderSealSvg } from './lib/seal';
import { homeRoute } from './routes/front/home';
import { renderNotFoundPage } from './views/front/not-found';

const app = new Hono<AppEnv>();

/** 1. 全局安全响应头中间件（零第三方 CDN，仅允许自身与已配置的自定义字体域名） */
app.use('*', async (c, next) => {
  const fontBaseUrl = normalizeFontBaseUrl(c.env.FONT_BASE_URL);
  c.set('fontBaseUrl', fontBaseUrl);
  c.set('isAdmin', false);

  await next();

  let fontOrigin = '';
  if (fontBaseUrl) {
    try {
      fontOrigin = new URL(fontBaseUrl).origin;
    } catch {
      fontOrigin = '';
    }
  }

  const styleSrc = fontOrigin ? `'self' ${fontOrigin}` : `'self'`;
  const fontSrc = fontOrigin ? `'self' data: ${fontOrigin}` : `'self' data:`;
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    `style-src ${styleSrc}`,
    `font-src ${fontSrc}`,
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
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
    const { defaultSettings } = await import('./lib/settings');
    c.set('settings', defaultSettings());
    c.set('dbReady', false);
  }
  await next();
});

/** 3. 朱砂阳文印站点图标 */
app.get('/favicon.svg', (c) => {
  const settings = c.get('settings');
  const svg = renderSealSvg(settings.site_seal_text);
  return c.body(svg, 200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=86400',
  });
});

/** 4. 轻量自检接口（仅返回就绪状态与版本号，不泄露任何敏感信息） */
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

/** 5. 首页路由 */
app.route('/', homeRoute);

/** 6. 古风 404 兜底 */
app.notFound((c) => {
  const settings = c.get('settings');
  const fontBaseUrl = c.get('fontBaseUrl');
  const isAdmin = c.get('isAdmin');
  return c.html(renderNotFoundPage(settings, fontBaseUrl, isAdmin), 404);
});

/** 7. 导出 Worker fetch 与 Cron 定时任务占位入口（阶段 6 实现全库 JSON 备份） */
export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Bindings, _ctx: ExecutionContext) {
    if (env.DB) {
      await ensureBootstrapped(env);
    }
  },
};
