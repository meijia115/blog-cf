/**
 * 系统设置与存储中心交互脚本（纯 ES Module，复用 dialog / storage-browser / sortable-table）
 */
import { apiJson, escapeHtml } from '../components/http.js';
import { showToast, syConfirm } from '../components/dialog.js';
import { openStorageBrowser } from '../components/storage-browser.js';
import { initSortableTable } from '../components/sortable-table.js';

const S3_PRESETS = {
  r2: {
    endpoint: 'https://<account_id>.r2.cloudflarestorage.com',
    region: 'auto',
    pathStyle: true,
    hint: 'Cloudflare R2：Region 填 auto，勾选 Path-Style；强烈建议绑定自定义公开域名，切勿填 *.r2.dev。',
  },
  oss: {
    endpoint: 'https://oss-cn-hangzhou.aliyuncs.com',
    region: 'oss-cn-hangzhou',
    pathStyle: false,
    hint: '阿里云 OSS：Endpoint 填对应地域外网节点，建议取消勾选 Path-Style（使用虚拟主机风格）。',
  },
  cos: {
    endpoint: 'https://cos.ap-shanghai.myqcloud.com',
    region: 'ap-shanghai',
    pathStyle: false,
    hint: '腾讯云 COS：Bucket 名称需包含 APPID 后缀（如 bucket-1250000000），建议取消勾选 Path-Style。',
  },
  kodo: {
    endpoint: 'https://s3.cn-east-1.qiniucs.com',
    region: 'cn-east-1',
    pathStyle: true,
    hint: '七牛云 Kodo：使用 S3 兼容域名，自定义访问域名填已备案的外链域名。',
  },
  minio: {
    endpoint: 'https://minio.yourdomain.com',
    region: 'us-east-1',
    pathStyle: true,
    hint: '自建 MinIO：勾选 Path-Style，Region 默认 us-east-1。',
  },
  aws: {
    endpoint: 'https://s3.us-east-1.amazonaws.com',
    region: 'us-east-1',
    pathStyle: false,
    hint: 'AWS S3：填写对应区域 Endpoint 与 Region，按需配置自定义 CDN 域名。',
  },
};

const TYPE_LABELS = {
  r2_native: '内置 R2 绑定',
  s3: 'S3 / R2 直传',
  openlist: 'OpenList 挂载',
};

const BUSINESS_ALLOWED = {
  post: ['s3', 'r2_native'],
  album: ['s3', 'openlist'],
  drive: ['s3', 'openlist'],
  backup: ['r2_native', 's3'],
};

const BUSINESS_LABELS = {
  post: '文章',
  album: '相册',
  drive: '网盘',
  backup: '备份',
};

let state = { storages: [], bindings: {} };

function loadInitialState() {
  const island = document.getElementById('storage-initial-data');
  if (!island) return;
  try {
    const parsed = JSON.parse(island.textContent || '{}');
    state.storages = Array.isArray(parsed.storages) ? parsed.storages : [];
    state.bindings = parsed.bindings && typeof parsed.bindings === 'object' ? parsed.bindings : {};
  } catch {
    state = { storages: [], bindings: {} };
  }
}

async function hydrateStorageFallback() {
  if (state.storages.length > 0) return;
  try {
    const res = await apiJson('/api/admin/storage/list', null, { method: 'GET' });
    if (res.ok && Array.isArray(res.data?.storages)) {
      state.storages = res.data.storages;
      state.bindings = res.data.bindings || state.bindings;
      renderStorageSpaces();
      syncBindingSelects();
    }
  } catch {
    // 忽略兜底拉取异常
  }
}

function collectFormValues(form) {
  const data = {};
  const elements = Array.from(form.elements);
  for (const el of elements) {
    if (!el.name) continue;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      data[el.name] = el.checked ? '1' : '0';
    } else if ('value' in el) {
      data[el.name] = el.value;
    }
  }
  return data;
}

function initSealPreview() {
  const input = document.getElementById('cfg-seal-text');
  const box = document.getElementById('seal-live-preview');
  if (!(input instanceof HTMLInputElement) || !box) return;
  input.addEventListener('input', () => {
    const ch = Array.from(input.value.trim())[0] || '岁';
    box.textContent = ch;
  });
}

function setAiTestBanner(status, message) {
  const el = document.getElementById('ai-test-result');
  if (!el) return;
  if (!message) {
    el.className = 'test-result hidden';
    el.textContent = '';
    return;
  }
  const cls =
    status === 'loading' ? 'is-loading' : status === 'ok' || status === true ? 'is-ok' : 'is-err';
  el.className = `test-result ${cls}`;
  el.textContent = message;
}

function getAiFormPayload() {
  const val = (id) => {
    const el = document.getElementById(id);
    return el && 'value' in el ? String(el.value).trim() : '';
  };
  return {
    provider: val('cfg-ai-provider') || 'gemini',
    base_url: val('cfg-ai-base-url'),
    account_id: val('cfg-ai-account-id'),
    model: val('cfg-ai-model'),
    api_key: val('cfg-ai-key'),
  };
}

function initAiProviderToggle() {
  const select = document.getElementById('cfg-ai-provider');
  const accountGroup = document.getElementById('ai-account-group');
  const baseUrlInput = document.getElementById('cfg-ai-base-url');
  const modelInput = document.getElementById('cfg-ai-model');
  const picker = document.getElementById('ai-model-picker');

  const placeholders = {
    gemini: {
      baseUrl: '留空默认 https://generativelanguage.googleapis.com',
      model: '如：gemini-2.5-flash / gemini-2.5-pro',
    },
    openai: {
      baseUrl: '如：https://api.deepseek.com/v1 或 https://api.openai.com/v1',
      model: '如：deepseek-chat / gpt-4o-mini',
    },
    cloudflare: {
      baseUrl: '留空默认 Cloudflare Workers AI 官方地址',
      model: '如：@cf/meta/llama-3.1-8b-instruct',
    },
    custom: {
      baseUrl: '填写兼容 OpenAI 协议的网关 Base URL（如 https://.../v1）',
      model: '如：gpt-4o-mini / qwen-plus',
    },
  };

  if (select instanceof HTMLSelectElement) {
    const sync = () => {
      if (accountGroup) accountGroup.classList.toggle('hidden', select.value !== 'cloudflare');
      const ph = placeholders[select.value] || placeholders.gemini;
      if (baseUrlInput instanceof HTMLInputElement) baseUrlInput.placeholder = ph.baseUrl;
      if (modelInput instanceof HTMLInputElement) modelInput.placeholder = ph.model;
    };
    select.addEventListener('change', sync);
    sync();
  }

  if (picker instanceof HTMLSelectElement && modelInput instanceof HTMLInputElement) {
    picker.addEventListener('change', () => {
      if (picker.value) {
        modelInput.value = picker.value;
        showToast(`已选用模型：${picker.value}`);
      }
    });
  }
}

function initAiActions() {
  document.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target) return;
    const action = target.getAttribute('data-action');
    if (action !== 'fetch-ai-models' && action !== 'test-ai-conn') return;

    const btn = target instanceof HTMLButtonElement ? target : null;
    const prevHtml = btn ? btn.innerHTML : '';

    if (action === 'fetch-ai-models') {
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="ph ph-spinner" aria-hidden="true"></i> 拉取中...';
      }
      setAiTestBanner('loading', '正在拉取可用模型列表，请稍候...');
      try {
        const res = await apiJson('/api/admin/ai/models', getAiFormPayload());
        if (!res.ok) {
          setAiTestBanner('err', res.error);
          showToast(res.error, 3800);
          return;
        }
        const models = Array.isArray(res.data.models) ? res.data.models : [];
        const picker = document.getElementById('ai-model-picker');
        const modelInput = document.getElementById('cfg-ai-model');
        if (picker instanceof HTMLSelectElement) {
          picker.innerHTML = '';
          const placeholder = document.createElement('option');
          placeholder.value = '';
          placeholder.textContent = `请选择模型（共 ${models.length} 个）`;
          picker.appendChild(placeholder);
          const curVal = modelInput instanceof HTMLInputElement ? modelInput.value.trim() : '';
          for (const item of models) {
            const opt = document.createElement('option');
            opt.value = item.id;
            opt.textContent = item.label && item.label !== item.id ? `${item.id} · ${item.label}` : item.id;
            if (curVal && item.id === curVal) opt.selected = true;
            picker.appendChild(opt);
          }
          picker.classList.remove('hidden');
        }
        const okMsg = `已拉取 ${models.length} 个可用模型，可在下拉框中直接选择`;
        setAiTestBanner('ok', okMsg);
        showToast(okMsg);
      } catch {
        const errMsg = '网络异常，无法拉取模型列表';
        setAiTestBanner('err', errMsg);
        showToast(errMsg, 3600);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = prevHtml;
        }
      }
      return;
    }

    if (action === 'test-ai-conn') {
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="ph ph-spinner" aria-hidden="true"></i> 测试连接中...';
      }
      setAiTestBanner('loading', '正在向模型发送连通性测试，请稍候...');
      try {
        const res = await apiJson('/api/admin/ai/test', getAiFormPayload());
        const msg = res.ok ? res.data.message : res.error;
        setAiTestBanner(res.ok ? 'ok' : 'err', msg);
        showToast(msg, res.ok ? 3200 : 4500);
      } catch {
        const errMsg = '网络异常，AI 连接测试失败';
        setAiTestBanner('err', errMsg);
        showToast(errMsg, 3600);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = prevHtml;
        }
      }
    }
  });
}

function initSettingsForms() {
  const forms = Array.from(document.querySelectorAll('form[data-settings-section]'));
  for (const form of forms) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const section = form.getAttribute('data-settings-section');
      if (!section) return;
      const btn = form.querySelector('button[type="submit"]');
      if (btn instanceof HTMLButtonElement) btn.disabled = true;

      try {
        const res = await apiJson('/api/admin/settings/save', {
          section,
          data: collectFormValues(form),
        });
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        showToast(res.data.message || '设置已保存');

        if (section === 'ai') {
          const keyEl = document.getElementById('cfg-ai-key');
          const clearEl = document.getElementById('cfg-ai-key-clear');
          const badge = document.getElementById('ai-key-badge');
          if (keyEl instanceof HTMLInputElement) keyEl.value = '';
          if (clearEl instanceof HTMLInputElement) clearEl.checked = false;
          if (badge) {
            badge.className = `tag ${res.data.aiKeySet ? 'tag-green' : 'tag-gray'}`;
            badge.textContent = res.data.aiKeySet ? '已加密保存' : '未配置';
          }
        } else if (section === 'security') {
          const secretEl = document.getElementById('cfg-ts-secret');
          const badge = document.getElementById('ts-secret-badge');
          if (secretEl instanceof HTMLInputElement) secretEl.value = '';
          if (badge) {
            badge.className = `tag ${res.data.turnstileSecretSet ? 'tag-green' : 'tag-gray'}`;
            badge.textContent = res.data.turnstileSecretSet ? '已加密保存' : '未配置';
          }
        }
      } catch {
        showToast('网络异常，保存失败');
      } finally {
        if (btn instanceof HTMLButtonElement) btn.disabled = false;
      }
    });
  }
}

function initPasswordForm() {
  const form = document.getElementById('form-password');
  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = collectFormValues(form);
    if (!values.old_password || !values.new_password) {
      showToast('请填写当前密码与新密码');
      return;
    }
    if (values.new_password.length < 6) {
      showToast('新密码至少需要 6 位');
      return;
    }
    if (values.new_password !== values.confirm_password) {
      showToast('两次输入的新密码不一致');
      return;
    }

    const confirmed = await syConfirm(
      '修改印泥密码将立即递增 token_version，所有已登录设备都会被踢下线并需重新登录。确认继续吗？',
      { title: '确认更换印泥密码', okText: '确认修改', danger: true }
    );
    if (!confirmed) return;

    const btn = form.querySelector('button[type="submit"]');
    if (btn instanceof HTMLButtonElement) btn.disabled = true;
    try {
      const res = await apiJson('/api/admin/settings/password', values);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      showToast(res.data.message || '密码已修改，请重新登录', 3200);
      window.setTimeout(() => {
        window.location.assign('/?login=1&redirect=%2Fadmin%2Fsettings%23security');
      }, 900);
    } catch {
      showToast('网络异常，请稍后重试');
    } finally {
      if (btn instanceof HTMLButtonElement) btn.disabled = false;
    }
  });
}

/* ==================== 存储空间列表与 4 大业务绑定 ==================== */

function renderStorageSpaces() {
  const container = document.getElementById('storage-spaces-list');
  if (!container) return;

  const tabBtn = document.querySelector('[data-subtab-target="storage-spaces"]');
  if (tabBtn) {
    tabBtn.innerHTML = `<i class="ph ph-hard-drives" aria-hidden="true"></i> 存储空间管理（${state.storages.length}）`;
  }

  if (state.storages.length === 0) {
    container.innerHTML =
      '<div class="sb-empty">暂无存储空间，点击右上角「新增存储空间」接入 S3 / Cloudflare R2 或 OpenList。</div>';
    return;
  }

  container.innerHTML = state.storages
    .map((st) => {
      const statusHtml =
        st.status === 1
          ? '<span class="tag tag-green">在线</span>'
          : st.status === 0
            ? '<span class="tag tag-gray">已停用</span>'
            : '<span class="tag tag-red">离线</span>';
      const typeLabel = TYPE_LABELS[st.type] || st.type;
      const bindTags = (st.bindings || [])
        .map((b) => `<span class="tag tag-yellow">绑定：${escapeHtml(BUSINESS_LABELS[b] || b)}</span>`)
        .join('');

      let endpointDesc = 'Workers 内置 env.R2 绑定';
      if (st.type === 's3') {
        endpointDesc = `${st.config.endpoint || ''} / Bucket: ${st.config.bucket || ''}${
          st.config.public_url ? ` · 域名: ${st.config.public_url}` : ''
        }`;
      } else if (st.type === 'openlist') {
        endpointDesc = `${st.config.url || ''}${
          st.config.token_set ? ' · Token 已加密' : st.config.username ? ` · 用户 ${st.config.username}` : ''
        }`;
      }

      const canDelete = st.type !== 'r2_native' && (st.bindings || []).length === 0;
      const toggleLabel = st.status === 0 ? '启用' : '停用';

      return `
        <article class="storage-item-card${st.status === 0 ? ' is-disabled' : ''}" data-storage-id="${st.id}">
          <div class="storage-item-info">
            <div class="storage-item-head">
              <h4 class="storage-item-name font-serif">${escapeHtml(st.name)}</h4>
              <span class="path-badge">${escapeHtml(typeLabel)}</span>
              ${statusHtml}
              ${bindTags}
            </div>
            <p class="storage-item-meta font-hand">
              ${escapeHtml(endpointDesc)}${st.root ? ` · 根目录 /${escapeHtml(st.root)}` : ''}
            </p>
            ${st.remark ? `<p class="storage-item-meta font-hand">备注：${escapeHtml(st.remark)}</p>` : ''}
          </div>
          <div class="storage-item-actions">
            <button type="button" class="btn btn-outline btn-sm" data-action="test-storage-row" data-id="${st.id}">
              <i class="ph ph-plugs-connected" aria-hidden="true"></i> 测试连接
            </button>
            <button type="button" class="btn btn-outline btn-sm" data-action="edit-storage" data-id="${st.id}">
              <i class="ph ph-pencil-simple" aria-hidden="true"></i> 编辑
            </button>
            <button type="button" class="btn btn-outline btn-sm" data-action="toggle-storage" data-id="${st.id}">
              ${toggleLabel}
            </button>
            ${
              canDelete
                ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-storage" data-id="${st.id}">删除</button>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');
}

function syncBindingSelects() {
  for (const [biz, allowed] of Object.entries(BUSINESS_ALLOWED)) {
    const sel = document.querySelector(`[data-bind-storage="${biz}"]`);
    if (!(sel instanceof HTMLSelectElement)) continue;
    const currentId = state.bindings[biz]?.storage_id || Number(sel.value || 0);
    const eligible = state.storages.filter((s) => s.status !== 0 && allowed.includes(s.type));

    sel.innerHTML = '<option value="0">-- 暂未绑定 --</option>';
    for (const st of eligible) {
      const opt = document.createElement('option');
      opt.value = String(st.id);
      opt.textContent = `${st.name}（${TYPE_LABELS[st.type] || st.type}）`;
      if (st.id === currentId) opt.selected = true;
      sel.appendChild(opt);
    }
  }
}

/* ==================== 存储空间弹窗 CRUD ==================== */

function setStorageTestBanner(status, message) {
  const el = document.getElementById('st-test-result');
  if (!el) return;
  if (!message) {
    el.className = 'test-result hidden';
    el.textContent = '';
    return;
  }
  const cls =
    status === 'loading' ? 'is-loading' : status === 'ok' || status === true ? 'is-ok' : 'is-err';
  el.className = `test-result ${cls}`;
  el.textContent = message;
}

function syncStorageTypeFields(type) {
  const s3Box = document.getElementById('st-fields-s3');
  const olBox = document.getElementById('st-fields-openlist');
  const r2Box = document.getElementById('st-fields-r2-native');
  if (s3Box) s3Box.classList.toggle('hidden', type !== 's3');
  if (olBox) olBox.classList.toggle('hidden', type !== 'openlist');
  if (r2Box) r2Box.classList.toggle('hidden', type !== 'r2_native');
}

function applyS3Preset(presetKey, overwriteEndpoint = true) {
  const preset = S3_PRESETS[presetKey];
  if (!preset) return;
  const presetInput = document.getElementById('st-s3-preset');
  const hintEl = document.getElementById('st-s3-preset-hint');
  const epEl = document.getElementById('st-s3-endpoint');
  const regionEl = document.getElementById('st-s3-region');
  const psEl = document.getElementById('st-s3-path-style');

  if (presetInput instanceof HTMLInputElement) presetInput.value = presetKey;
  if (hintEl) hintEl.textContent = preset.hint;
  if (epEl instanceof HTMLInputElement && (overwriteEndpoint || !epEl.value.trim())) {
    epEl.placeholder = preset.endpoint;
  }
  if (regionEl instanceof HTMLInputElement && overwriteEndpoint) {
    regionEl.value = preset.region;
  }
  if (psEl instanceof HTMLInputElement && overwriteEndpoint) {
    psEl.checked = preset.pathStyle;
  }

  for (const chip of document.querySelectorAll('[data-action="apply-s3-preset"]')) {
    chip.classList.toggle('active', chip.getAttribute('data-preset') === presetKey);
  }
}

function openStorageModal(storage = null) {
  const modal = document.getElementById('storage-modal');
  const titleEl = document.getElementById('storage-modal-title');
  const form = document.getElementById('storage-form');
  if (!modal || !form) return;

  form.reset();
  setStorageTestBanner(true, '');

  const idEl = document.getElementById('st-id');
  const nameEl = document.getElementById('st-name');
  const typeEl = document.getElementById('st-type');
  const rootEl = document.getElementById('st-root');
  const remarkEl = document.getElementById('st-remark');

  const isEdit = Boolean(storage);
  if (titleEl) titleEl.textContent = isEdit ? `编辑存储空间：${storage.name}` : '新增存储空间';
  if (idEl instanceof HTMLInputElement) idEl.value = isEdit ? String(storage.id) : '0';
  if (nameEl instanceof HTMLInputElement) nameEl.value = isEdit ? storage.name : '';
  if (rootEl instanceof HTMLInputElement) rootEl.value = isEdit ? storage.root || '' : '';
  if (remarkEl instanceof HTMLInputElement) remarkEl.value = isEdit ? storage.remark || '' : '';

  if (typeEl instanceof HTMLSelectElement) {
    const r2Opt = typeEl.querySelector('option[value="r2_native"]');
    if (isEdit && storage.type === 'r2_native') {
      if (r2Opt instanceof HTMLOptionElement) r2Opt.disabled = false;
      typeEl.value = 'r2_native';
      typeEl.disabled = true;
    } else {
      if (r2Opt instanceof HTMLOptionElement) r2Opt.disabled = true;
      typeEl.disabled = false;
      typeEl.value = isEdit ? storage.type : 's3';
    }
    syncStorageTypeFields(typeEl.value);
  }

  const s3Sk = document.getElementById('st-s3-sk');
  const olToken = document.getElementById('st-ol-token');
  const olPass = document.getElementById('st-ol-pass');

  if (isEdit && storage.type === 's3') {
    const cfg = storage.config || {};
    applyS3Preset(String(cfg.preset || 'r2'), false);
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el instanceof HTMLInputElement) el.value = String(v || '');
    };
    setVal('st-s3-endpoint', cfg.endpoint);
    setVal('st-s3-bucket', cfg.bucket);
    setVal('st-s3-region', cfg.region || 'auto');
    setVal('st-s3-public-url', cfg.public_url);
    setVal('st-s3-ak', cfg.access_key);
    const psEl = document.getElementById('st-s3-path-style');
    if (psEl instanceof HTMLInputElement) psEl.checked = cfg.path_style !== false;
    if (s3Sk instanceof HTMLInputElement) {
      s3Sk.placeholder = cfg.secret_key_set
        ? '已加密保存，留空表示保持原密钥不变'
        : '填写 Secret Key';
    }
  } else if (isEdit && storage.type === 'openlist') {
    const cfg = storage.config || {};
    const urlEl = document.getElementById('st-ol-url');
    const userEl = document.getElementById('st-ol-user');
    if (urlEl instanceof HTMLInputElement) urlEl.value = String(cfg.url || '');
    if (userEl instanceof HTMLInputElement) userEl.value = String(cfg.username || '');
    if (olToken instanceof HTMLInputElement) {
      olToken.placeholder = cfg.token_set ? '已加密保存，留空保持不变' : '填写 OpenList 永久令牌';
    }
    if (olPass instanceof HTMLInputElement) {
      olPass.placeholder = cfg.password_set ? '已加密保存，留空保持不变' : '填写登录密码（可选）';
    }
  } else {
    applyS3Preset('r2', true);
    if (s3Sk instanceof HTMLInputElement) s3Sk.placeholder = '填写 Secret Key（AES-256-GCM 加密存储）';
    if (olToken instanceof HTMLInputElement) olToken.placeholder = '在 OpenList 后台 → 设置 → 其他中复制令牌';
    if (olPass instanceof HTMLInputElement) olPass.placeholder = '登录令牌将加密缓存 24 小时';
  }

  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
}

function closeStorageModal() {
  const modal = document.getElementById('storage-modal');
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
}

function buildStorageFormPayload() {
  const val = (id) => {
    const el = document.getElementById(id);
    return el && 'value' in el ? String(el.value).trim() : '';
  };
  const checked = (id) => {
    const el = document.getElementById(id);
    return el instanceof HTMLInputElement ? el.checked : false;
  };

  const type = val('st-type');
  let config = {};
  if (type === 's3') {
    config = {
      preset: val('st-s3-preset') || 'r2',
      endpoint: val('st-s3-endpoint'),
      bucket: val('st-s3-bucket'),
      region: val('st-s3-region') || 'auto',
      public_url: val('st-s3-public-url'),
      access_key: val('st-s3-ak'),
      secret_key: val('st-s3-sk'),
      path_style: checked('st-s3-path-style'),
    };
  } else if (type === 'openlist') {
    config = {
      url: val('st-ol-url'),
      token: val('st-ol-token'),
      username: val('st-ol-user'),
      password: val('st-ol-pass'),
    };
  }

  return {
    id: Number(val('st-id') || 0),
    name: val('st-name'),
    type,
    root: val('st-root'),
    remark: val('st-remark'),
    config,
  };
}

function initStorageCenter() {
  renderStorageSpaces();
  syncBindingSelects();
  hydrateStorageFallback();

  const typeEl = document.getElementById('st-type');
  if (typeEl instanceof HTMLSelectElement) {
    typeEl.addEventListener('change', () => syncStorageTypeFields(typeEl.value));
  }

  const modal = document.getElementById('storage-modal');
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeStorageModal();
    });
  }

  const storageForm = document.getElementById('storage-form');
  if (storageForm) {
    storageForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const saveBtn = document.getElementById('btn-save-storage');
      if (saveBtn instanceof HTMLButtonElement) saveBtn.disabled = true;
      try {
        const res = await apiJson('/api/admin/storage/save', buildStorageFormPayload());
        if (!res.ok) {
          setStorageTestBanner(false, res.error);
          return;
        }
        state.storages = res.data.storages || state.storages;
        state.bindings = res.data.bindings || state.bindings;
        renderStorageSpaces();
        syncBindingSelects();
        closeStorageModal();
        showToast(res.data.message || '存储空间已保存');
      } catch {
        setStorageTestBanner(false, '网络异常，保存失败');
      } finally {
        if (saveBtn instanceof HTMLButtonElement) saveBtn.disabled = false;
      }
    });
  }

  document.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target) return;
    const action = target.getAttribute('data-action');

    if (action === 'reset-nav-labels') {
      const ok = await syConfirm('确认将全部导航菜单名与英文副标题恢复为默认古风称谓？', {
        title: '恢复默认称谓',
        okText: '恢复默认',
      });
      if (!ok) return;
      for (const inp of document.querySelectorAll('#form-basic input[name^="nav_label_"], #form-basic input[name^="nav_sub_"]')) {
        if (inp instanceof HTMLInputElement) inp.value = '';
      }
      showToast('已清空自定义称谓，请点击「保存基础设置」生效');
      return;
    }


    if (action === 'open-storage-modal') {
      openStorageModal(null);
      return;
    }

    if (action === 'close-storage-modal') {
      closeStorageModal();
      return;
    }

    if (action === 'apply-s3-preset') {
      applyS3Preset(target.getAttribute('data-preset') || 'r2', true);
      return;
    }

    if (action === 'test-storage-form') {
      const btn = target;
      if (btn instanceof HTMLButtonElement) btn.disabled = true;
      setStorageTestBanner('loading', '正在发起连接与读写权限检测...');
      try {
        const res = await apiJson('/api/admin/storage/test', buildStorageFormPayload());
        setStorageTestBanner(res.ok, res.ok ? res.data.message : res.error);
      } catch {
        setStorageTestBanner(false, '网络异常，无法完成测试');
      } finally {
        if (btn instanceof HTMLButtonElement) btn.disabled = false;
      }
      return;
    }

    if (action === 'edit-storage') {
      const id = Number(target.getAttribute('data-id') || 0);
      const st = state.storages.find((item) => item.id === id);
      if (st) openStorageModal(st);
      return;
    }

    if (action === 'test-storage-row') {
      const id = Number(target.getAttribute('data-id') || 0);
      if (!id) return;
      if (target instanceof HTMLButtonElement) target.disabled = true;
      showToast('正在检测存储连接...');
      try {
        const res = await apiJson('/api/admin/storage/test', { id });
        showToast(res.ok ? res.data.message : res.error, 3400);
        const st = state.storages.find((item) => item.id === id);
        if (st && st.status !== 0) {
          st.status = res.ok ? 1 : -1;
          renderStorageSpaces();
        }
      } finally {
        if (target instanceof HTMLButtonElement) target.disabled = false;
      }
      return;
    }

    if (action === 'toggle-storage') {
      const id = Number(target.getAttribute('data-id') || 0);
      const res = await apiJson('/api/admin/storage/toggle', { id });
      if (!res.ok) {
        showToast(res.error, 3200);
        return;
      }
      state.storages = res.data.storages || state.storages;
      state.bindings = res.data.bindings || state.bindings;
      renderStorageSpaces();
      syncBindingSelects();
      showToast(res.data.message || '状态已更新');
      return;
    }

    if (action === 'delete-storage') {
      const id = Number(target.getAttribute('data-id') || 0);
      const st = state.storages.find((item) => item.id === id);
      if (!st) return;
      const ok = await syConfirm(
        `确定要删除存储空间「${st.name}」吗？\n仅移除博客中的连接配置，不会删除远端桶内已有文件。`,
        { title: '删除存储空间', okText: '确认删除', danger: true }
      );
      if (!ok) return;
      const res = await apiJson('/api/admin/storage/delete', { id });
      if (!res.ok) {
        showToast(res.error, 3200);
        return;
      }
      state.storages = res.data.storages || state.storages;
      state.bindings = res.data.bindings || state.bindings;
      renderStorageSpaces();
      syncBindingSelects();
      showToast('存储空间已删除');
      return;
    }

    if (action === 'browse-binding-dir') {
      const biz = target.getAttribute('data-business') || '';
      const sel = document.querySelector(`[data-bind-storage="${biz}"]`);
      const rootInput = document.querySelector(`[data-bind-root="${biz}"]`);
      const storageId = sel instanceof HTMLSelectElement ? Number(sel.value || 0) : 0;
      if (!storageId) {
        showToast('请先为该业务选择存储空间，再浏览目录');
        return;
      }
      const st = state.storages.find((item) => item.id === storageId);
      const chosen = await openStorageBrowser({
        storageId,
        storageName: st ? st.name : '存储空间',
        initialDir: rootInput instanceof HTMLInputElement ? rootInput.value.trim() : '',
        title: `选择「${BUSINESS_LABELS[biz] || biz}」存放目录`,
      });
      if (chosen !== null && rootInput instanceof HTMLInputElement) {
        rootInput.value = chosen;
        showToast(`已选定目录：/${chosen || ''}`);
      }
      return;
    }

    if (action === 'save-binding') {
      const biz = target.getAttribute('data-business') || '';
      const sel = document.querySelector(`[data-bind-storage="${biz}"]`);
      const rootInput = document.querySelector(`[data-bind-root="${biz}"]`);
      const storageId = sel instanceof HTMLSelectElement ? Number(sel.value || 0) : 0;
      const root = rootInput instanceof HTMLInputElement ? rootInput.value.trim() : '';

      if (target instanceof HTMLButtonElement) target.disabled = true;
      try {
        const res = await apiJson('/api/admin/storage/bind', {
          business: biz,
          storage_id: storageId,
          root,
        });
        if (!res.ok) {
          showToast(res.error, 3600);
          return;
        }
        state.storages = res.data.storages || state.storages;
        state.bindings = res.data.bindings || state.bindings;
        renderStorageSpaces();
        syncBindingSelects();
        showToast(res.data.message || '绑定已保存');
      } finally {
        if (target instanceof HTMLButtonElement) target.disabled = false;
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('.sy-dialog-overlay.is-open')) {
      closeStorageModal();
    }
  });
}

loadInitialState();
initSealPreview();
initAiProviderToggle();
initAiActions();
initSettingsForms();
initPasswordForm();
initStorageCenter();
initSortableTable('#backup-records-table');
