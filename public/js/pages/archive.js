/**
 * 前台文章归档时间轴交互脚本（纯 ES Module）
 * - 自定义宣纸年份下拉跳转（若目标年份尚在懒加载队列中，自动展开至该年份再平滑定位）
 * - IntersectionObserver 滚动分批展开 <template class="archive-batch">
 */

function initArchivePage() {
  const timeline = document.getElementById('archive-timeline');
  const sentinel = document.getElementById('archive-sentinel');
  const trigger = document.getElementById('archive-year-trigger');
  const menu = document.getElementById('archive-year-menu');
  const label = document.getElementById('archive-year-label');

  const getPendingTemplates = () => Array.from(document.querySelectorAll('template.archive-batch'));

  const updateSentinel = () => {
    if (!sentinel) return;
    const remain = getPendingTemplates().length;
    if (remain === 0) {
      sentinel.classList.add('is-done');
      sentinel.textContent = '—— 卷尾已至，岁月可期 ——';
    }
  };

  const revealNextBatch = () => {
    if (!timeline) return false;
    const tpl = document.querySelector('template.archive-batch');
    if (!(tpl instanceof HTMLTemplateElement)) {
      updateSentinel();
      return false;
    }
    timeline.appendChild(tpl.content.cloneNode(true));
    tpl.remove();
    updateSentinel();
    return true;
  };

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
      { rootMargin: '280px 0px' }
    );
    observer.observe(sentinel);
  } else {
    // 兜底：无 IntersectionObserver 时直接全部展开
    while (revealNextBatch()) {
      // expand all
    }
  }

  // 年份下拉菜单与按需展开跳转
  if (trigger && menu) {
    const closeMenu = () => {
      menu.classList.add('hidden');
      trigger.setAttribute('aria-expanded', 'false');
    };

    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      const willOpen = menu.classList.contains('hidden');
      menu.classList.toggle('hidden', !willOpen);
      trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    menu.addEventListener('click', (event) => {
      const opt = event.target instanceof Element ? event.target.closest('[data-jump-year]') : null;
      if (!opt) return;
      const year = opt.getAttribute('data-jump-year');
      if (!year) return;
      if (label) label.textContent = `${year} 年`;
      closeMenu();

      // 若目标年份节点尚未挂载，连续展开批次直到出现
      let targetEl = document.getElementById(`archive-year-${year}`);
      while (!targetEl && revealNextBatch()) {
        targetEl = document.getElementById(`archive-year-${year}`);
      }
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    document.addEventListener('click', (event) => {
      if (!menu.classList.contains('hidden') && !menu.contains(event.target) && !trigger.contains(event.target)) {
        closeMenu();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenu();
    });
  }
}

initArchivePage();
