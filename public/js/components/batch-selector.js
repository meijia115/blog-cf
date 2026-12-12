/**
 * 公共前端组件 5：批量全选与半选（indeterminate）联动管理器（BatchSelector / initBatchSelector）
 * 支持动态列表事件委托、全选/反选、半选态精确同步、Shift 区间连选与批量操作栏显隐，
 * 供阶段 3～5 文章、相册、网盘、留言、导航后台批量操作直接复用
 */

export class BatchSelector {
  constructor(options = {}) {
    this.container =
      typeof options.container === 'string'
        ? document.querySelector(options.container)
        : options.container || document;
    this.selectAllEl =
      typeof options.selectAll === 'string'
        ? document.querySelector(options.selectAll)
        : options.selectAll || null;
    this.itemSelector = options.itemSelector || 'input[type="checkbox"][data-batch-item]';
    this.countEl =
      typeof options.countEl === 'string'
        ? document.querySelector(options.countEl)
        : options.countEl || null;
    this.barEl =
      typeof options.barEl === 'string'
        ? document.querySelector(options.barEl)
        : options.barEl || null;
    this.onChange = typeof options.onChange === 'function' ? options.onChange : null;
    this.lastClicked = null;

    this.bindEvents();
    this.sync();
  }

  getItems() {
    if (!this.container) return [];
    return Array.from(this.container.querySelectorAll(this.itemSelector)).filter(
      (el) => !el.disabled
    );
  }

  getSelectedElements() {
    return this.getItems().filter((el) => el.checked);
  }

  getSelectedIds() {
    return this.getSelectedElements()
      .map((el) => el.getAttribute('data-batch-id') ?? el.value)
      .filter((v) => v !== null && v !== '');
  }

  bindEvents() {
    if (this.selectAllEl) {
      this.selectAllEl.addEventListener('change', () => {
        const checked = Boolean(this.selectAllEl.checked);
        for (const item of this.getItems()) {
          item.checked = checked;
        }
        this.lastClicked = null;
        this.sync();
      });
    }

    if (this.container) {
      this.container.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || !target.matches(this.itemSelector)) return;

        if (event.shiftKey && this.lastClicked && this.lastClicked !== target) {
          const items = this.getItems();
          const idxA = items.indexOf(this.lastClicked);
          const idxB = items.indexOf(target);
          if (idxA !== -1 && idxB !== -1) {
            const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
            for (let i = start; i <= end; i++) {
              items[i].checked = target.checked;
            }
          }
        }
        this.lastClicked = target;
        this.sync();
      });
    }
  }

  clear() {
    for (const item of this.getItems()) {
      item.checked = false;
    }
    this.lastClicked = null;
    this.sync();
  }

  selectAll() {
    for (const item of this.getItems()) {
      item.checked = true;
    }
    this.sync();
  }

  /** 同步全选框 checked / indeterminate 状态、计数徽章与批量操作栏显隐 */
  sync() {
    const items = this.getItems();
    const checkedCount = items.filter((el) => el.checked).length;
    const total = items.length;

    if (this.selectAllEl) {
      this.selectAllEl.disabled = total === 0;
      this.selectAllEl.checked = total > 0 && checkedCount === total;
      this.selectAllEl.indeterminate = checkedCount > 0 && checkedCount < total;
    }

    if (this.countEl) {
      this.countEl.textContent = `已选 ${checkedCount} 项`;
    }

    if (this.barEl) {
      this.barEl.classList.toggle('hidden', checkedCount === 0);
    }

    if (this.onChange) {
      this.onChange(this.getSelectedIds(), {
        checkedCount,
        total,
        allSelected: total > 0 && checkedCount === total,
        indeterminate: checkedCount > 0 && checkedCount < total,
      });
    }
  }
}

export function initBatchSelector(options) {
  return new BatchSelector(options);
}
