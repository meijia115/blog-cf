/**
 * 公共前端组件 3：多列可排序文件表格（SortableTable / initSortableTable）
 * 支持 text（中文自然排序）、number、size（自动解析 KB/MB/GB）、date 四种排序类型
 * 自动识别 data-sort-key / data-sort-type / data-sort-val，供网盘、文章、备份记录等列表复用
 */

const zhCollator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });

function parseHumanSize(val) {
  const num = Number(val);
  if (!Number.isNaN(num) && String(val).trim() !== '') return num;
  const match = String(val || '')
    .trim()
    .match(/^([\d.]+)\s*(b|kb|mb|gb|tb)?$/i);
  if (!match) return 0;
  const n = parseFloat(match[1]);
  const unit = (match[2] || 'b').toLowerCase();
  const factor = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 }[unit] || 1;
  return n * factor;
}

function parseDateValue(val) {
  const raw = String(val || '').trim();
  if (!raw) return 0;
  const num = Number(raw);
  if (!Number.isNaN(num) && raw.length >= 10) return num;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw) ? raw.replace(' ', 'T') : raw;
  const ts = Date.parse(normalized);
  return Number.isNaN(ts) ? 0 : ts;
}

function compareValues(a, b, type) {
  if (type === 'number') {
    return (parseFloat(a) || 0) - (parseFloat(b) || 0);
  }
  if (type === 'size') {
    return parseHumanSize(a) - parseHumanSize(b);
  }
  if (type === 'date') {
    return parseDateValue(a) - parseDateValue(b);
  }
  return zhCollator.compare(String(a || ''), String(b || ''));
}

export class SortableTable {
  constructor(tableEl, options = {}) {
    this.table = typeof tableEl === 'string' ? document.querySelector(tableEl) : tableEl;
    this.options = options;
    this.activeKey = options.defaultKey || '';
    this.activeDir = options.defaultDir === 'asc' ? 'asc' : 'desc';
    this.headers = [];

    if (this.table) {
      this.bindHeaders();
      if (this.activeKey) {
        this.sortBy(this.activeKey, this.activeDir);
      }
    }
  }

  bindHeaders() {
    const ths = Array.from(this.table.querySelectorAll('thead th[data-sort-key]'));
    this.headers = ths.map((th) => {
      const colIndex = Array.from(th.parentElement.children).indexOf(th);
      const key = th.getAttribute('data-sort-key') || '';
      const type = th.getAttribute('data-sort-type') || 'text';

      th.classList.add('th-sortable');
      th.setAttribute('aria-sort', 'none');
      if (!th.querySelector('.sort-ico')) {
        const ico = document.createElement('i');
        ico.className = 'ph ph-arrows-down-up sort-ico';
        ico.setAttribute('aria-hidden', 'true');
        th.appendChild(ico);
      }

      th.addEventListener('click', () => {
        const nextDir = this.activeKey === key && this.activeDir === 'asc' ? 'desc' : 'asc';
        this.sortBy(key, nextDir);
      });

      return { th, colIndex, key, type };
    });
  }

  sortBy(key, dir = 'asc') {
    if (!this.table) return;
    const header = this.headers.find((h) => h.key === key);
    if (!header) return;

    this.activeKey = key;
    this.activeDir = dir === 'desc' ? 'desc' : 'asc';

    for (const h of this.headers) {
      const ico = h.th.querySelector('.sort-ico');
      h.th.classList.remove('is-sort-asc', 'is-sort-desc');
      if (h.key === key) {
        h.th.classList.add(this.activeDir === 'asc' ? 'is-sort-asc' : 'is-sort-desc');
        h.th.setAttribute('aria-sort', this.activeDir === 'asc' ? 'ascending' : 'descending');
        if (ico) {
          ico.className =
            this.activeDir === 'asc'
              ? 'ph ph-arrow-up sort-ico'
              : 'ph ph-arrow-down sort-ico';
        }
      } else {
        h.th.setAttribute('aria-sort', 'none');
        if (ico) ico.className = 'ph ph-arrows-down-up sort-ico';
      }
    }

    const tbody = this.table.querySelector('tbody');
    if (!tbody) return;

    const allRows = Array.from(tbody.querySelectorAll('tr'));
    const emptyRows = allRows.filter((r) => r.hasAttribute('data-empty-row'));
    const pinnedRows = allRows.filter((r) => r.hasAttribute('data-pin-top'));
    const sortableRows = allRows.filter(
      (r) => !r.hasAttribute('data-empty-row') && !r.hasAttribute('data-pin-top')
    );

    if (sortableRows.length > 1) {
      const factor = this.activeDir === 'asc' ? 1 : -1;
      sortableRows.sort((rowA, rowB) => {
        const cellA = rowA.children[header.colIndex];
        const cellB = rowB.children[header.colIndex];
        const valA = cellA
          ? cellA.getAttribute('data-sort-val') ?? cellA.textContent?.trim() ?? ''
          : '';
        const valB = cellB
          ? cellB.getAttribute('data-sort-val') ?? cellB.textContent?.trim() ?? ''
          : '';
        return compareValues(valA, valB, header.type) * factor;
      });

      const frag = document.createDocumentFragment();
      for (const r of pinnedRows) frag.appendChild(r);
      for (const r of sortableRows) frag.appendChild(r);
      for (const r of emptyRows) frag.appendChild(r);
      tbody.appendChild(frag);
    }

    if (typeof this.options.onSort === 'function') {
      this.options.onSort({ key: this.activeKey, dir: this.activeDir });
    }
  }

  /** 动态更新 tbody 后调用，按当前激活列重新保持排序 */
  refresh() {
    if (this.activeKey) {
      this.sortBy(this.activeKey, this.activeDir);
    }
  }
}

export function initSortableTable(tableEl, options = {}) {
  return new SortableTable(tableEl, options);
}
