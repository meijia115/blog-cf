/**
 * 公共前端组件 1：宣纸风格确认 / 输入弹窗（syConfirm / syPrompt）与 Toast 轻提示
 * 纯 ES Module，零全局函数污染，零内联事件
 */

let toastTimer = null;

function ensureToastElement() {
  let el = document.getElementById('sy-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sy-toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  return el;
}

/** 底部深墨宣纸轻提示 */
export function showToast(message, duration = 2400) {
  if (!message) return;
  const el = ensureToastElement();
  el.textContent = String(message);
  el.classList.add('show');
  if (toastTimer !== null) {
    clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    el.classList.remove('show');
    toastTimer = null;
  }, duration);
}

function createDialogShell(options) {
  const overlay = document.createElement('div');
  overlay.className = 'sy-dialog-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const box = document.createElement('div');
  box.className = 'sy-dialog-box';

  const head = document.createElement('div');
  head.className = 'sy-dialog-head';

  const titleEl = document.createElement('h3');
  titleEl.className = 'sy-dialog-title';
  titleEl.textContent = options.title || '请确认';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sy-dialog-close';
  closeBtn.setAttribute('aria-label', '关闭弹窗');
  closeBtn.innerHTML = '<i class="ph ph-x" aria-hidden="true"></i>';

  head.append(titleEl, closeBtn);
  box.appendChild(head);

  if (options.message) {
    const msgEl = document.createElement('p');
    msgEl.className = 'sy-dialog-msg';
    msgEl.textContent = options.message;
    box.appendChild(msgEl);
  }

  overlay.appendChild(box);
  document.body.appendChild(overlay);
  // 触发下一帧入场过渡
  window.requestAnimationFrame(() => overlay.classList.add('is-open'));

  return { overlay, box, closeBtn };
}

/**
 * 宣纸确认弹窗
 * @param {string} message
 * @param {{
 *   title?: string,
 *   okText?: string,
 *   cancelText?: string,
 *   danger?: boolean,
 *   checkboxLabel?: string,
 *   checkboxDefault?: boolean
 * }} [options]
 * @returns {Promise<boolean | { confirmed: boolean, checked: boolean }>}
 */
export function syConfirm(message, options = {}) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const { overlay, box, closeBtn } = createDialogShell({
      title: options.title || '请确认',
      message,
    });

    let checkboxEl = null;
    if (options.checkboxLabel) {
      const checkWrap = document.createElement('label');
      checkWrap.className = 'sy-dialog-check';
      checkboxEl = document.createElement('input');
      checkboxEl.type = 'checkbox';
      checkboxEl.className = 'sy-dialog-checkbox';
      checkboxEl.checked = Boolean(options.checkboxDefault);
      const span = document.createElement('span');
      span.textContent = options.checkboxLabel;
      checkWrap.append(checkboxEl, span);
      box.appendChild(checkWrap);
    }

    const actions = document.createElement('div');
    actions.className = 'sy-dialog-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-outline';
    cancelBtn.textContent = options.cancelText || '取消';

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = options.danger ? 'btn btn-danger' : 'btn btn-primary';
    okBtn.textContent = options.okText || '确定';

    actions.append(cancelBtn, okBtn);
    box.appendChild(actions);

    let finished = false;
    const finish = (confirmed) => {
      if (finished) return;
      finished = true;
      document.removeEventListener('keydown', onKeyDown);
      overlay.classList.remove('is-open');
      window.setTimeout(() => overlay.remove(), 210);
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
      if (checkboxEl) {
        resolve({ confirmed, checked: checkboxEl.checked });
      } else {
        resolve(confirmed);
      }
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    };

    closeBtn.addEventListener('click', () => finish(false));
    cancelBtn.addEventListener('click', () => finish(false));
    okBtn.addEventListener('click', () => finish(true));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(false);
    });
    document.addEventListener('keydown', onKeyDown);

    window.setTimeout(() => okBtn.focus(), 30);
  });
}

/**
 * 宣纸输入弹窗
 * @param {string} message
 * @param {{
 *   title?: string,
 *   defaultValue?: string,
 *   placeholder?: string,
 *   okText?: string,
 *   cancelText?: string,
 *   danger?: boolean,
 *   inputType?: string,
 *   matchExact?: string,
 *   allowEmpty?: boolean
 * }} [options]
 * @returns {Promise<string | null>}
 */
export function syPrompt(message, options = {}) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const { overlay, box, closeBtn } = createDialogShell({
      title: options.title || '请输入',
      message,
    });

    const input = document.createElement('input');
    input.type = options.inputType || 'text';
    input.className = 'form-input sy-dialog-input';
    input.value = options.defaultValue ?? '';
    input.placeholder = options.placeholder || '';
    box.appendChild(input);

    const actions = document.createElement('div');
    actions.className = 'sy-dialog-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-outline';
    cancelBtn.textContent = options.cancelText || '取消';

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = options.danger ? 'btn btn-danger' : 'btn btn-primary';
    okBtn.textContent = options.okText || '确定';

    actions.append(cancelBtn, okBtn);
    box.appendChild(actions);

    const syncDisabled = () => {
      const val = input.value.trim();
      if (options.matchExact) {
        okBtn.disabled = val !== options.matchExact;
      } else if (!options.allowEmpty) {
        okBtn.disabled = val.length === 0;
      }
    };
    syncDisabled();

    let finished = false;
    const finish = (val) => {
      if (finished) return;
      finished = true;
      document.removeEventListener('keydown', onKeyDown);
      overlay.classList.remove('is-open');
      window.setTimeout(() => overlay.remove(), 210);
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
      resolve(val);
    };

    const submit = () => {
      syncDisabled();
      if (okBtn.disabled) return;
      finish(input.value.trim());
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      } else if (e.key === 'Enter' && document.activeElement === input) {
        e.preventDefault();
        submit();
      }
    };

    input.addEventListener('input', syncDisabled);
    closeBtn.addEventListener('click', () => finish(null));
    cancelBtn.addEventListener('click', () => finish(null));
    okBtn.addEventListener('click', submit);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(null);
    });
    document.addEventListener('keydown', onKeyDown);

    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 30);
  });
}
