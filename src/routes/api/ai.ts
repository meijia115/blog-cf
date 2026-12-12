/**
 * 后台 AI 写作助手 API：拉取模型列表、测试连接、4 大写作能力（拟纲续写/润色改写/整理排版/提要摘签）
 */
import { Hono } from 'hono';
import type { AppEnv } from '../../types';
import { requireAdminApi } from '../../lib/auth';
import {
  fetchAiModels,
  isAiReady,
  resolveAiConfig,
  runAiAssist,
  testAiConnection,
  type AiAssistInput,
  type AiTask,
} from '../../lib/ai';

export const aiApiRoute = new Hono<AppEnv>();

aiApiRoute.use('*', requireAdminApi);

aiApiRoute.post('/models', async (c) => {
  const settings = c.get('settings');
  const appSecret = (c.env.APP_SECRET || '').trim();
  const body = (await c.req.json().catch(() => ({}))) as {
    provider?: string;
    base_url?: string;
    account_id?: string;
    model?: string;
    api_key?: string;
  };

  try {
    const cfg = await resolveAiConfig(settings, appSecret, body);
    const models = await fetchAiModels(cfg);
    return c.json({ ok: true, models });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ ok: false, error: msg }, 400);
  }
});

aiApiRoute.post('/test', async (c) => {
  const settings = c.get('settings');
  const appSecret = (c.env.APP_SECRET || '').trim();
  const body = (await c.req.json().catch(() => ({}))) as {
    provider?: string;
    base_url?: string;
    account_id?: string;
    model?: string;
    api_key?: string;
  };

  try {
    const cfg = await resolveAiConfig(settings, appSecret, body);
    const result = await testAiConnection(cfg);
    return c.json({ ok: true, message: result.message, latencyMs: result.latencyMs });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ ok: false, error: msg }, 400);
  }
});

aiApiRoute.post('/assist', async (c) => {
  const settings = c.get('settings');
  const appSecret = (c.env.APP_SECRET || '').trim();

  if (!isAiReady(settings)) {
    return c.json(
      { ok: false, error: 'AI 写作助手尚未启用或未配置模型与密钥，请先前往「系统设置 → AI 助手」完成配置' },
      400
    );
  }

  const body = (await c.req.json().catch(() => ({}))) as Partial<AiAssistInput>;
  const task = body.task as AiTask;
  if (!['write', 'polish', 'format', 'meta'].includes(task)) {
    return c.json({ ok: false, error: '不支持的 AI 任务类型' }, 400);
  }

  try {
    let existingTags: string[] = [];
    if (task === 'meta' && c.env.DB) {
      const rows = await c.env.DB.prepare(
        "SELECT tags FROM posts WHERE tags != '' ORDER BY updated_at DESC LIMIT 120"
      ).all<{ tags: string }>();
      const tagFreq = new Map<string, number>();
      for (const row of rows.results || []) {
        for (const raw of (row.tags || '').split(/[,，]/)) {
          const t = raw.trim();
          if (t) tagFreq.set(t, (tagFreq.get(t) || 0) + 1);
        }
      }
      existingTags = Array.from(tagFreq.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k)
        .slice(0, 40);
    }

    const cfg = await resolveAiConfig(settings, appSecret);
    const result = await runAiAssist(cfg, {
      task,
      title: String(body.title || ''),
      text: String(body.text || ''),
      fullText: String(body.fullText || ''),
      mode: body.mode,
      scope: body.scope,
      style: body.style,
      instruction: String(body.instruction || ''),
      existingTags,
    });
    return c.json({ ok: true, result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ ok: false, error: msg }, 400);
  }
});
