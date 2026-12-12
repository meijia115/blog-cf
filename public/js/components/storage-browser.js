/**
 * 公共前端组件 2：通用存储目录浏览器（StorageBrowser / openStorageBrowser）
 * 支持面包屑导航、返回上级、目录列表、新建文件夹、选定当前目录，供系统设置、相册与网盘直接复用
 */
import { apiJson } from './http.js';
import { showToast, syPrompt } from './dialog.js';

function normalizeDir(raw) {
  return String(raw || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..')
    .join('/');
}

function parentDirOf(dir) {
  const parts = normalizeDir(dir).split('/').filter(Boolean);
  parts.pop();
  return parts.join('/');
}

function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = n;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export class StorageBrowser {
  constructor(options = {}) {
    this.storageId = Number(options.storageId || 0);
    this.storageName = options.storageName || '存储空间';
    this.currentDir = normalizeDir(options.initialDir || '');
    this.title = options.title || '选择存放目录';
    this.allowCreateDir = options.allowCreateDir !== false;
    this.showFiles = Boolean(options.showFiles);
    this.browseApi = options.browseApi || '/api/admin/storage/browse';
    this.mkdirApi = options.mkdirApi || '/api/admin/storage/mkdir';
    this.overlay = null;
    this.crumbsEl = null;
    this.listEl = null;
    this.pathBadgeEl = null;
    this.loading = false;
  }

  open() {
    return new Promise((resolve) => {
      if (!this.storageId) {
        showToast('请先选择有效的存储空间');
        resolve(null);
        return;
      }

      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');

      const box = document.createElement('div');
      box.className = 'modal-content tex-paper-card';

      const head = document.createElement('div');
      head.className = 'modal-head';

      const headLeft = document.createElement('div');
      const h3 = document.createElement('h3');
      h3.className = 'font-serif';
      h3.textContent = this.title;
      const sub = document.createElement('p');
      sub.className = 'modal-head-sub font-hand';
      sub.textContent = `当前空间：${this.storageName}`;
      headLeft.append(h3, sub);

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'sy-dialog-close';
      closeBtn.setAttribute('aria-label', '关闭目录浏览器');
      closeBtn.innerHTML = '<i class="ph ph-x" aria-hidden="true"></i>';
      head.append(headLeft, closeBtn);

      const toolbar = document.createElement('div');
      toolbar.className = 'sb-toolbar';

      const crumbs = document.createElement('div');
      crumbs.className = 'sb-crumbs';
      this.crumbsEl = crumbs;

      const refreshBtn = document.createElement('button');
      refreshBtn.type = 'button';
      refreshBtn.className = 'btn btn-outline btn-sm';
      refreshBtn.innerHTML = '<i class="ph ph-arrows-clockwise" aria-hidden="true"></i> 刷新';
      toolbar.append(crumbs, refreshBtn);

      if (this.allowCreateDir) {
        const mkdirBtn = document.createElement('button');
        mkdirBtn.type = 'button';
        mkdirBtn.className = 'btn btn-outline btn-sm';
        mkdirBtn.innerHTML = '<i class="ph ph-folder-plus" aria-hidden="true"></i> 新建文件夹';
        mkdirBtn.addEventListener('click', () => this.handleMkdir());
        toolbar.appendChild(mkdirBtn);
      }

      const listWrap = document.createElement('div');
      listWrap.className = 'sb-list-wrap';
      this.listEl = listWrap;

      const foot = document.createElement('div');
      foot.className = 'modal-foot';

      const footLeft = document.createElement('div');
      footLeft.className = 'modal-foot-left';
      const badge = document.createElement('span');
      badge.className = 'path-badge';
      this.pathBadgeEl = badge;
      footLeft.appendChild(badge);

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-outline';
      cancelBtn.textContent = '取消';

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'btn btn-primary';
      confirmBtn.innerHTML = '<i class="ph ph-check" aria-hidden="true"></i> 选择此目录';

      foot.append(footLeft, cancelBtn, confirmBtn);
      box.append(head, toolbar, listWrap, foot);
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      this.overlay = overlay;

      let settled = false;
      const done = (result) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        overlay.classList.remove('is-open');
        window.setTimeout(() => overlay.remove(), 210);
        resolve(result);
      };

      const onKeyDown = (e) => {
        if (e.key === 'Escape' && !document.querySelector('.sy-dialog-overlay.is-open')) {
          e.preventDefault();
          done(null);
        }
      };

      closeBtn.addEventListener('click', () => done(null));
      cancelBtn.addEventListener('click', () => done(null));
      confirmBtn.addEventListener('click', () => done(this.currentDir));
      refreshBtn.addEventListener('click', () => this.load(this.currentDir));
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) done(null);
      });
      document.addEventListener('keydown', onKeyDown);

      window.requestAnimationFrame(() => overlay.classList.add('is-open'));
      this.load(this.currentDir, true);
    });
  }

  renderCrumbs() {
    if (!this.crumbsEl) return;
    this.crumbsEl.innerHTML = '';

    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.className = 'sb-crumb-btn';
    rootBtn.textContent = '根目录';
    rootBtn.addEventListener('click', () => this.load(''));
    this.crumbsEl.appendChild(rootBtn);

    const parts = this.currentDir ? this.currentDir.split('/') : [];
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      const sep = document.createElement('span');
      sep.className = 'sb-crumb-sep';
      sep.textContent = '/';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sb-crumb-btn';
      btn.textContent = part;
      const target = acc;
      btn.addEventListener('click', () => this.load(target));
      this.crumbsEl.append(sep, btn);
    }

    if (this.pathBadgeEl) {
      this.pathBadgeEl.textContent = this.currentDir ? `/${this.currentDir}` : '/';
    }
  }

  async load(dir, fallbackToRoot = false) {
    if (!this.listEl || this.loading) return;
    this.loading = true;
    const targetDir = normalizeDir(dir);
    this.currentDir = targetDir;
    this.renderCrumbs();
    this.listEl.innerHTML = '<div class="sb-empty">正在读取目录...</div>';

    try {
      const res = await apiJson(this.browseApi, {
        storage_id: this.storageId,
        dir: targetDir,
        include_files: this.showFiles,
      });

      if (!res.ok) {
        if (fallbackToRoot && targetDir !== '') {
          this.loading = false;
          showToast(`目录 /${targetDir} 尚不存在，已自动回到根目录`);
          await this.load('', false);
          return;
        }
        this.listEl.innerHTML = `<div class="sb-empty">读取失败：${res.error}</div>`;
        return;
      }

      this.currentDir = normalizeDir(res.data.path || targetDir);
      this.renderCrumbs();
      this.renderEntries(res.data.dirs || [], res.data.files || []);
    } catch {
      this.listEl.innerHTML = '<div class="sb-empty">网络异常，无法读取存储目录</div>';
    } finally {
      this.loading = false;
    }
  }

  renderEntries(dirs, files) {
    if (!this.listEl) return;
    this.listEl.innerHTML = '';

    if (this.currentDir) {
      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'browser-item';
      upBtn.innerHTML =
        '<i class="ph ph-arrow-bend-left-up" aria-hidden="true"></i><span>返回上一级（..）</span>';
      upBtn.addEventListener('click', () => this.load(parentDirOf(this.currentDir)));
      this.listEl.appendChild(upBtn);
    }

    if (dirs.length === 0 && (!this.showFiles || files.length === 0)) {
      const empty = document.createElement('div');
      empty.className = 'sb-empty';
      empty.textContent = '当前目录下暂无子文件夹，可直接点右下角「选择此目录」或新建文件夹。';
      this.listEl.appendChild(empty);
      return;
    }

    for (const d of dirs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'browser-item';
      const icon = document.createElement('i');
      icon.className = 'ph ph-folder';
      icon.setAttribute('aria-hidden', 'true');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = d.name;
      btn.append(icon, nameSpan);
      btn.addEventListener('click', () => this.load(d.path));
      this.listEl.appendChild(btn);
    }

    if (this.showFiles) {
      for (const f of files) {
        const row = document.createElement('div');
        row.className = 'browser-item';
        const icon = document.createElement('i');
        icon.className = 'ph ph-file';
        icon.setAttribute('aria-hidden', 'true');
        const nameSpan = document.createElement('span');
        nameSpan.textContent = f.name;
        const meta = document.createElement('span');
        meta.className = 'browser-item-meta';
        meta.textContent = formatSize(f.size);
        row.append(icon, nameSpan, meta);
        this.listEl.appendChild(row);
      }
    }
  }

  async handleMkdir() {
    const name = await syPrompt('请输入新建文件夹名称（不可包含 / \\ : * ? " < > |）：', {
      title: '新建文件夹',
      placeholder: '例如：2026 或 photos',
      okText: '创建',
    });
    if (!name) return;

    const res = await apiJson(this.mkdirApi, {
      storage_id: this.storageId,
      parent_dir: this.currentDir,
      name,
    });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    showToast(res.data.message || '文件夹已创建');
    await this.load(this.currentDir);
  }
}

export function openStorageBrowser(options) {
  return new StorageBrowser(options).open();
}
