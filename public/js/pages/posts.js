/**
 * 前台岁月日志列表 & 文章正文交互脚本（纯 ES Module，零全局函数污染）
 * - 目录页：年份干支卷折叠、点击加密文章弹出宣纸口令框解锁
 * - 正文页：展卷候墨图片渐显、点击图片全屏灯箱、代码块一键复制、目录跟随高亮、加密文章内联解锁
 */
import { apiJson } from '../components/http.js';
import { showToast } from '../components/dialog.js';

/* ==================== 1. 年份卷折叠 ==================== */
function initVolumeFolding() {
  document.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest('[data-action="toggle-volume"]') : null;
    if (!btn) return;
    const section = btn.closest('.year-volume');
    if (!section) return;
    const collapsed = section.classList.toggle('is-collapsed');
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  });
}

/* ==================== 2. 加密文章弹窗 & 内联解锁 ==================== */
function initEncryptUnlock() {
  const modal = document.getElementById('encrypt-modal');
  const modalForm = document.getElementById('encrypt-unlock-form');
  const postIdInput = document.getElementById('encrypt-post-id');
  const titleEl = document.getElementById('encrypt-post-title');
  const pwdInput = document.getElementById('encrypt-password-input');
  const errEl = document.getElementById('encrypt-error-msg');
  const submitBtn = document.getElementById('encrypt-submit-btn');

  const closeModal = () => {
    if (!modal) return;
    modal.classList.remove('open');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    if (pwdInput instanceof HTMLInputElement) pwdInput.value = '';
  };

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (target.closest('[data-action="close-encrypt-modal"]')) {
      closeModal();
      return;
    }

    const encLink = target.closest('a[data-encrypted="1"]');
    if (encLink && modal) {
      event.preventDefault();
      const postId = encLink.getAttribute('data-post-id') || '0';
      const postTitle = encLink.getAttribute('data-post-title') || '加密篇章';
      if (postIdInput instanceof HTMLInputElement) postIdInput.value = postId;
      if (titleEl) titleEl.textContent = `「${postTitle}」已加封口令，请输入口令启封阅览。`;
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.add('hidden');
      }
      modal.classList.add('open');
      if (pwdInput instanceof HTMLInputElement) {
        pwdInput.value = '';
        window.setTimeout(() => pwdInput.focus(), 40);
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.classList.contains('open')) {
      closeModal();
    }
  });

  if (modalForm instanceof HTMLFormElement) {
    modalForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const postId = postIdInput instanceof HTMLInputElement ? Number(postIdInput.value || 0) : 0;
      const password = pwdInput instanceof HTMLInputElement ? pwdInput.value.trim() : '';
      if (!postId || !password) {
        if (errEl) {
          errEl.textContent = '请输入访问口令';
          errEl.classList.remove('hidden');
        }
        return;
      }
      if (submitBtn instanceof HTMLButtonElement) submitBtn.disabled = true;
      try {
        const res = await apiJson(`/api/post/${postId}/unlock`, { password });
        if (!res.ok) {
          if (errEl) {
            errEl.textContent = res.error;
            errEl.classList.remove('hidden');
          }
          return;
        }
        showToast('口令无误，正在展卷...');
        window.location.assign(res.data.redirect || `/post/${postId}`);
      } catch {
        if (errEl) {
          errEl.textContent = '网络异常，请稍后重试';
          errEl.classList.remove('hidden');
        }
      } finally {
        if (submitBtn instanceof HTMLButtonElement) submitBtn.disabled = false;
      }
    });
  }

  // 正文页内联口令解锁表单
  const inlineForm = document.getElementById('post-inline-unlock-form');
  if (inlineForm instanceof HTMLFormElement) {
    const inlineInput = document.getElementById('post-inline-password');
    const inlineErr = document.getElementById('post-inline-error');
    const inlineBtn = document.getElementById('post-inline-submit');
    inlineForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const postId = Number(inlineForm.getAttribute('data-post-id') || 0);
      const password = inlineInput instanceof HTMLInputElement ? inlineInput.value.trim() : '';
      if (!password) {
        if (inlineErr) {
          inlineErr.textContent = '请输入访问口令';
          inlineErr.classList.remove('hidden');
        }
        return;
      }
      if (inlineBtn instanceof HTMLButtonElement) inlineBtn.disabled = true;
      try {
        const res = await apiJson(`/api/post/${postId}/unlock`, { password });
        if (!res.ok) {
          if (inlineErr) {
            inlineErr.textContent = res.error;
            inlineErr.classList.remove('hidden');
          }
          return;
        }
        showToast('启封成功');
        window.location.reload();
      } catch {
        if (inlineErr) {
          inlineErr.textContent = '网络异常，请稍后重试';
          inlineErr.classList.remove('hidden');
        }
      } finally {
        if (inlineBtn instanceof HTMLButtonElement) inlineBtn.disabled = false;
      }
    });
  }
}

/* ==================== 3. 展卷候墨图片加载骨架 ==================== */
function initInkImageStages() {
  const body = document.getElementById('post-article-body');
  if (!body) return;
  const stages = Array.from(body.querySelectorAll('.sy-img-stage'));
  for (const stage of stages) {
    const img = stage.querySelector('img');
    if (!(img instanceof HTMLImageElement)) continue;
    const finish = (failed = false) => {
      stage.classList.remove('is-loading');
      stage.classList.add(failed ? 'is-error' : 'is-loaded');
    };
    if (img.complete) {
      finish(img.naturalWidth === 0);
    } else {
      img.addEventListener('load', () => finish(false), { once: true });
      img.addEventListener('error', () => finish(true), { once: true });
    }
  }
}

/* ==================== 4. 正文图片全屏看图灯箱 ==================== */
function initPostLightbox() {
  const body = document.getElementById('post-article-body');
  const lightbox = document.getElementById('post-lightbox');
  const plbImg = document.getElementById('plb-img');
  const plbCaption = document.getElementById('plb-caption');
  const plbCounter = document.getElementById('plb-counter');
  if (!body || !lightbox || !(plbImg instanceof HTMLImageElement)) return;

  const images = Array.from(body.querySelectorAll('img[data-lightbox="post-img"]'));
  if (images.length === 0) return;

  let currentIndex = 0;

  const showAt = (idx) => {
    currentIndex = (idx + images.length) % images.length;
    const img = images[currentIndex];
    plbImg.src = img.currentSrc || img.src;
    plbImg.alt = img.alt || '';
    if (plbCaption) plbCaption.textContent = img.alt || '';
    if (plbCounter) plbCounter.textContent = images.length > 1 ? `${currentIndex + 1} / ${images.length}` : '';
    const single = images.length <= 1;
    for (const nav of lightbox.querySelectorAll('.plb-nav')) {
      nav.classList.toggle('hidden', single);
    }
    lightbox.classList.add('open');
    document.body.style.overflow = 'hidden';
  };

  const close = () => {
    lightbox.classList.remove('open');
    document.body.style.overflow = '';
  };

  images.forEach((img, idx) => {
    img.addEventListener('click', () => showAt(idx));
  });

  lightbox.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target === lightbox || target.closest('[data-action="plb-close"]')) {
      close();
    } else if (target.closest('[data-action="plb-prev"]')) {
      showAt(currentIndex - 1);
    } else if (target.closest('[data-action="plb-next"]')) {
      showAt(currentIndex + 1);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!lightbox.classList.contains('open')) return;
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowLeft') showAt(currentIndex - 1);
    else if (event.key === 'ArrowRight') showAt(currentIndex + 1);
  });
}

/* ==================== 5. 代码块一键复制 ==================== */
function initCodeCopy() {
  document.addEventListener('click', async (event) => {
    const btn = event.target instanceof Element ? event.target.closest('[data-action="copy-code"]') : null;
    if (!(btn instanceof HTMLButtonElement)) return;
    const wrap = btn.closest('.code-block-wrap');
    const codeEl = wrap ? wrap.querySelector('pre code') : null;
    const text = codeEl ? codeEl.textContent || '' : '';
    if (!text) return;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      const prevHtml = btn.innerHTML;
      btn.classList.add('is-copied');
      btn.innerHTML = '<i class="ph ph-check" aria-hidden="true"></i> 已复制';
      showToast('代码已复制到剪贴板');
      window.setTimeout(() => {
        btn.classList.remove('is-copied');
        btn.innerHTML = prevHtml;
      }, 1800);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
  });
}

/* ==================== 6. 文章目录跟随高亮与移动端抽屉 ==================== */
function initArticleToc() {
  const aside = document.getElementById('article-toc-aside');
  const list = document.getElementById('article-toc-list');
  if (!aside || !list) return;

  const links = Array.from(list.querySelectorAll('a[data-toc-id]'));
  if (links.length === 0) return;

  const headings = links
    .map((a) => document.getElementById(a.getAttribute('data-toc-id') || ''))
    .filter((el) => el instanceof HTMLElement);

  const setActive = (id) => {
    for (const a of links) {
      a.classList.toggle('active', a.getAttribute('data-toc-id') === id);
    }
  };

  let ticking = false;
  const syncActive = () => {
    ticking = false;
    let activeId = headings[0]?.id || '';
    const offset = 120;
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= offset) {
        activeId = h.id;
      } else {
        break;
      }
    }
    if (activeId) setActive(activeId);
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(syncActive);
      }
    },
    { passive: true }
  );
  syncActive();

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('[data-action="toggle-mobile-toc"]')) {
      aside.classList.toggle('is-open');
      return;
    }
    if (target.closest('[data-action="close-mobile-toc"]')) {
      aside.classList.remove('is-open');
      return;
    }
    const tocLink = target.closest('#article-toc-list a[data-toc-id]');
    if (tocLink) {
      aside.classList.remove('is-open');
    }
  });
}

initVolumeFolding();
initEncryptUnlock();
initInkImageStages();
initPostLightbox();
initCodeCopy();
initArticleToc();
