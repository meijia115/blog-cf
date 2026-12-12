/**
 * 沉浸式 Markdown 文章编辑器 & AI 写作助手抽屉脚本
 * 强制复用阶段 2 的 md-toolbar.js / dialog.js / http.js，零内联事件
 */
import { apiJson, escapeHtml, getCsrfToken } from '../components/http.js';
import { showToast, syConfirm } from '../components/dialog.js';
import { initMdToolbar } from '../components/md-toolbar.js';

function loadInitialData() {
  const el = document.getElementById('post-editor-initial-data');
  if (!el) return { postId: 0, aiReady: false, attachments: [] };
  try {
    return JSON.parse(el.textContent || '{}');
  } catch {
    return { postId: 0, aiReady: false, attachments: [] };
  }
}

function countWords(text) {
  const plain = (text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~\-|]/g, ' ');
  const cjk = (plain.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latin = (plain.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[a-zA-Z0-9]+/g) || []).length;
  const words = cjk + latin;
  const minutes = Math.max(1, Math.ceil(words / 300));
  return { words, minutes };
}

function formatNowForInput(timeZone) {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const map = {};
    for (const part of parts) {
      if (part.type !== 'literal') map[part.type] = part.value;
    }
    if (map.year && map.month && map.day && map.hour && map.minute) {
      return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
    }
  } catch {
    // 无效时区回退到浏览器本地时间
  }
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function initPostEditor() {
  const init = loadInitialData();
  const state = {
    postId: Number(init.postId || 0),
    status: init.postStatus === 'published' ? 'published' : 'draft',
    siteTimezone: String(init.siteTimezone || 'Asia/Shanghai'),
    passwordSet: Boolean(init.passwordSet),
    aiReady: Boolean(init.aiReady),
    attachments: Array.isArray(init.attachments) ? init.attachments : [],
    pendingAttachmentIds: [],
    dirty: false,
    saving: false,
    viewMode: 'write', // 'write' | 'split' | 'preview'
    focusMode: false,
    aiTask: 'write',
    aiOpts: {
      writeMode: 'outline',
      polishScope: 'selection',
      polishStyle: 'natural',
    },
    aiTargetRange: null, // { start, end, replaceMode: 'range' | 'insert' | 'full' }
    lastAiUndo: null, // { content, selStart, selEnd }
  };

  const titleEl = document.getElementById('post-title');
  const contentEl = document.getElementById('post-content');
  const catEl = document.getElementById('post-category');
  const visEl = document.getElementById('post-visibility');
  const pwdGroupEl = document.getElementById('post-password-group');
  const pwdEl = document.getElementById('post-password');
  const pubAtEl = document.getElementById('post-published-at');
  const pinnedEl = document.getElementById('post-is-pinned');
  const weatherEl = document.getElementById('post-weather');
  const moodEl = document.getElementById('post-mood');
  const tagsEl = document.getElementById('post-tags');
  const excerptEl = document.getElementById('post-excerpt');
  const fileInput = document.getElementById('editor-file-input');
  const workspace = document.getElementById('editor-workspace');
  const previewPane = document.getElementById('editor-preview-pane');
  const previewBody = document.getElementById('editor-preview-body');
  const dropOverlay = document.getElementById('editor-drop-overlay');
  const autosavePill = document.getElementById('autosave-pill');
  const autosaveText = document.getElementById('autosave-text');
  const wordStatEl = document.getElementById('editor-word-stat');
  const viewLinkEl = document.getElementById('editor-view-link');

  if (!(titleEl instanceof HTMLInputElement) || !(contentEl instanceof HTMLTextAreaElement)) {
    return;
  }

  /* ==================== 1. 状态呼吸灯与字数统计 ==================== */
  const setAutosaveStatus = (mode, text) => {
    if (autosavePill) {
      autosavePill.classList.remove('is-dirty', 'is-saving', 'is-error');
      if (mode === 'dirty') autosavePill.classList.add('is-dirty');
      else if (mode === 'saving') autosavePill.classList.add('is-saving');
      else if (mode === 'error') autosavePill.classList.add('is-error');
    }
    if (autosaveText) autosaveText.textContent = text;
  };

  const syncWordStat = () => {
    const { words, minutes } = countWords(contentEl.value);
    if (wordStatEl) wordStatEl.textContent = `${words} 字 · 约 ${minutes} 分钟`;
  };

  const syncCapsuleSummaries = () => {
    const capCat = document.getElementById('cap-label-cat');
    const capStamp = document.getElementById('cap-label-stamp');
    const capTags = document.getElementById('cap-label-tags');
    const capAtt = document.getElementById('cap-label-att');

    if (capCat && catEl instanceof HTMLSelectElement && visEl instanceof HTMLSelectElement) {
      const catText = catEl.value !== '0' ? catEl.options[catEl.selectedIndex]?.text || '未分类' : '未分类';
      const visText = visEl.value === 'password' ? '加密' : visEl.value === 'private' ? '私有' : '公开';
      capCat.textContent = `${catText} · ${visText}`;
    }
    if (capStamp && weatherEl instanceof HTMLInputElement && moodEl instanceof HTMLInputElement) {
      const parts = [weatherEl.value.trim(), moodEl.value.trim()].filter(Boolean);
      capStamp.textContent = parts.length > 0 ? `印章：${parts.join(' / ')}` : '天气与心情印章';
    }
    if (capTags && tagsEl instanceof HTMLInputElement) {
      const cnt = tagsEl.value
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean).length;
      capTags.textContent = cnt > 0 ? `摘要与标签（${cnt}）` : '摘要与标签';
    }
    if (capAtt) {
      capAtt.textContent = `附件清单（${state.attachments.length}）`;
    }
  };

  /* ==================== 2. 本机暂存防丢 & 恢复横幅 ==================== */
  const draftStorageKey = () => `sy_blog_draft_v1_${state.postId || 'new'}`;

  const saveLocalBackup = () => {
    try {
      const payload = {
        title: titleEl.value,
        content: contentEl.value,
        excerpt: excerptEl instanceof HTMLTextAreaElement ? excerptEl.value : '',
        tags: tagsEl instanceof HTMLInputElement ? tagsEl.value : '',
        weather: weatherEl instanceof HTMLInputElement ? weatherEl.value : '',
        mood: moodEl instanceof HTMLInputElement ? moodEl.value : '',
        savedAt: Date.now(),
      };
      window.localStorage.setItem(draftStorageKey(), JSON.stringify(payload));
    } catch {
      // 忽略无痕模式或配额限制
    }
  };

  const clearLocalBackup = () => {
    try {
      window.localStorage.removeItem(draftStorageKey());
    } catch {
      // ignore
    }
  };

  let pendingLocalDraft = null;
  const checkLocalBackup = () => {
    const banner = document.getElementById('draft-recovery-banner');
    const msgEl = document.getElementById('draft-recovery-msg');
    if (!banner) return;
    try {
      const raw = window.localStorage.getItem(draftStorageKey());
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      const hasDiff =
        (parsed.title || '') !== titleEl.value || (parsed.content || '') !== contentEl.value;
      const hasText = Boolean((parsed.title || '').trim() || (parsed.content || '').trim());
      if (!hasDiff || !hasText) return;
      pendingLocalDraft = parsed;
      const dt = parsed.savedAt ? new Date(parsed.savedAt).toLocaleString('zh-CN') : '稍早';
      if (msgEl) {
        msgEl.textContent = `检测到本机于 ${dt} 暂存的未提交草稿（约 ${countWords(parsed.content || '').words} 字），是否立即恢复？`;
      }
      banner.classList.remove('hidden');
    } catch {
      // ignore
    }
  };

  /* ==================== 3. 附件清单渲染与直传/兜底上传 ==================== */
  const renderEditorAttachments = () => {
    const listEl = document.getElementById('editor-attachments-list');
    syncCapsuleSummaries();
    if (!listEl) return;
    if (state.attachments.length === 0) {
      listEl.innerHTML = '<div class="field-hint font-hand">尚未上传附件。</div>';
      return;
    }
    listEl.innerHTML = state.attachments
      .map((att) => {
        const md = att.is_image ? `![${att.name}](${att.url})` : `[${att.name}](${att.url})`;
        const thumb = att.is_image
          ? `<img class="editor-att-thumb" src="${escapeHtml(att.url)}" alt="${escapeHtml(att.name)}" loading="lazy">`
          : '<div class="editor-att-icon"><i class="ph ph-file-text" aria-hidden="true"></i></div>';
        return `
          <div class="editor-att-item" data-att-id="${att.id}">
            ${thumb}
            <div class="editor-att-meta">
              <div class="editor-att-name font-serif" title="${escapeHtml(att.name)}">${escapeHtml(att.name)}</div>
              <div class="editor-att-size font-hand">${escapeHtml(att.size_text || '')}</div>
            </div>
            <div class="editor-att-ops">
              <button type="button" class="btn btn-outline btn-xs" data-action="insert-att" data-md="${escapeHtml(md)}" title="插入正文">
                插入
              </button>
              <button type="button" class="btn btn-danger btn-xs" data-action="remove-att" data-id="${att.id}" title="删除附件">
                删
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  };

  async function uploadSingleFile(file) {
    if (!file || file.size <= 0) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast(`「${file.name}」超过 15 MB 上限，请压缩后再试`);
      return;
    }

    const token = `uploading-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const placeholder = `![上传中：${file.name}](${token})`;
    mdToolbar.insertText(`\n${placeholder}\n`);

    const replacePlaceholder = (replacement) => {
      const idx = contentEl.value.indexOf(placeholder);
      if (idx !== -1) {
        contentEl.value =
          contentEl.value.slice(0, idx) +
          replacement +
          contentEl.value.slice(idx + placeholder.length);
        contentEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };

    try {
      const presign = await apiJson('/api/admin/posts/attachments/presign', {
        name: file.name || 'screenshot.png',
        size: file.size,
        mime: file.type || 'application/octet-stream',
      });
      if (!presign.ok) {
        replacePlaceholder('');
        showToast(presign.error, 3600);
        return;
      }

      let attachment = null;
      const mime = file.type || 'application/octet-stream';

      // 若绑定了 S3 空间，先尝试浏览器直传 PUT；如遇 CORS 拦截自动回退至 Worker 上传
      if (presign.data.mode === 's3' && presign.data.put_url) {
        try {
          const putResp = await fetch(presign.data.put_url, {
            method: 'PUT',
            body: file,
            headers: { 'Content-Type': mime },
          });
          if (putResp.ok) {
            const conf = await apiJson('/api/admin/posts/attachments/confirm', {
              post_id: state.postId,
              storage_id: presign.data.storage_id,
              path: presign.data.path,
              name: file.name || 'screenshot.png',
              size: file.size,
              mime,
            });
            if (conf.ok) attachment = conf.data.attachment;
          }
        } catch {
          // 浏览器直传 CORS 受限时静默走下方 Worker 兜底上传
        }
      }

      if (!attachment) {
        const fd = new FormData();
        fd.append('file', file, file.name || 'screenshot.png');
        fd.append('post_id', String(state.postId));
        const upResp = await fetch('/api/admin/posts/attachments/upload', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'X-CSRF-Token': getCsrfToken() },
          body: fd,
        });
        const upData = await upResp.json().catch(() => ({}));
        if (!upResp.ok || !upData.ok) {
          replacePlaceholder('');
          showToast(upData.error || '文件上传失败', 3600);
          return;
        }
        attachment = upData.attachment;
      }

      const finalMd = attachment.is_image
        ? `![${attachment.name}](${attachment.url})`
        : `[${attachment.name}](${attachment.url})`;
      replacePlaceholder(finalMd);

      state.attachments.unshift(attachment);
      if (state.postId === 0) {
        state.pendingAttachmentIds.push(attachment.id);
      }
      renderEditorAttachments();
      showToast(`已上传：${attachment.name}`);
    } catch {
      replacePlaceholder('');
      showToast('上传失败，请检查网络连接');
    }
  }

  async function handleFilesUpload(fileList) {
    const files = Array.from(fileList || []);
    for (const f of files) {
      await uploadSingleFile(f);
    }
  }

  /* ==================== 4. 实时分栏预览 ==================== */
  let previewTimer = null;
  async function refreshPreview() {
    if (!previewBody || state.viewMode === 'write') return;
    try {
      const res = await apiJson('/api/admin/posts/preview', { content: contentEl.value });
      if (res.ok) {
        previewBody.innerHTML = res.data.html || '<p class="field-hint font-hand">暂无内容</p>';
        // 编辑器预览中立即展示图片，不阻塞骨架态
        for (const st of previewBody.querySelectorAll('.sy-img-stage')) {
          st.classList.remove('is-loading');
          st.classList.add('is-loaded');
        }
      }
    } catch {
      // ignore preview error
    }
  }

  function schedulePreview() {
    if (state.viewMode === 'write') return;
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(refreshPreview, 280);
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    if (workspace) {
      workspace.classList.toggle('is-split', mode === 'split');
      workspace.classList.toggle('is-preview', mode === 'preview');
    }
    if (previewPane) {
      previewPane.classList.toggle('hidden', mode === 'write');
    }
    const splitBtn = document.querySelector('#editor-md-toolbar [data-md-cmd="split"]');
    const prevBtn = document.querySelector('#editor-md-toolbar [data-md-cmd="preview"]');
    if (splitBtn) splitBtn.classList.toggle('is-active', mode === 'split');
    if (prevBtn) prevBtn.classList.toggle('is-active', mode === 'preview');
    if (mode !== 'write') refreshPreview();
  }

  function toggleFocusMode(forceState) {
    state.focusMode = typeof forceState === 'boolean' ? forceState : !state.focusMode;
    document.body.classList.toggle('editor-focus-mode', state.focusMode);
    const btn = document.querySelector('#editor-md-toolbar [data-md-cmd="focus"]');
    if (btn) btn.classList.toggle('is-active', state.focusMode);
    showToast(state.focusMode ? '已进入全屏专注模式（按 Esc 退出）' : '已退出专注模式', 1600);
  }

  /* ==================== 5. 复用阶段 2 的 MdToolbar ==================== */
  const mdToolbar = initMdToolbar({
    textarea: contentEl,
    toolbar: '#editor-md-toolbar',
    autoRender: true,
    extraRightButtons: [
      {
        cmd: 'upload',
        title: '上传图片或文件到云存储',
        html: '<i class="ph ph-upload-simple" aria-hidden="true"></i> 上传',
      },
      {
        cmd: 'split',
        title: '左右分栏实时预览',
        html: '<i class="ph ph-columns" aria-hidden="true"></i> 分栏',
      },
      {
        cmd: 'preview',
        title: '全文排版预览',
        html: '<i class="ph ph-eye" aria-hidden="true"></i> 预览',
      },
      {
        cmd: 'focus',
        title: '全屏专注写作模式',
        html: '<i class="ph ph-corners-out" aria-hidden="true"></i> 专注',
      },
      {
        cmd: 'ai',
        title: '打开右侧 AI 写作助手',
        className: 'is-ai-btn',
        html: '<i class="ph ph-sparkle" aria-hidden="true"></i> AI 助手',
      },
    ],
    hooks: {
      image: () => {
        if (fileInput instanceof HTMLInputElement) fileInput.click();
      },
      upload: () => {
        if (fileInput instanceof HTMLInputElement) fileInput.click();
      },
      split: () => setViewMode(state.viewMode === 'split' ? 'write' : 'split'),
      preview: () => setViewMode(state.viewMode === 'preview' ? 'write' : 'preview'),
      focus: () => toggleFocusMode(),
      ai: () => toggleAiDrawer(true),
      onSave: () => {
        savePost(state.status === 'published' ? 'published' : 'draft', false);
      },
    },
  });

  /* ==================== 6. 保存与自动保存心跳 ==================== */
  async function savePost(status, isAutosave = false) {
    if (state.saving) return;
    const title = titleEl.value.trim();
    if (!isAutosave && !title) {
      showToast('请先填写文章标题');
      titleEl.focus();
      return;
    }

    const visibility = visEl instanceof HTMLSelectElement ? visEl.value : 'public';
    const password = pwdEl instanceof HTMLInputElement ? pwdEl.value.trim() : '';
    if (!isAutosave && visibility === 'password' && !password && !state.passwordSet) {
      showToast('密码保护文章请先设置访问口令');
      openCapsulePanel('meta-panel-basic');
      if (pwdEl instanceof HTMLInputElement) pwdEl.focus();
      return;
    }

    state.saving = true;
    setAutosaveStatus('saving', isAutosave ? '正在自动暂存...' : '正在保存...');

    try {
      const res = await apiJson('/api/admin/posts/save', {
        id: state.postId,
        title,
        content: contentEl.value,
        category_id: catEl instanceof HTMLSelectElement ? Number(catEl.value || 0) || null : null,
        status,
        visibility,
        password,
        is_pinned: pinnedEl instanceof HTMLInputElement ? pinnedEl.checked : false,
        weather: weatherEl instanceof HTMLInputElement ? weatherEl.value.trim() : '',
        mood: moodEl instanceof HTMLInputElement ? moodEl.value.trim() : '',
        tags: tagsEl instanceof HTMLInputElement ? tagsEl.value.trim() : '',
        excerpt: excerptEl instanceof HTMLTextAreaElement ? excerptEl.value.trim() : '',
        published_at_local: pubAtEl instanceof HTMLInputElement ? pubAtEl.value : '',
        is_autosave: isAutosave,
        attachment_ids: state.pendingAttachmentIds,
      });

      if (!res.ok) {
        setAutosaveStatus('error', isAutosave ? '自动暂存未成功' : '保存失败');
        if (!isAutosave) showToast(res.error, 3400);
        return;
      }

      const wasNew = state.postId === 0;
      state.postId = Number(res.data.id || state.postId);
      state.passwordSet = Boolean(res.data.password_set);
      state.pendingAttachmentIds = [];
      state.dirty = false;
      clearLocalBackup();

      if (pwdEl instanceof HTMLInputElement) {
        pwdEl.value = '';
        if (state.passwordSet) pwdEl.placeholder = '已加密保存，留空则不修改';
      }

      if (wasNew && state.postId > 0) {
        const nextUrl = `/admin/post-edit?id=${state.postId}`;
        window.history.replaceState(null, '', nextUrl);
      }
      if (viewLinkEl instanceof HTMLAnchorElement && state.postId > 0) {
        viewLinkEl.href = `/post/${state.postId}`;
        viewLinkEl.classList.remove('hidden');
      }
      state.status = status === 'published' ? 'published' : 'draft';
      const pubBtn = document.getElementById('btn-publish-post');
      if (pubBtn) {
        pubBtn.innerHTML =
          state.status === 'published'
            ? '<i class="ph ph-paper-plane-tilt" aria-hidden="true"></i> 更新文章'
            : '<i class="ph ph-paper-plane-tilt" aria-hidden="true"></i> 发布文章';
      }
      const schedBanner = document.getElementById('scheduled-publish-banner');
      if (schedBanner) {
        const nowStr = formatNowForInput(state.siteTimezone);
        const curVal = pubAtEl instanceof HTMLInputElement ? pubAtEl.value : '';
        const stillScheduled = state.status === 'published' && curVal > nowStr;
        schedBanner.classList.toggle('hidden', !stillScheduled);
      }

      const timeStr = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      setAutosaveStatus('saved', `${isAutosave ? '自动保存于' : '已保存于'} ${timeStr}`);
      if (!isAutosave) showToast(res.data.message || '已保存');
    } catch {
      setAutosaveStatus('error', '网络异常，已保留本机暂存');
      if (!isAutosave) showToast('网络异常，请稍后重试');
    } finally {
      state.saving = false;
    }
  }

  let localBackupTimer = null;
  let cloudAutosaveTimer = null;
  const markDirty = () => {
    state.dirty = true;
    syncWordStat();
    syncCapsuleSummaries();
    setAutosaveStatus('dirty', '有未保存更改（本机实时守护）');
    schedulePreview();

    window.clearTimeout(localBackupTimer);
    localBackupTimer = window.setTimeout(saveLocalBackup, 600);

    // 新稿或草稿状态每 15 秒静默自动保存到云端草稿（避免误覆盖已发布文章）
    if (state.status !== 'published') {
      window.clearTimeout(cloudAutosaveTimer);
      cloudAutosaveTimer = window.setTimeout(() => {
        if (state.dirty && (titleEl.value.trim() || contentEl.value.trim().length > 10)) {
          savePost('draft', true);
        }
      }, 15_000);
    }
  };

  /* ==================== 7. AI 写作助手右侧抽屉 ==================== */
  const aiDrawer = document.getElementById('ai-drawer');
  const aiBackdrop = document.getElementById('ai-drawer-backdrop');
  const aiStatusBox = document.getElementById('ai-status-box');
  const aiDiffPanel = document.getElementById('ai-diff-panel');
  const aiMetaPanel = document.getElementById('ai-meta-panel');
  const aiOriginalBlock = document.getElementById('ai-original-block');
  const aiOriginalPreview = document.getElementById('ai-original-preview');
  const aiSuggestionText = document.getElementById('ai-suggestion-text');
  const aiInstructionEl = document.getElementById('ai-instruction');
  const aiUndoBtn = document.getElementById('btn-ai-undo');

  function toggleAiDrawer(open) {
    if (!aiDrawer || !aiBackdrop) return;
    const willOpen = typeof open === 'boolean' ? open : !aiDrawer.classList.contains('is-open');
    aiDrawer.classList.toggle('is-open', willOpen);
    aiBackdrop.classList.toggle('is-open', willOpen);
  }

  function setAiStatus(kind, msg) {
    if (!aiStatusBox) return;
    if (!msg) {
      aiStatusBox.className = 'ai-status-box hidden';
      aiStatusBox.textContent = '';
      return;
    }
    aiStatusBox.className = `ai-status-box ${kind === 'err' ? 'is-err' : kind === 'ok' ? 'is-ok' : ''}`;
    aiStatusBox.textContent = msg;
  }

  function getParagraphRange(value, cursorPos) {
    let start = value.lastIndexOf('\n\n', Math.max(0, cursorPos - 1));
    start = start === -1 ? 0 : start + 2;
    let end = value.indexOf('\n\n', cursorPos);
    if (end === -1) end = value.length;
    return { start, end };
  }

  async function runAiTask() {
    const runBtn = document.getElementById('btn-ai-run');
    const task = state.aiTask;
    const selStart = contentEl.selectionStart;
    const selEnd = contentEl.selectionEnd;
    const selectedText = contentEl.value.slice(selStart, selEnd);
    const fullText = contentEl.value;
    const instruction = aiInstructionEl instanceof HTMLInputElement ? aiInstructionEl.value.trim() : '';

    let text = '';
    if (task === 'write') {
      text = selectedText || '';
      state.aiTargetRange = selectedText
        ? { start: selStart, end: selEnd, replaceMode: state.aiOpts.writeMode === 'expand' ? 'range' : 'insertAfter' }
        : { start: selEnd, end: selEnd, replaceMode: 'insert' };
    } else if (task === 'polish') {
      if (state.aiOpts.polishScope === 'selection') {
        if (!selectedText.trim()) {
          setAiStatus('err', '当前为「划词选区」模式，请先在正文框中选中一段文字，或切换为「当前段落 / 全文润色」。');
          return;
        }
        text = selectedText;
        state.aiTargetRange = { start: selStart, end: selEnd, replaceMode: 'range' };
      } else if (state.aiOpts.polishScope === 'paragraph') {
        const para = getParagraphRange(fullText, selStart);
        text = fullText.slice(para.start, para.end);
        if (!text.trim()) {
          setAiStatus('err', '光标所在段落为空，请把光标移到有文字的段落中。');
          return;
        }
        state.aiTargetRange = { start: para.start, end: para.end, replaceMode: 'range' };
      } else {
        if (!fullText.trim()) {
          setAiStatus('err', '正文为空，请先写一些内容再润色。');
          return;
        }
        text = fullText;
        state.aiTargetRange = { start: 0, end: fullText.length, replaceMode: 'full' };
      }
    } else if (task === 'format') {
      if (!fullText.trim()) {
        setAiStatus('err', '正文为空，无需整理排版。');
        return;
      }
      text = fullText;
      state.aiTargetRange = { start: 0, end: fullText.length, replaceMode: 'full' };
    }

    if (runBtn instanceof HTMLButtonElement) runBtn.disabled = true;
    if (aiDiffPanel) aiDiffPanel.classList.add('hidden');
    if (aiMetaPanel) aiMetaPanel.classList.add('hidden');
    setAiStatus('info', '正在请求 AI 模型构思，请稍候...');

    try {
      const res = await apiJson('/api/admin/ai/assist', {
        task,
        title: titleEl.value.trim(),
        text,
        fullText,
        mode: state.aiOpts.writeMode,
        scope: state.aiOpts.polishScope,
        style: state.aiOpts.polishStyle,
        instruction,
      });

      if (!res.ok) {
        setAiStatus('err', res.error);
        return;
      }

      const result = res.data.result || {};
      if (task === 'meta') {
        const metaEx = document.getElementById('ai-meta-excerpt');
        const metaTags = document.getElementById('ai-meta-tags');
        if (metaEx instanceof HTMLTextAreaElement) metaEx.value = result.excerpt || '';
        if (metaTags instanceof HTMLInputElement) {
          metaTags.value = Array.isArray(result.tags) ? result.tags.join(', ') : '';
        }
        if (aiMetaPanel) aiMetaPanel.classList.remove('hidden');
        setAiStatus('ok', `已由 ${result.model || 'AI'} 生成提要与推荐标签，可直接微调并填入。`);
      } else {
        if (aiOriginalBlock && aiOriginalPreview) {
          if (text.trim()) {
            aiOriginalPreview.textContent = text;
            aiOriginalBlock.classList.remove('hidden');
          } else {
            aiOriginalBlock.classList.add('hidden');
          }
        }
        if (aiSuggestionText instanceof HTMLTextAreaElement) {
          aiSuggestionText.value = result.content || '';
        }
        if (aiDiffPanel) aiDiffPanel.classList.remove('hidden');

        if (task === 'format') {
          const total = Number(result.protectedTotal || 0);
          const missing = Number(result.missingCount || 0);
          const note =
            missing > 0
              ? `排版完成（保护 ${total} 处代码块/图片/链接，检测到 ${missing} 处占位符可能缺失，请核对后再应用）`
              : `排版完成：已严密保护并完整还原 ${total} 处代码块、图片与链接。`;
          setAiStatus(missing > 0 ? 'err' : 'ok', note);
        } else {
          setAiStatus('ok', `已由 ${result.model || 'AI'} 生成建议稿，可先核对或编辑后再应用到正文。`);
        }
      }
    } catch {
      setAiStatus('err', '网络异常，无法连接 AI 写作助手');
    } finally {
      if (runBtn instanceof HTMLButtonElement) runBtn.disabled = false;
    }
  }

  function applyAiSuggestion(forceAppend = false) {
    if (!(aiSuggestionText instanceof HTMLTextAreaElement)) return;
    const suggestion = aiSuggestionText.value;
    if (!suggestion.trim()) return;

    // 保存撤回快照
    state.lastAiUndo = {
      content: contentEl.value,
      selStart: contentEl.selectionStart,
      selEnd: contentEl.selectionEnd,
    };
    if (aiUndoBtn) aiUndoBtn.classList.remove('hidden');

    const cur = contentEl.value;
    const range = state.aiTargetRange;
    if (forceAppend || !range) {
      const sep = cur.trim() ? '\n\n' : '';
      contentEl.value = `${cur}${sep}${suggestion}`;
    } else if (range.replaceMode === 'full') {
      contentEl.value = suggestion;
    } else if (range.replaceMode === 'range') {
      contentEl.value = cur.slice(0, range.start) + suggestion + cur.slice(range.end);
    } else if (range.replaceMode === 'insertAfter') {
      contentEl.value = `${cur.slice(0, range.end)}\n\n${suggestion}${cur.slice(range.end)}`;
    } else {
      const prefix = cur.slice(0, range.start);
      const sep = prefix && !prefix.endsWith('\n') ? '\n\n' : '';
      contentEl.value = `${prefix}${sep}${suggestion}${cur.slice(range.end)}`;
    }

    contentEl.dispatchEvent(new Event('input', { bubbles: true }));
    showToast('已将 AI 建议稿应用到正文，可随时一键撤回');
  }

  /* ==================== 8. 属性胶囊展开与事件绑定 ==================== */
  function openCapsulePanel(panelId) {
    for (const btn of document.querySelectorAll('[data-capsule-toggle]')) {
      const targetId = btn.getAttribute('data-capsule-toggle');
      const panel = targetId ? document.getElementById(targetId) : null;
      const open = targetId === panelId;
      btn.classList.toggle('active', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (panel) panel.classList.toggle('hidden', !open);
    }
  }

  // 监听输入变化
  titleEl.addEventListener('input', markDirty);
  contentEl.addEventListener('input', markDirty);
  for (const el of [catEl, visEl, pubAtEl, pinnedEl, weatherEl, moodEl, tagsEl, excerptEl]) {
    if (el) el.addEventListener('input', markDirty);
    if (el) el.addEventListener('change', markDirty);
  }

  if (visEl instanceof HTMLSelectElement && pwdGroupEl) {
    visEl.addEventListener('change', () => {
      pwdGroupEl.classList.toggle('hidden', visEl.value !== 'password');
    });
  }

  // 文件选择器上传
  if (fileInput instanceof HTMLInputElement) {
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        handleFilesUpload(fileInput.files);
        fileInput.value = '';
      }
    });
  }

  // 剪贴板粘贴截图直接上传
  contentEl.addEventListener('paste', (event) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      event.preventDefault();
      handleFilesUpload(files);
    }
  });

  // 拖拽文件到写作区直接上传
  const writePane = document.getElementById('editor-write-pane');
  if (writePane && dropOverlay) {
    let dragDepth = 0;
    writePane.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth++;
      dropOverlay.classList.remove('hidden');
    });
    writePane.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    writePane.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropOverlay.classList.add('hidden');
    });
    writePane.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      dropOverlay.classList.add('hidden');
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        handleFilesUpload(e.dataTransfer.files);
      }
    });
  }

  if (aiBackdrop) {
    aiBackdrop.addEventListener('click', () => toggleAiDrawer(false));
  }

  // 统一点击委托
  document.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const capsuleBtn = target.closest('[data-capsule-toggle]');
    if (capsuleBtn) {
      const panelId = capsuleBtn.getAttribute('data-capsule-toggle') || '';
      const isAlreadyOpen = capsuleBtn.classList.contains('active');
      openCapsulePanel(isAlreadyOpen ? '' : panelId);
      return;
    }

    const stampBtn = target.closest('[data-stamp-target]');
    if (stampBtn) {
      const inputId = stampBtn.getAttribute('data-stamp-target') || '';
      const val = stampBtn.getAttribute('data-stamp-value') || '';
      const input = document.getElementById(inputId);
      if (input instanceof HTMLInputElement) {
        input.value = val;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }

    const addTagBtn = target.closest('[data-add-tag]');
    if (addTagBtn && tagsEl instanceof HTMLInputElement) {
      const tg = addTagBtn.getAttribute('data-add-tag') || '';
      const cur = tagsEl.value
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (tg && !cur.includes(tg)) {
        cur.push(tg);
        tagsEl.value = cur.join(', ');
        tagsEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }

    const aiTab = target.closest('[data-ai-tab]');
    if (aiTab) {
      const nextTask = aiTab.getAttribute('data-ai-tab') || 'write';
      state.aiTask = nextTask;
      for (const b of document.querySelectorAll('[data-ai-tab]')) {
        const active = b.getAttribute('data-ai-tab') === nextTask;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      for (const p of document.querySelectorAll('[data-ai-panel]')) {
        p.classList.toggle('hidden', p.getAttribute('data-ai-panel') !== nextTask);
      }
      const instGroup = document.getElementById('ai-instruction-group');
      if (instGroup) instGroup.classList.toggle('hidden', nextTask === 'meta');
      setAiStatus('', '');
      return;
    }

    const aiOpt = target.closest('[data-ai-opt]');
    if (aiOpt) {
      const key = aiOpt.getAttribute('data-ai-opt');
      const val = aiOpt.getAttribute('data-val');
      if (key && val) {
        state.aiOpts[key] = val;
        for (const b of document.querySelectorAll(`[data-ai-opt="${key}"]`)) {
          b.classList.toggle('active', b.getAttribute('data-val') === val);
        }
      }
      return;
    }

    const actBtn = target.closest('[data-action]');
    if (!actBtn) return;
    const action = actBtn.getAttribute('data-action');

    if (action === 'save-draft') {
      savePost('draft', false);
    } else if (action === 'publish-post') {
      savePost('published', false);
    } else if (action === 'set-now-time') {
      if (pubAtEl instanceof HTMLInputElement) {
        pubAtEl.value = formatNowForInput(state.siteTimezone);
        markDirty();
      }
    } else if (action === 'restore-local-draft' && pendingLocalDraft) {
      titleEl.value = pendingLocalDraft.title || '';
      contentEl.value = pendingLocalDraft.content || '';
      if (excerptEl instanceof HTMLTextAreaElement && pendingLocalDraft.excerpt !== undefined) {
        excerptEl.value = pendingLocalDraft.excerpt;
      }
      if (tagsEl instanceof HTMLInputElement && pendingLocalDraft.tags !== undefined) {
        tagsEl.value = pendingLocalDraft.tags;
      }
      if (weatherEl instanceof HTMLInputElement && pendingLocalDraft.weather !== undefined) {
        weatherEl.value = pendingLocalDraft.weather;
      }
      if (moodEl instanceof HTMLInputElement && pendingLocalDraft.mood !== undefined) {
        moodEl.value = pendingLocalDraft.mood;
      }
      document.getElementById('draft-recovery-banner')?.classList.add('hidden');
      markDirty();
      showToast('已恢复本机暂存稿件');
    } else if (action === 'dismiss-local-draft') {
      clearLocalBackup();
      pendingLocalDraft = null;
      document.getElementById('draft-recovery-banner')?.classList.add('hidden');
    } else if (action === 'trigger-upload') {
      if (fileInput instanceof HTMLInputElement) fileInput.click();
    } else if (action === 'insert-att') {
      const md = actBtn.getAttribute('data-md') || '';
      if (md) {
        mdToolbar.insertText(`\n${md}\n`);
        showToast('已插入正文');
      }
    } else if (action === 'remove-att') {
      const id = Number(actBtn.getAttribute('data-id') || 0);
      if (!id) return;
      const ok = await syConfirm('确认删除此附件及其云端原文件吗？', {
        title: '删除附件',
        okText: '删除',
        danger: true,
      });
      if (!ok) return;
      const res = await apiJson('/api/admin/posts/attachments/delete', { id });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      state.attachments = state.attachments.filter((a) => a.id !== id);
      state.pendingAttachmentIds = state.pendingAttachmentIds.filter((n) => n !== id);
      renderEditorAttachments();
      showToast('附件已删除');
    } else if (action === 'close-preview-pane') {
      setViewMode('write');
    } else if (action === 'close-ai-drawer') {
      toggleAiDrawer(false);
    } else if (action === 'run-ai-task') {
      runAiTask();
    } else if (action === 'apply-ai-suggestion') {
      applyAiSuggestion(false);
    } else if (action === 'append-ai-suggestion') {
      applyAiSuggestion(true);
    } else if (action === 'undo-ai-apply' && state.lastAiUndo) {
      contentEl.value = state.lastAiUndo.content;
      contentEl.focus();
      contentEl.setSelectionRange(state.lastAiUndo.selStart, state.lastAiUndo.selEnd);
      state.lastAiUndo = null;
      if (aiUndoBtn) aiUndoBtn.classList.add('hidden');
      contentEl.dispatchEvent(new Event('input', { bubbles: true }));
      showToast('已撤回上次 AI 修改');
    } else if (action === 'apply-ai-meta') {
      const metaEx = document.getElementById('ai-meta-excerpt');
      const metaTags = document.getElementById('ai-meta-tags');
      if (excerptEl instanceof HTMLTextAreaElement && metaEx instanceof HTMLTextAreaElement) {
        excerptEl.value = metaEx.value.trim();
      }
      if (tagsEl instanceof HTMLInputElement && metaTags instanceof HTMLInputElement) {
        tagsEl.value = metaTags.value.trim();
      }
      markDirty();
      openCapsulePanel('meta-panel-seo');
      showToast('已填入建议摘要与标签');
    }
  });

  // Esc 退出 AI 抽屉或全屏专注模式
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (aiDrawer && aiDrawer.classList.contains('is-open')) {
        toggleAiDrawer(false);
      } else if (state.focusMode) {
        toggleFocusMode(false);
      }
    }
  });

  // 离开前未保存提醒
  window.addEventListener('beforeunload', (event) => {
    if (state.dirty) {
      saveLocalBackup();
      event.preventDefault();
      event.returnValue = '';
    }
  });

  syncWordStat();
  syncCapsuleSummaries();
  renderEditorAttachments();
  checkLocalBackup();
}

initPostEditor();
