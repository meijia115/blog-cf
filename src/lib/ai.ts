/**
 * AI 写作助手核心客户端（零第三方依赖，原生 fetch）
 * 支持 Google Gemini API、Cloudflare Workers AI、OpenAI / DeepSeek / 自定义兼容网关
 * - 密钥经 AES-256-GCM 解密后仅存于本次请求内存
 * - 对齐旧版 PHP AiClient.php：Gemini 使用驼峰 systemInstruction、过滤 thought 思考片段、不截断 maxOutputTokens
 * - 整理排版模式采用 [[SY_TOKEN_N]] 占位符严密保护代码块、行内代码、图片、链接与媒体标签
 */
import type { SiteSettings } from '../types';
import { decryptSecret } from './crypto';

export type AiProvider = 'gemini' | 'openai' | 'cloudflare' | 'custom';
export type AiTask = 'write' | 'polish' | 'format' | 'meta';

export interface AiResolvedConfig {
  enabled: boolean;
  provider: AiProvider;
  baseUrl: string;
  accountId: string;
  model: string;
  apiKey: string;
}

export interface AiModelOption {
  id: string;
  label: string;
}

export interface AiAssistInput {
  task: AiTask;
  title?: string;
  text?: string;
  fullText?: string;
  mode?: 'outline' | 'continue' | 'expand';
  scope?: 'selection' | 'paragraph' | 'full';
  style?: 'natural' | 'concise' | 'literary' | 'formal';
  instruction?: string;
  existingTags?: string[];
}

export interface AiAssistResult {
  task: AiTask;
  content?: string;
  excerpt?: string;
  tags?: string[];
  protectedTotal?: number;
  missingCount?: number;
  model: string;
}

const DEFAULT_BASE_URLS: Record<AiProvider, string> = {
  gemini: 'https://generativelanguage.googleapis.com',
  openai: 'https://api.openai.com/v1',
  cloudflare: 'https://api.cloudflare.com/client/v4',
  custom: '',
};

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  cloudflare: '@cf/meta/llama-3.1-8b-instruct',
  custom: 'gpt-4o-mini',
};

const CLOUDFLARE_PRESET_MODELS: AiModelOption[] = [
  { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', label: 'Llama 3.3 70B Instruct (FP8 Fast)' },
  { id: '@cf/meta/llama-3.1-8b-instruct', label: 'Llama 3.1 8B Instruct' },
  { id: '@cf/qwen/qwen2.5-coder-32b-instruct', label: 'Qwen 2.5 32B Instruct' },
  { id: '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b', label: 'DeepSeek R1 Distill Qwen 32B' },
  { id: '@cf/google/gemma-3-12b-it', label: 'Gemma 3 12B IT' },
];

/** 只要开启开关且已配置密钥即可视为就绪（留空模型名时自动回落服务商默认模型） */
export function isAiReady(settings: SiteSettings): boolean {
  return settings.ai_enabled === '1' && Boolean((settings.ai_api_key_enc || '').trim());
}

export function getEffectiveAiModel(settings: SiteSettings): string {
  const provider = normalizeProvider(settings.ai_provider);
  return (settings.ai_model || '').trim() || DEFAULT_MODELS[provider];
}

function normalizeProvider(raw?: string): AiProvider {
  if (raw === 'openai' || raw === 'cloudflare' || raw === 'custom') return raw;
  return 'gemini';
}

/** 校验上游 AI 接口 URL，禁止访问本机回环或内网地址（防 SSRF） */
export function validateSafeApiUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('AI 接口基址（Base URL）格式无效，请以 https:// 开头');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('AI 接口基址仅支持 HTTP/HTTPS 协议');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error('出于安全限制，不允许将 AI 接口地址指向本机或内网地址');
  }
  return trimmed;
}

/** 清理 Gemini 基址：自动剥离用户误粘的 /models/... 与 :generateContent 尾巴 */
function normalizeGeminiApiBase(rawBase: string): string {
  let base = validateSafeApiUrl(rawBase || DEFAULT_BASE_URLS.gemini);
  base = base.replace(/\/models\/[^/?#]+(?::[a-zA-Z]+)?$/i, '');
  base = base.replace(/\/models$/i, '');
  base = base.replace(/\/+$/, '');
  if (/\/v1(?:beta)?$/i.test(base)) {
    return base;
  }
  return `${base}/v1beta`;
}

export async function resolveAiConfig(
  settings: SiteSettings,
  appSecret: string,
  overrides?: {
    provider?: string;
    base_url?: string;
    account_id?: string;
    model?: string;
    api_key?: string;
  }
): Promise<AiResolvedConfig> {
  const provider = normalizeProvider(overrides?.provider ?? settings.ai_provider);
  const rawBase = (overrides?.base_url ?? settings.ai_base_url ?? '').trim();
  const baseUrl = rawBase || DEFAULT_BASE_URLS[provider];
  const accountId = (overrides?.account_id ?? settings.ai_account_id ?? '').trim();
  const model = (overrides?.model ?? settings.ai_model ?? '').trim() || DEFAULT_MODELS[provider];

  let apiKey = (overrides?.api_key ?? '').trim();
  if (!apiKey && settings.ai_api_key_enc) {
    try {
      apiKey = settings.ai_api_key_enc.startsWith('v1:')
        ? await decryptSecret(settings.ai_api_key_enc, appSecret)
        : settings.ai_api_key_enc;
    } catch {
      throw new Error('已保存的 AI API Key 解密失败，请重新填写并保存');
    }
  }

  return {
    enabled: settings.ai_enabled === '1',
    provider,
    baseUrl,
    accountId,
    model,
    apiKey,
  };
}

function assertAiCredentials(cfg: AiResolvedConfig, requireModel = true): void {
  if (!cfg.apiKey) {
    throw new Error('请先填写或保存 AI API Key');
  }
  if (cfg.provider === 'cloudflare' && !cfg.accountId) {
    throw new Error('使用 Cloudflare Workers AI 时请填写 Cloudflare Account ID');
  }
  if (cfg.provider === 'custom' && !cfg.baseUrl) {
    throw new Error('使用自定义兼容网关时请填写接口基址（Base URL）');
  }
  if (cfg.baseUrl) {
    validateSafeApiUrl(cfg.baseUrl);
  }
  if (requireModel && !cfg.model) {
    throw new Error('请先填写或拉取并选择一个模型名称');
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 45_000
): Promise<{ status: number; ok: boolean; data: unknown; rawText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    const rawText = await resp.text();
    let data: unknown = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
    return { status: resp.status, ok: resp.ok, data, rawText };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('AI 接口响应超时，请稍后重试或检查网络/网关连通性');
    }
    throw new Error(`无法连接 AI 服务：${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }
}

function extractApiError(status: number, data: unknown, rawText: string, provider?: AiProvider): string {
  let detail = '';
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const errObj = obj.error as Record<string, unknown> | string | undefined;
    if (typeof errObj === 'string' && errObj) {
      detail = errObj;
    } else if (errObj && typeof errObj === 'object' && typeof errObj.message === 'string') {
      detail = errObj.message;
    } else if (Array.isArray(obj.errors) && obj.errors.length > 0) {
      const first = obj.errors[0] as Record<string, unknown>;
      if (typeof first?.message === 'string') detail = first.message;
    } else if (typeof obj.message === 'string') {
      detail = obj.message;
    }
  }
  if (!detail) {
    detail = (rawText || '').replace(/\s+/g, ' ').slice(0, 180);
  }

  // 针对 Cloudflare Workers 边缘节点访问 Gemini 免费层的常见地域限制给出清晰指引
  if (
    provider === 'gemini' &&
    /user location is not supported|failed_precondition|location.*not.*supported/i.test(detail)
  ) {
    return `HTTP ${status}：当前 Cloudflare Workers 边缘节点所在地区不被 Google Gemini 直连支持（${detail}）。请在上方「接口基址（Base URL）」填写 Cloudflare AI Gateway 或可用地区反代地址后再测试。`;
  }

  return detail ? `HTTP ${status}：${detail}` : `AI 服务返回异常状态（HTTP ${status}）`;
}

/** 拉取服务商可用模型列表 */
export async function fetchAiModels(cfg: AiResolvedConfig): Promise<AiModelOption[]> {
  assertAiCredentials(cfg, false);

  if (cfg.provider === 'gemini') {
    const apiBase = normalizeGeminiApiBase(cfg.baseUrl);
    const endpoint = `${apiBase}/models?pageSize=100`;
    const res = await fetchJsonWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': cfg.apiKey },
      },
      20_000
    );
    if (!res.ok) throw new Error(extractApiError(res.status, res.data, res.rawText, 'gemini'));

    const list = ((res.data as { models?: Array<Record<string, unknown>> })?.models || [])
      .filter((m) => {
        const methods = Array.isArray(m.supportedGenerationMethods)
          ? (m.supportedGenerationMethods as string[])
          : [];
        return methods.length === 0 || methods.includes('generateContent');
      })
      .map((m) => {
        const id = String(m.name || '').replace(/^models\//, '');
        const label = String(m.displayName || id);
        return { id, label };
      })
      .filter((m) => m.id);
    if (list.length === 0) throw new Error('接口连接成功，但未返回可用生成模型');
    return list;
  }

  if (cfg.provider === 'cloudflare') {
    const base = validateSafeApiUrl(cfg.baseUrl || DEFAULT_BASE_URLS.cloudflare);
    const url = `${base}/accounts/${encodeURIComponent(cfg.accountId)}/ai/models/search?task=Text%20Generation&per_page=50`;
    const res = await fetchJsonWithTimeout(
      url,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
      },
      20_000
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const result = (res.data as { result?: Array<Record<string, unknown>> }).result || [];
      const models = result
        .map((m) => ({
          id: String(m.name || ''),
          label: String(m.description || m.name || '').slice(0, 64),
        }))
        .filter((m) => m.id);
      if (models.length > 0) return models;
    }
    return CLOUDFLARE_PRESET_MODELS;
  }

  // OpenAI / DeepSeek / 自定义兼容网关
  const base = validateSafeApiUrl(cfg.baseUrl || DEFAULT_BASE_URLS.openai);
  const endpoint = base.endsWith('/models') ? base : `${base}/models`;
  const res = await fetchJsonWithTimeout(
    endpoint,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    },
    20_000
  );
  if (!res.ok) throw new Error(extractApiError(res.status, res.data, res.rawText, cfg.provider));
  const items = ((res.data as { data?: Array<Record<string, unknown>> })?.data || [])
    .map((m) => ({
      id: String(m.id || ''),
      label: String(m.id || ''),
    }))
    .filter((m) => m.id)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (items.length === 0) throw new Error('接口已连通，但未返回模型列表，请手动填写模型名称');
  return items;
}

/** 通用文本生成调用 */
async function invokeAiChat(
  cfg: AiResolvedConfig,
  systemPrompt: string,
  userPrompt: string,
  options: { temperature?: number; maxTokens?: number; timeoutMs?: number } = {}
): Promise<string> {
  assertAiCredentials(cfg, true);
  const temperature = options.temperature ?? 0.6;
  const maxTokens = options.maxTokens ?? 2048;
  const timeoutMs = options.timeoutMs ?? 45_000;

  if (cfg.provider === 'gemini') {
    const apiBase = normalizeGeminiApiBase(cfg.baseUrl);
    const cleanModel = cfg.model.replace(/^models\//, '');
    const url = `${apiBase}/models/${encodeURIComponent(cleanModel)}:generateContent`;

    // 对齐旧版 PHP AiClient.php：使用标准驼峰 systemInstruction，且不传入过小的 maxOutputTokens（避免 Gemini 2.5 Thinking 耗尽输出额度）
    const payload: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature },
    };
    if (systemPrompt.trim()) {
      payload.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await fetchJsonWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cfg.apiKey,
        },
        body: JSON.stringify(payload),
      },
      timeoutMs
    );
    if (!res.ok) throw new Error(extractApiError(res.status, res.data, res.rawText, 'gemini'));

    const candidates = (res.data as {
      candidates?: Array<{
        finishReason?: string;
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    })?.candidates;
    const parts = candidates?.[0]?.content?.parts || [];
    // 严格过滤 Gemini 2.5 思考片段（thought === true），避免思维链渗入文章正文
    const text = parts
      .filter((p) => !p.thought)
      .map((p) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      const reason = candidates?.[0]?.finishReason;
      throw new Error(
        reason
          ? `模型未返回有效文本内容（finishReason: ${reason}），请重试或更换模型`
          : '模型未返回有效文本内容，请重试'
      );
    }
    return text;
  }

  if (cfg.provider === 'cloudflare') {
    const base = validateSafeApiUrl(cfg.baseUrl || DEFAULT_BASE_URLS.cloudflare);
    const url = `${base}/accounts/${encodeURIComponent(cfg.accountId)}/ai/run/${cfg.model}`;
    const res = await fetchJsonWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature,
          max_tokens: maxTokens,
        }),
      },
      timeoutMs
    );
    if (!res.ok) throw new Error(extractApiError(res.status, res.data, res.rawText, 'cloudflare'));
    const result = (res.data as {
      result?: {
        response?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
    })?.result;
    const text = String(
      result?.response || result?.choices?.[0]?.message?.content || ''
    ).trim();
    if (!text) throw new Error('Cloudflare Workers AI 未返回有效内容');
    return text;
  }

  // OpenAI / DeepSeek / 自定义兼容网关
  const base = validateSafeApiUrl(cfg.baseUrl || DEFAULT_BASE_URLS.openai);
  const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const res = await fetchJsonWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature,
        max_tokens: maxTokens,
      }),
    },
    timeoutMs
  );
  if (!res.ok) throw new Error(extractApiError(res.status, res.data, res.rawText, cfg.provider));
  const choices = (res.data as {
    choices?: Array<{ message?: { content?: string } }>;
  })?.choices;
  const text = String(choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('模型未返回有效文本内容，请检查模型名称是否正确');
  return text;
}

/** 连通性测试（20 秒超时，不强制极小 maxOutputTokens） */
export async function testAiConnection(
  cfg: AiResolvedConfig
): Promise<{ ok: boolean; message: string; latencyMs: number }> {
  const started = Date.now();
  const reply = await invokeAiChat(
    cfg,
    '你是连接测试助手。收到消息后只需简短回复“连通正常”。',
    '请回复：连通正常',
    { temperature: 0, maxTokens: 256, timeoutMs: 20_000 }
  );
  const latencyMs = Date.now() - started;
  const brief = reply.replace(/\s+/g, ' ').slice(0, 36);
  return {
    ok: true,
    latencyMs,
    message: `连接成功（模型：${cfg.model}，耗时 ${latencyMs}ms，回复：「${brief}」）`,
  };
}

/** 整理排版保护：用 [[SY_TOKEN_N]] 保护代码块、行内代码、图片、链接与 HTML 媒体标签 */
function protectMarkdownTokens(input: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const stash = (match: string): string => {
    const id = tokens.length;
    tokens.push(match);
    return `[[SY_TOKEN_${id}]]`;
  };

  let s = input;
  s = s.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, stash);
  s = s.replace(/``[^`]+``|`[^`\n]+`/g, stash);
  s = s.replace(/<(img|video|audio|iframe|source)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/gi, stash);
  s = s.replace(/!\[[^\]]*\]\([^)\n]+\)/g, stash);
  s = s.replace(/\[[^\]]+\]\([^)\n]+\)/g, stash);

  return { masked: s, tokens };
}

/** 还原受保护的 Markdown 占位符（兼容 [[...]] / 【【...】】 / [...] / 【...】 单双括号及全角变体） */
function restoreMarkdownTokens(
  output: string,
  tokens: string[]
): { restored: string; protectedTotal: number; missingCount: number } {
  if (tokens.length === 0) {
    return { restored: output, protectedTotal: 0, missingCount: 0 };
  }
  const seen = new Set<number>();
  const restored = output.replace(
    /[\[【［]{1,2}\s*SY_TOKEN_(\d+)\s*[\]】］]{1,2}/gu,
    (match, idStr: string) => {
      const id = Number(idStr);
      if (Number.isInteger(id) && id >= 0 && id < tokens.length) {
        seen.add(id);
        return tokens[id];
      }
      return match;
    }
  );
  let missingCount = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (!seen.has(i)) missingCount++;
  }
  return {
    restored,
    protectedTotal: tokens.length,
    missingCount,
  };
}

function stripOuterMarkdownFence(raw: string): string {
  const trimmed = raw.trim();
  const m = trimmed.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  return m ? m[1].trim() : trimmed;
}

/** 执行编辑器 4 大 AI 写作任务 */
export async function runAiAssist(
  cfg: AiResolvedConfig,
  input: AiAssistInput
): Promise<AiAssistResult> {
  const title = (input.title || '').trim();
  const text = (input.text || '').trim();
  const fullText = (input.fullText || '').trim();
  const extra = (input.instruction || '').trim();

  if (input.task === 'write') {
    const mode = input.mode || 'continue';
    const modePrompts: Record<string, string> = {
      outline: '请围绕主题拟定一份清晰、有温度的 Markdown 文章提纲（使用 ## 二级与 ### 三级标题，附每节简短要点），直接输出 Markdown，不要额外寒暄。',
      continue: '请承接已有文脉与语气自然续写 2～3 段内容，保持克制真诚的个人随笔文风，直接输出续写正文，不要重复原文，也不要附加解释。',
      expand: '请对提供的片段进行细节丰富与细腻扩写，保留原意与个人口吻，直接输出扩写后的 Markdown 正文，不要附加说明。',
    };
    const sys = `你是私人中文博客的温和写作搭档，擅长散文随笔与清晰记录。${modePrompts[mode] || modePrompts.continue}`;
    const userParts = [
      title ? `【文章标题】${title}` : '',
      text ? `【当前关注片段】\n${text}` : '',
      !text && fullText ? `【已有正文】\n${fullText.slice(-3000)}` : '',
      extra ? `【补充要求】${extra}` : '',
    ].filter(Boolean);
    if (userParts.length === 0) {
      throw new Error('请先输入标题、正文片段或写作指令');
    }
    const raw = await invokeAiChat(cfg, sys, userParts.join('\n\n'), {
      temperature: 0.72,
      maxTokens: 2048,
    });
    return {
      task: 'write',
      content: stripOuterMarkdownFence(raw),
      model: cfg.model,
    };
  }

  if (input.task === 'polish') {
    if (!text) throw new Error('请先选中需要润色的文字，或确保正文非空');
    const styleMap: Record<string, string> = {
      natural: '自然通顺、温润克制，保留作者本来的口吻，仅修正语病与生硬衔接',
      concise: '精炼凝练、删繁就简，保留核心信息与情感，去除冗余词句',
      literary: '略带书卷气与画面感，雅致而不浮夸，避免堆砌辞藻',
      formal: '清晰严谨、逻辑条理分明，适合技术笔记或复盘总结',
    };
    const styleDesc = styleMap[input.style || 'natural'] || styleMap.natural;
    const sys = `你是资深中文文字编辑。请按「${styleDesc}」的要求润色改写用户提供的 Markdown 片段。严禁修改代码块、图片语法与链接地址，直接输出改写后的 Markdown 正文，不要加任何前缀解释。`;
    const userParts = [
      title ? `【文章标题】${title}` : '',
      `【待润色内容】\n${text.slice(0, 8000)}`,
      extra ? `【补充要求】${extra}` : '',
    ].filter(Boolean);
    const raw = await invokeAiChat(cfg, sys, userParts.join('\n\n'), {
      temperature: 0.55,
      maxTokens: 2800,
    });
    return {
      task: 'polish',
      content: stripOuterMarkdownFence(raw),
      model: cfg.model,
    };
  }

  if (input.task === 'format') {
    const source = text || fullText;
    if (!source) throw new Error('正文为空，无需整理排版');
    if (source.length > 12000) {
      throw new Error('待整理正文超过 12,000 字，为确保代码块与图片占位符完整保护不被截断，请分批选中段落整理');
    }
    const { masked, tokens } = protectMarkdownTokens(source);
    const sys = [
      '你是严谨的 Markdown 排版整理助手。',
      '任务：仅优化段落空行、标题层级、列表结构、中文标点与中英文排版美观度，尽量不改写原意。',
      '【铁律】文本中形如 [[SY_TOKEN_0]]、[[SY_TOKEN_1]] 的占位符代表被保护的代码块、图片与链接，必须原样保留其精确拼写、编号与数量，严禁删除、修改、翻译或拆散任何占位符！',
      '直接输出整理后的 Markdown 全文，不要包裹在额外代码块中，不要附加解释。',
    ].join('\n');
    const userParts = [
      extra ? `【补充排版要求】${extra}` : '',
      `【待整理正文】\n${masked}`,
    ].filter(Boolean);
    const raw = await invokeAiChat(cfg, sys, userParts.join('\n\n'), {
      temperature: 0.2,
      maxTokens: 4096,
    });
    const cleaned = stripOuterMarkdownFence(raw);
    const { restored, protectedTotal, missingCount } = restoreMarkdownTokens(cleaned, tokens);
    return {
      task: 'format',
      content: restored,
      protectedTotal,
      missingCount,
      model: cfg.model,
    };
  }

  // meta: 提要摘签
  const body = (fullText || text).slice(0, 6000);
  if (!title && !body) throw new Error('请先输入标题或正文内容，再生成提要与标签');
  const existing = (input.existingTags || []).slice(0, 40);
  const sys = [
    '你是博客编目助手。请根据文章标题和正文生成：',
    '1. excerpt：一段 60～120 字的凝练中文摘要，温和自然，适合展示在文章列表卡片上；',
    '2. tags：3～5 个简洁中文或英文标签数组。若站点已有合适标签，请优先复用已有标签以减少重复。',
    '严格只输出合法 JSON 对象，格式为 {"excerpt":"...","tags":["标签1","标签2"]}，不要输出 Markdown 代码块或任何额外说明。',
  ].join('\n');
  const userParts = [
    title ? `【文章标题】${title}` : '',
    existing.length > 0 ? `【站点已有常用标签】${existing.join('、')}` : '',
    `【文章正文】\n${body}`,
  ].filter(Boolean);

  const raw = await invokeAiChat(cfg, sys, userParts.join('\n\n'), {
    temperature: 0.4,
    maxTokens: 1200,
  });

  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  let excerpt = '';
  let tags: string[] = [];
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as { excerpt?: unknown; tags?: unknown };
      if (typeof parsed.excerpt === 'string') excerpt = parsed.excerpt.trim().slice(0, 220);
      if (Array.isArray(parsed.tags)) {
        tags = parsed.tags
          .map((t) => String(t || '').trim().replace(/^#/, ''))
          .filter((t) => t.length > 0 && t.length <= 20)
          .slice(0, 6);
      }
    } catch {
      // 回退解析
    }
  }
  if (!excerpt) {
    excerpt = raw.replace(/```json|```/gi, '').trim().slice(0, 160);
  }
  return {
    task: 'meta',
    excerpt,
    tags,
    model: cfg.model,
  };
}
