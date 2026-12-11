/**
 * 岁月博客核心交互脚本（ES Module，零全局函数污染，零内联 onclick）
 * 阶段 1 职责：唯一手机端侧滑抽屉、阅读进度条、回到顶部、Toast 轻提示
 */

let toastTimer = null;

/** 显示底部深墨宣纸 Toast 提示 */
export function showToast(message, duration = 2400) {
  const el = document.getElementById('sy-toast');
  if (!el || !message) return;
  el.textContent = message;
  el.classList.add('show');
  if (toastTimer !== null) {
    clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    el.classList.remove('show');
    toastTimer = null;
  }, duration);
}

/** 唯一一套手机端侧滑抽屉控制 */
function setDrawerState(open) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('mobile-backdrop');
  const toggleBtn = document.querySelector('[data-action="toggle-drawer"]');
  if (!sidebar || !backdrop) return;

  sidebar.classList.toggle('is-open', open);
  backdrop.classList.toggle('is-open', open);
  backdrop.setAttribute('aria-hidden', open ? 'false' : 'true');
  document.body.classList.toggle('drawer-open', open);
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
}

function isDrawerOpen() {
  const sidebar = document.getElementById('sidebar');
  return Boolean(sidebar && sidebar.classList.contains('is-open'));
}

/** 阅读进度条与回到顶部联动 */
function initScrollFeedback() {
  const progressBar = document.getElementById('reading-progress');
  const backBtn = document.getElementById('back-to-top');
  if (!progressBar && !backBtn) return;

  let ticking = false;
  const update = () => {
    ticking = false;
    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    const docHeight =
      document.documentElement.scrollHeight - document.documentElement.clientHeight;

    if (progressBar) {
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
      progressBar.style.width = `${pct.toFixed(1)}%`;
    }
    if (backBtn) {
      backBtn.classList.toggle('visible', scrollTop > 320);
    }
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    },
    { passive: true }
  );
  update();
}

/** 全局事件委托（统一接管 data-action，彻底杜绝内联 onclick） */
function initActionDelegation() {
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target) return;

    const action = target.getAttribute('data-action');
    if (action === 'toggle-drawer') {
      setDrawerState(!isDrawerOpen());
    } else if (action === 'close-drawer') {
      setDrawerState(false);
    } else if (action === 'back-to-top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'seal-trigger') {
      showToast('「主人印信」将在阶段 2 接入管理员登录');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isDrawerOpen()) {
      setDrawerState(false);
    }
  });

  const desktopQuery = window.matchMedia('(min-width: 768px)');
  const onMediaChange = (e) => {
    if (e.matches && isDrawerOpen()) {
      setDrawerState(false);
    }
  };
  if (typeof desktopQuery.addEventListener === 'function') {
    desktopQuery.addEventListener('change', onMediaChange);
  }
}

initScrollFeedback();
initActionDelegation();
