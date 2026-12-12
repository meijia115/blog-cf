/**
 * 轻量请求封装：自动携带同源 Cookie 与 <meta name="csrf-token"> 请求头
 */

export function getCsrfToken() {
  const meta = document.querySelector('meta[name="csrf-token"]');
  return meta ? (meta.getAttribute('content') || '').trim() : '';
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function apiJson(url, payload, options = {}) {
  const method = options.method || (payload !== undefined ? 'POST' : 'GET');
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');

  if (method !== 'GET' && method !== 'HEAD') {
    const token = getCsrfToken();
    if (token) headers.set('X-CSRF-Token', token);
  }

  let body;
  if (payload !== undefined && method !== 'GET' && method !== 'HEAD') {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(payload);
  }

  const resp = await fetch(url, {
    method,
    headers,
    body,
    credentials: 'same-origin',
    signal: options.signal,
  });

  let data = {};
  try {
    data = await resp.json();
  } catch {
    data = { ok: false, error: `服务端返回异常（HTTP ${resp.status}）` };
  }

  const ok = resp.ok && data.ok !== false;
  return {
    ok,
    status: resp.status,
    data,
    error: ok ? '' : data.error || data.message || `请求失败（HTTP ${resp.status}）`,
  };
}
