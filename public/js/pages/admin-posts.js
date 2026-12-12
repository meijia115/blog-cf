/**
 * 后台文章与分类管理交互脚本（纯 ES Module，强制复用 batch-selector / dialog / sortable-table）
 */
import { apiJson, escapeHtml } from '../components/http.js';
import { showToast, syConfirm } from '../components/dialog.js';
import { initBatchSelector } from '../components/batch-selector.js';
import { initSortableTable } from '../components/sortable-table.js';

function triggerFileDownload(filename, content) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function initAdminPosts() {
  const postsBatch = initBatchSelector({
    container: '#admin-posts-table',
    selectAll: '#posts-select-all',
    countEl: '#posts-batch-count',
    barEl: '#posts-batch-bar',
  });

  const catsBatch = initBatchSelector({
    container: '#admin-categories-table',
    selectAll: '#cats-select-all',
    countEl: '#cats-batch-count',
    barEl: '#cats-batch-bar',
  });

  initSortableTable('#admin-posts-table');

  /* ---------- 分类表单提交 ---------- */
  const catForm = document.getElementById('category-form');
  const catIdEl = document.getElementById('cat-id');
  const catNameEl = document.getElementById('cat-name');
  const catSlugEl = document.getElementById('cat-slug');
  const catSortEl = document.getElementById('cat-sort');
  const catTitleEl = document.getElementById('cat-form-title');
  const catCancelBtn = document.getElementById('cat-cancel-edit');

  const resetCatForm = () => {
    if (catIdEl instanceof HTMLInputElement) catIdEl.value = '0';
    if (catNameEl instanceof HTMLInputElement) catNameEl.value = '';
    if (catSlugEl instanceof HTMLInputElement) catSlugEl.value = '';
    if (catSortEl instanceof HTMLInputElement) catSortEl.value = '0';
    if (catTitleEl) catTitleEl.textContent = '新增文章分类';
    if (catCancelBtn) catCancelBtn.classList.add('hidden');
  };

  if (catForm instanceof HTMLFormElement) {
    catForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = catNameEl instanceof HTMLInputElement ? catNameEl.value.trim() : '';
      if (!name) {
        showToast('请输入分类名称');
        return;
      }
      const btn = catForm.querySelector('button[type="submit"]');
      if (btn instanceof HTMLButtonElement) btn.disabled = true;
      try {
        const res = await apiJson('/api/admin/posts/categories/save', {
          id: catIdEl instanceof HTMLInputElement ? Number(catIdEl.value || 0) : 0,
          name,
          slug: catSlugEl instanceof HTMLInputElement ? catSlugEl.value.trim() : '',
          sort: catSortEl instanceof HTMLInputElement ? Number(catSortEl.value || 0) : 0,
        });
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        showToast(res.data.message || '分类已保存');
        window.setTimeout(() => {
          window.location.hash = '#posts-categories';
          window.location.reload();
        }, 450);
      } catch {
        showToast('网络异常，分类保存失败');
      } finally {
        if (btn instanceof HTMLButtonElement) btn.disabled = false;
      }
    });
  }

  /* ---------- 单篇文章附件管理弹窗 ---------- */
  const attModal = document.getElementById('post-attachments-modal');
  const attTitle = document.getElementById('att-modal-title');
  const attBody = document.getElementById('att-modal-body');
  let activeAttPostId = 0;

  const closeAttModal = () => {
    if (!attModal) return;
    attModal.classList.remove('is-open');
    attModal.setAttribute('aria-hidden', 'true');
  };

  const syncRowAttachmentCount = (postId, count) => {
    const btn = document.querySelector(`[data-att-count-btn="${postId}"]`);
    if (btn) {
      btn.textContent = count > 0 ? `附件(${count})` : '附件';
    }
  };

  const renderAttachmentsList = (items) => {
    if (!attBody) return;
    if (activeAttPostId) {
      syncRowAttachmentCount(activeAttPostId, Array.isArray(items) ? items.length : 0);
    }
    if (!items || items.length === 0) {
      attBody.innerHTML =
        '<div class="sb-empty font-hand">此篇文章暂无上传附件；在编辑页粘贴截图或拖拽文件即可自动入库。</div>';
      return;
    }
    attBody.innerHTML = `<div class="att-modal-list">${items
      .map((item) => {
        const md = item.is_image ? `![${item.name}](${item.url})` : `[${item.name}](${item.url})`;
        const preview = item.is_image
          ? `<img class="att-modal-thumb" src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}" loading="lazy">`
          : '<div class="att-modal-icon"><i class="ph ph-file-text" aria-hidden="true"></i></div>';
        return `
          <div class="att-modal-row" data-att-row="${item.id}">
            ${preview}
            <div class="att-modal-info">
              <div class="att-modal-name font-serif" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
              <div class="att-modal-meta font-hand">${escapeHtml(item.size_text)} · ${escapeHtml(item.mime || '')}</div>
            </div>
            <div class="att-modal-actions">
              <button type="button" class="btn btn-outline btn-xs" data-action="copy-att-md" data-md="${escapeHtml(md)}">
                复制 Markdown
              </button>
              <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-xs">
                打开
              </a>
              <button type="button" class="btn btn-danger btn-xs" data-action="delete-att" data-id="${item.id}">
                删除
              </button>
            </div>
          </div>
        `;
      })
      .join('')}</div>`;
  };

  const openAttachmentsModal = async (postId, postTitle) => {
    if (!attModal || !attBody) return;
    activeAttPostId = postId;
    if (attTitle) {
      attTitle.innerHTML = `<i class="ph ph-paperclip" aria-hidden="true"></i> 附件管理：${escapeHtml(postTitle)}`;
    }
    attBody.innerHTML = '<div class="sb-empty font-hand">正在读取附件清单...</div>';
    attModal.classList.add('is-open');
    attModal.setAttribute('aria-hidden', 'false');

    const res = await apiJson(
      `/api/admin/posts/attachments/list?post_id=${encodeURIComponent(String(postId))}`,
      null,
      { method: 'GET' }
    );
    if (!res.ok) {
      attBody.innerHTML = `<div class="sb-empty font-hand">${escapeHtml(res.error)}</div>`;
      return;
    }
    renderAttachmentsList(res.data.attachments || []);
  };

  if (attModal) {
    attModal.addEventListener('click', (e) => {
      if (e.target === attModal) closeAttModal();
    });
  }

  /* ---------- 统一事件委托 ---------- */
  document.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target) return;
    const action = target.getAttribute('data-action');

    if (action === 'toggle-pin') {
      const id = Number(target.getAttribute('data-id') || 0);
      if (!id) return;
      if (target instanceof HTMLButtonElement) target.disabled = true;
      try {
        const res = await apiJson('/api/admin/posts/pin', { id });
        if (!res.ok) {
          showToast(res.error, 3200);
          return;
        }
        showToast(res.data.message || '置顶状态已更新');
        window.setTimeout(() => window.location.reload(), 450);
      } finally {
        if (target instanceof HTMLButtonElement) target.disabled = false;
      }
      return;
    }

    if (action === 'delete-post') {
      const id = Number(target.getAttribute('data-id') || 0);
      const title = target.getAttribute('data-title') || '该文章';
      const ok = await syConfirm(
        `确定要彻底删除「${title}」吗？\n文章正文、关联附件与评论记录将一并清理，无法撤销。`,
        { title: '删除文章', okText: '确认删除', danger: true }
      );
      if (!ok) return;
      const res = await apiJson('/api/admin/posts/delete', { id });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      showToast(res.data.message || '文章已删除');
      window.setTimeout(() => window.location.reload(), 400);
      return;
    }

    if (action === 'batch-change-cat') {
      const ids = postsBatch.getSelectedIds().map(Number).filter(Boolean);
      if (ids.length === 0) return;
      const sel = document.getElementById('batch-cat-select');
      const categoryId = sel instanceof HTMLSelectElement ? Number(sel.value || 0) : 0;
      const res = await apiJson('/api/admin/posts/batch-category', { ids, category_id: categoryId });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      showToast(res.data.message || '批量修改分类成功');
      window.setTimeout(() => window.location.reload(), 450);
      return;
    }

    if (action === 'batch-export-md') {
      const ids = postsBatch.getSelectedIds().map(Number).filter(Boolean);
      if (ids.length === 0) return;
      const res = await apiJson('/api/admin/posts/batch-export', { ids });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      const files = Array.isArray(res.data.files) ? res.data.files : [];
      if (files.length === 0) {
        showToast('未找到可导出的文章');
        return;
      }
      files.forEach((file, idx) => {
        window.setTimeout(() => {
          triggerFileDownload(file.filename, file.content);
        }, idx * 240);
      });
      showToast(`已开始导出 ${files.length} 篇 Markdown 文件`);
      return;
    }

    if (action === 'batch-delete-posts') {
      const ids = postsBatch.getSelectedIds().map(Number).filter(Boolean);
      if (ids.length === 0) return;
      const ok = await syConfirm(
        `确定要批量删除已勾选的 ${ids.length} 篇文章吗？\n相关附件与留言将一并移除，此操作不可恢复。`,
        { title: '批量删除文章', okText: '确认批量删除', danger: true }
      );
      if (!ok) return;
      const res = await apiJson('/api/admin/posts/batch-delete', { ids });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      showToast(res.data.message || '批量删除完成');
      window.setTimeout(() => window.location.reload(), 450);
      return;
    }

    if (action === 'open-attachments') {
      const id = Number(target.getAttribute('data-id') || 0);
      const title = target.getAttribute('data-title') || '';
      if (id) openAttachmentsModal(id, title);
      return;
    }

    if (action === 'close-attachments-modal') {
      closeAttModal();
      return;
    }

    if (action === 'copy-att-md') {
      const md = target.getAttribute('data-md') || '';
      if (!md) return;
      try {
        await navigator.clipboard.writeText(md);
        showToast('已复制 Markdown 引用');
      } catch {
        showToast('复制失败，请手动复制链接');
      }
      return;
    }

    if (action === 'delete-att') {
      const attId = Number(target.getAttribute('data-id') || 0);
      if (!attId) return;
      const ok = await syConfirm('确定删除此附件吗？远端存储中的原文件也将一并删除。', {
        title: '删除附件',
        okText: '确认删除',
        danger: true,
      });
      if (!ok) return;
      const res = await apiJson('/api/admin/posts/attachments/delete', { id: attId });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      showToast('附件已删除');
      if (activeAttPostId) {
        const refreshed = await apiJson(
          `/api/admin/posts/attachments/list?post_id=${encodeURIComponent(String(activeAttPostId))}`,
          null,
          { method: 'GET' }
        );
        if (refreshed.ok) renderAttachmentsList(refreshed.data.attachments || []);
      }
      return;
    }

    if (action === 'edit-cat') {
      if (catIdEl instanceof HTMLInputElement) catIdEl.value = target.getAttribute('data-id') || '0';
      if (catNameEl instanceof HTMLInputElement) catNameEl.value = target.getAttribute('data-name') || '';
      if (catSlugEl instanceof HTMLInputElement) catSlugEl.value = target.getAttribute('data-slug') || '';
      if (catSortEl instanceof HTMLInputElement) catSortEl.value = target.getAttribute('data-sort') || '0';
      if (catTitleEl) catTitleEl.textContent = `编辑分类：${target.getAttribute('data-name') || ''}`;
      if (catCancelBtn) catCancelBtn.classList.remove('hidden');
      if (catNameEl instanceof HTMLInputElement) catNameEl.focus();
      return;
    }

    if (action === 'reset-cat-form') {
      resetCatForm();
      return;
    }

    if (action === 'delete-cat') {
      const id = Number(target.getAttribute('data-id') || 0);
      const name = target.getAttribute('data-name') || '该分类';
      const ok = await syConfirm(
        `确定删除分类「${name}」吗？\n该分类下的已有文章不会被删除，会自动归入「未分类」。`,
        { title: '删除分类', okText: '确认删除', danger: true }
      );
      if (!ok) return;
      const res = await apiJson('/api/admin/posts/categories/delete', { id });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      showToast(res.data.message || '分类已删除');
      window.setTimeout(() => {
        window.location.hash = '#posts-categories';
        window.location.reload();
      }, 450);
      return;
    }

    if (action === 'batch-delete-cats') {
      const ids = catsBatch.getSelectedIds().map(Number).filter(Boolean);
      if (ids.length === 0) return;
      const ok = await syConfirm(
        `确定批量删除已选的 ${ids.length} 个分类吗？所属文章将自动归入「未分类」。`,
        { title: '批量删除分类', okText: '确认删除', danger: true }
      );
      if (!ok) return;
      const res = await apiJson('/api/admin/posts/categories/batch-delete', { ids });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      showToast(res.data.message || '分类已批量删除');
      window.setTimeout(() => {
        window.location.hash = '#posts-categories';
        window.location.reload();
      }, 450);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && attModal && attModal.classList.contains('is-open')) {
      closeAttModal();
    }
  });
}

initAdminPosts();
