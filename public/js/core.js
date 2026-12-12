/**
 * 岁月博客核心交互脚本（ES Module，零全局函数污染，零内联 onclick）
 * 职责：手机端侧滑抽屉、阅读进度条、回到顶部、宣纸登录弹窗、Turnstile 按需加载、
 * 管理员「主」字红印快捷浮层、收起私印登出、通用页签切换
 */
import { apiJson } from './components/http.js';
import { showToast, syConfirm } from './components/dialog.js';

export { showToast };

let turnstileScriptPromise = null;
let turnstileWidgetId = null;
let turnstileToken = '';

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

/** 管理员「主」字红印快捷菜单控制 */
function closeHostMenu() {
  const menu = document.getElementById('sy-host-menu');
  if (menu) menu.classList.add('hidden');
}

function toggleHostMenu(anchorEl) {
  const menu = document.getElementById('sy-host-menu');
  if (!menu) return;

  const willOpen = menu.classList.contains('hidden');
  if (!willOpen) {
    closeHostMenu();
    return;
  }

  menu.classList.remove('hidden');
  const rect = anchorEl.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  let top = rect.bottom + 8;
  let left = rect.left;

  if (left + menuRect.width > window.innerWidth - 12) {
    left = Math.max(12, window.innerWidth - menuRect.width - 12);
  }
  if (top + menuRect.height > window.innerHeight - 12) {
    top = Math.max(12, rect.top - menuRect.height - 8);
  }
  menu.style.top = `${Math.round(top)}px`;
  menu.style.left = `${Math.round(left)}px`;
}

/** 按需加载 Cloudflare Turnstile（仅当后台开启且打开登录弹窗时触发） */
function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => resolve(window.turnstile));
    script.addEventListener('error', () => {
      turnstileScriptPromise = null;
      reject(new Error('无法加载 Turnstile 验证组件'));
    });
    document.head.appendChild(script);
  });
  return turnstileScriptPromise;
}

async function mountTurnstileIfNeeded(modal) {
  if (!modal || modal.dataset.turnstileActive !== '1') return;
  const siteKey = (modal.dataset.turnstileSitekey || '').trim();
  const container = document.getElementById('login-turnstile-widget');
  if (!siteKey || !container) return;

  try {
    const ts = await loadTurnstileScript();
    if (!ts) return;
    if (turnstileWidgetId !== null) {
      ts.reset(turnstileWidgetId);
      turnstileToken = '';
      return;
    }
    container.innerHTML = '';
    turnstileWidgetId = ts.render(container, {
      sitekey: siteKey,
      theme: 'light',
      callback: (token) => {
        turnstileToken = token || '';
      },
      'expired-callback': () => {
        turnstileToken = '';
      },
      'error-callback': () => {
        turnstileToken = '';
      },
    });
  } catch (err) {
    setLoginError(err instanceof Error ? err.message : '人机验证加载失败');
  }
}

function setLoginError(message) {
  const el = document.getElementById('login-error');
  if (!el) return;
  if (!message) {
    el.textContent = '';
    el.classList.add('hidden');
  } else {
    el.textContent = message;
    el.classList.remove('hidden');
  }
}

function openLoginModal() {
  const modal = document.getElementById('password-modal');
  if (!modal) return;
  setDrawerState(false);
  setLoginError('');
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  mountTurnstileIfNeeded(modal);
  window.setTimeout(() => {
    const userInput = document.getElementById('login-username');
    if (userInput instanceof HTMLInputElement) userInput.focus();
  }, 40);
}

function closeLoginModal() {
  const modal = document.getElementById('password-modal');
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  setLoginError('');
}

function initLoginForm() {
  const form = document.getElementById('login-form');
  const modal = document.getElementById('password-modal');
  if (!form || !modal) return;

  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeLoginModal();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setLoginError('');

    const usernameEl = document.getElementById('login-username');
    const passwordEl = document.getElementById('login-password');
    const submitBtn = document.getElementById('login-submit-btn');
    const username = usernameEl instanceof HTMLInputElement ? usernameEl.value.trim() : '';
    const password = passwordEl instanceof HTMLInputElement ? passwordEl.value : '';

    if (!username || !password) {
      setLoginError('请完整输入主人名号与印泥密码');
      return;
    }

    const turnstileRequired = modal.dataset.turnstileActive === '1';
    if (turnstileRequired && !turnstileToken) {
      setLoginError('请先完成人机验证');
      return;
    }

    if (submitBtn instanceof HTMLButtonElement) submitBtn.disabled = true;
    try {
      const params = new URLSearchParams(window.location.search);
      const explicitRedirect = params.get('redirect') || '';
      const res = await apiJson('/api/auth/login', {
        username,
        password,
        turnstile_token: turnstileToken,
        redirect: explicitRedirect || '/admin',
      });

      if (!res.ok) {
        setLoginError(res.error || '登录失败，请检查凭据');
        if (turnstileRequired && window.turnstile && turnstileWidgetId !== null) {
          window.turnstile.reset(turnstileWidgetId);
          turnstileToken = '';
        }
        return;
      }

      closeLoginModal();
      showToast('私印已加盖，欢迎归阁');
      window.setTimeout(() => {
        if (explicitRedirect) {
          window.location.assign(res.data.redirect || explicitRedirect);
        } else {
          window.location.reload();
        }
      }, 360);
    } catch {
      setLoginError('网络异常，请稍后重试');
    } finally {
      if (submitBtn instanceof HTMLButtonElement) submitBtn.disabled = false;
    }
  });

  // 后台守卫重定向回 /?login=1 时自动唤起宣纸登录弹窗
  const params = new URLSearchParams(window.location.search);
  if (params.get('login') === '1' && document.body.dataset.admin !== '1') {
    openLoginModal();
  }
}

async function handleAdminLogout() {
  closeHostMenu();
  const ok = await syConfirm('确定要收起主人私印并退出后台登录态吗？', {
    title: '收起私印',
    okText: '确认退出',
    cancelText: '再留片刻',
    danger: true,
  });
  if (!ok) return;

  const res = await apiJson('/api/auth/logout', {});
  if (!res.ok) {
    showToast(res.error || '退出失败，请重试');
    return;
  }
  showToast('已收起主人私印');
  window.setTimeout(() => {
    if (window.location.pathname.startsWith('/admin')) {
      window.location.assign('/');
    } else {
      window.location.reload();
    }
  }, 300);
}

/** 通用一级页签 / 二级页签切换（支持 URL #hash 定位） */
function activateTab(tabName, updateHash = false) {
  const btns = Array.from(document.querySelectorAll('[data-tab-target]'));
  const panels = Array.from(document.querySelectorAll('[data-tab-panel]'));
  if (btns.length === 0 || panels.length === 0) return;

  const matched = btns.some((b) => b.getAttribute('data-tab-target') === tabName);
  const target = matched ? tabName : btns[0].getAttribute('data-tab-target');
  if (!target) return;

  for (const b of btns) {
    const isAct = b.getAttribute('data-tab-target') === target;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-selected', isAct ? 'true' : 'false');
  }
  for (const p of panels) {
    p.classList.toggle('active', p.getAttribute('data-tab-panel') === target);
  }
  if (updateHash) {
    try {
      window.history.replaceState(null, '', `#${target}`);
    } catch {
      // ignore
    }
  }
}

function activateSubTab(subTabName) {
  const btns = Array.from(document.querySelectorAll('[data-subtab-target]'));
  const panels = Array.from(document.querySelectorAll('[data-subtab-panel]'));
  if (btns.length === 0 || panels.length === 0) return;

  for (const b of btns) {
    const isAct = b.getAttribute('data-subtab-target') === subTabName;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-selected', isAct ? 'true' : 'false');
  }
  for (const p of panels) {
    p.classList.toggle('active', p.getAttribute('data-subtab-panel') === subTabName);
  }
}

function initTabs() {
  if (!document.querySelector('[data-tab-target]')) return;
  const hash = window.location.hash.replace(/^#/, '').trim();
  if (hash) activateTab(hash, false);
  window.addEventListener('hashchange', () => {
    const next = window.location.hash.replace(/^#/, '').trim();
    if (next) activateTab(next, false);
  });
}

/** 全局事件委托（统一接管 data-action / data-tab-target / data-subtab-target） */
function initActionDelegation() {
  document.addEventListener('click', (event) => {
    const el = event.target instanceof Element ? event.target : null;
    if (!el) return;

    const tabBtn = el.closest('[data-tab-target]');
    if (tabBtn) {
      const target = tabBtn.getAttribute('data-tab-target');
      if (target) activateTab(target, true);
      return;
    }

    const subTabBtn = el.closest('[data-subtab-target]');
    if (subTabBtn) {
      const target = subTabBtn.getAttribute('data-subtab-target');
      if (target) activateSubTab(target);
      return;
    }

    const hostMenu = document.getElementById('sy-host-menu');
    const actionTarget = el.closest('[data-action]');
    if (
      hostMenu &&
      !hostMenu.classList.contains('hidden') &&
      !hostMenu.contains(el) &&
      actionTarget?.getAttribute('data-action') !== 'seal-trigger'
    ) {
      closeHostMenu();
    }

    if (!actionTarget) return;
    const action = actionTarget.getAttribute('data-action');
    if (action === 'toggle-drawer') {
      setDrawerState(!isDrawerOpen());
    } else if (action === 'close-drawer') {
      setDrawerState(false);
    } else if (action === 'back-to-top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'seal-trigger') {
      if (document.body.dataset.admin === '1') {
        toggleHostMenu(actionTarget);
      } else {
        openLoginModal();
      }
    } else if (action === 'close-login-modal') {
      closeLoginModal();
    } else if (action === 'admin-logout') {
      handleAdminLogout();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.querySelector('.sy-dialog-overlay.is-open')) return;
    const loginModal = document.getElementById('password-modal');
    if (loginModal && loginModal.classList.contains('is-open')) {
      closeLoginModal();
      return;
    }
    closeHostMenu();
    if (isDrawerOpen()) setDrawerState(false);
  });

  const desktopQuery = window.matchMedia('(min-width: 768px)');
  const onMediaChange = (e) => {
    if (e.matches && isDrawerOpen()) setDrawerState(false);
    closeHostMenu();
  };
  if (typeof desktopQuery.addEventListener === 'function') {
    desktopQuery.addEventListener('change', onMediaChange);
  }
}

initScrollFeedback();
initTabs();
initLoginForm();
initActionDelegation();
