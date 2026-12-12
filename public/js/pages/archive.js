/**
 * 前台文章归档时间轴交互脚本（纯 ES Module）
 * - 自定义宣纸年份下拉跳转（若目标年份尚在懒加载队列中，自动连续展开直至该年份再平滑定位）
 * - IntersectionObserver 滚动分批展开 <template class="archive-batch">，并智能合并跨批同年分组
 */

function initArchivePage() {
  const timeline = document.getElementById('archive-timeline');
  const sentinel = document.getElementById('archive-sentinel');
  const dropdown = document.getElementById('archive-dropdown');
  const trigger = document.getElementById('archive-dropdown-btn');
  const menu = document.getElementById('archive-year-menu');
  const label = document.getElementById('archive-dropdown-label');

  let loadedCount = Number(sentinel?.getAttribute('data-loaded') || 0);
  const totalCount = Number(sentinel?.getAttribute('data-total') || 0);

  const updateSentinel = () => {
    if (!sentinel) return;
    const remain = document.querySelectorAll('template.archive-batch').length;
    sentinel.setAttribute('data-loaded', String(loadedCount));
    if (remain === 0) {
      sentinel.classList.remove('is-loading');
      sentinel.innerHTML =
        `<i class="ph ph-seal-check" aria-hidden="true"></i> <span>已展至长卷尽头（共 ${totalCount} 项）</span>`;
    } else {
      sentinel.classList.add('is-loading');
      sentinel.innerHTML =
        `<i class="ph ph-scroll" aria-hidden="true"></i> <span>向下滚动继续展卷（已展 ${loadedCount} / ${totalCount} 项）</span>`;
    }
  };

  const revealNextBatch = () => {
    if (!timeline) return false;
    const tpl = document.querySelector('template.archive-batch');
    if (!(tpl instanceof HTMLTemplateElement)) {
      updateSentinel();
      return false;
    }

    const batchItems = Number(tpl.getAttribute('data-items') || 0);
    const frag = tpl.content.cloneNode(true);
    const nodes = Array.from(frag.childNodes);

    for (const node of nodes) {
      if (node instanceof HTMLElement && node.classList.contains('year-cont')) {
        const targetYearId = node.getAttribute('data-append-to') || '';
        const targetYearSection = targetYearId ? document.getElementById(targetYearId) : null;
        const entriesBox = targetYearSection?.querySelector('.year-entries');
        if (entriesBox) {
          while (node.firstChild) {
            entriesBox.appendChild(node.firstChild);
          }
          continue;
        }
      }
      timeline.appendChild(node);
    }

    tpl.remove();
    loadedCount = Math.min(totalCount || loadedCount + batchItems, loadedCount + batchItems);
    updateSentinel();
    return true;
  };

  // 点击底部状态条作为手动加载兜底
  if (sentinel) {
    sentinel.addEventListener('click', () => {
      if (sentinel.classList.contains('is-loading')) {
        revealNextBatch();
      }
    });
  }

  // 滚动分批懒加载
  if (sentinel && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            if (!revealNextBatch()) {
              observer.disconnect();
            }
          }
        }
      },
      { rootMargin: '260px 0px' }
    );
    observer.observe(sentinel);
  } else {
    while (revealNextBatch()) {
      // 无 IntersectionObserver 时直接全部展开
    }
  }

  // 自定义宣纸年份下拉菜单与按需展开跳转
  if (dropdown && trigger && menu) {
    const closeMenu = () => {
      dropdown.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
    };

    const openMenu = () => {
      dropdown.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
    };

    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      if (dropdown.classList.contains('is-open')) {
        closeMenu();
      } else {
        openMenu();
      }
    });

    menu.addEventListener('click', (event) => {
      const opt = event.target instanceof Element ? event.target.closest('.archive-dropdown-opt') : null;
      if (!opt) return;

      const targetId = opt.getAttribute('data-target') || '';
      const displayLabel = opt.getAttribute('data-label') || opt.getAttribute('data-year') || '';
      if (!targetId) return;

      if (label && displayLabel) label.textContent = displayLabel;
      for (const item of menu.querySelectorAll('.archive-dropdown-opt')) {
        const active = item === opt;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      closeMenu();

      let targetEl = document.getElementById(targetId);
      while (!targetEl && revealNextBatch()) {
        targetEl = document.getElementById(targetId);
      }
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    document.addEventListener('click', (event) => {
      if (dropdown.classList.contains('is-open') && !dropdown.contains(event.target)) {
        closeMenu();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dropdown.classList.contains('is-open')) {
        closeMenu();
      }
    });
  }
}

initArchivePage();
