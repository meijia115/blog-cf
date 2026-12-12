/**
 * 公共前端组件 4：Markdown 快捷工具栏（MdToolbar / initMdToolbar）
 * 零内联 onclick，支持自动渲染标准工具栏或接管现有 [data-md-cmd] 按钮，
 * 兼容浏览器原生撤销栈与常用快捷键，供阶段 3 文章编辑器直接复用
 */
import { syPrompt } from './dialog.js';

const DEFAULT_LEFT_BUTTONS = [
  { cmd: 'bold', title: '粗体 (Ctrl+B)', html: '<b>B</b>' },
  { cmd: 'italic', title: '斜体 (Ctrl+I)', html: '<i>I</i>' },
  { cmd: 'strike', title: '删除线', html: '<s>S</s>' },
  { cmd: 'heading', title: '小标题（连续点击切换二级/三级/正文）', html: 'H' },
  { cmd: 'quote', title: '引用', html: '❝' },
  { cmd: 'ul', title: '无序列表', html: '<i class="ph ph-list-bullets" aria-hidden="true"></i>' },
  { cmd: 'ol', title: '有序列表', html: '<i class="ph ph-list-numbers" aria-hidden="true"></i>' },
  { cmd: 'task', title: '待办清单', html: '<i class="ph ph-check-square" aria-hidden="true"></i>' },
  { cmd: 'table', title: '插入表格', html: '<i class="ph ph-table" aria-hidden="true"></i>' },
  { cmd: 'code', title: '行内代码 / 代码块', html: '<i class="ph ph-code" aria-hidden="true"></i>' },
  { cmd: 'hr', title: '分割线', html: '—' },
  { cmd: 'link', title: '插入链接 (Ctrl+K)', html: '<i class="ph ph-link" aria-hidden="true"></i>' },
  { cmd: 'image', title: '插入图片', html: '<i class="ph ph-image" aria-hidden="true"></i> 图片' },
];

export class MdToolbar {
  constructor(options = {}) {
    this.textarea =
      typeof options.textarea === 'string'
        ? document.querySelector(options.textarea)
        : options.textarea;
    this.toolbar =
      typeof options.toolbar === 'string'
        ? document.querySelector(options.toolbar)
        : options.toolbar;
    this.hooks = options.hooks || {};
    this.extraRightButtons = options.extraRightButtons || [];

    if (this.toolbar && this.textarea) {
      if (options.autoRender !== false && this.toolbar.children.length === 0) {
        this.renderDefaultToolbar();
      }
      this.bindEvents();
    }
  }

  renderDefaultToolbar() {
    this.toolbar.classList.add('md-toolbar');
    const leftGroup = document.createElement('div');
    leftGroup.className = 'md-toolbar-group';

    for (const def of DEFAULT_LEFT_BUTTONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'md-toolbar-btn';
      btn.title = def.title;
      btn.setAttribute('data-md-cmd', def.cmd);
      btn.innerHTML = def.html;
      leftGroup.appendChild(btn);
    }
    this.toolbar.appendChild(leftGroup);

    if (this.extraRightButtons.length > 0) {
      const rightGroup = document.createElement('div');
      rightGroup.className = 'md-toolbar-group';
      for (const def of this.extraRightButtons) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `md-toolbar-btn ${def.className || ''}`.trim();
        btn.title = def.title || '';
        btn.setAttribute('data-md-cmd', def.cmd);
        btn.innerHTML = def.html;
        rightGroup.appendChild(btn);
      }
      this.toolbar.appendChild(rightGroup);
    }
  }

  bindEvents() {
    this.toolbar.addEventListener('click', (event) => {
      const btn = event.target instanceof Element ? event.target.closest('[data-md-cmd]') : null;
      if (!btn || !this.toolbar.contains(btn)) return;
      const cmd = btn.getAttribute('data-md-cmd');
      if (cmd) this.exec(cmd, btn);
    });

    this.textarea.addEventListener('keydown', (event) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        this.exec('bold');
      } else if (mod && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        this.exec('italic');
      } else if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        this.exec('link');
      } else if (mod && event.key.toLowerCase() === 's' && typeof this.hooks.onSave === 'function') {
        event.preventDefault();
        this.hooks.onSave();
      } else if (event.key === 'Tab' && !mod && !event.altKey) {
        event.preventDefault();
        this.replaceRange('  ', this.textarea.selectionStart, this.textarea.selectionEnd, 2, 2);
      }
    });
  }

  replaceRange(text, start, end, nextSelStart, nextSelEnd) {
    const ta = this.textarea;
    ta.focus();
    ta.setSelectionRange(start, end);
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, text);
    } catch {
      inserted = false;
    }
    if (!inserted) {
      ta.setRangeText(text, start, end, 'end');
    }
    const s = start + (nextSelStart ?? text.length);
    const e = start + (nextSelEnd ?? text.length);
    ta.setSelectionRange(s, e);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  wrapSelection(prefix, suffix, placeholder) {
    const ta = this.textarea;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end) || placeholder;
    const replacement = `${prefix}${selected}${suffix}`;
    this.replaceRange(
      replacement,
      start,
      end,
      prefix.length,
      prefix.length + selected.length
    );
  }

  prefixSelectedLines(prefix) {
    const ta = this.textarea;
    const value = ta.value;
    const lineStart = value.lastIndexOf('\n', Math.max(0, ta.selectionStart - 1)) + 1;
    const endIdx = ta.selectionEnd;
    const block = value.slice(lineStart, endIdx);
    const lines = block.split('\n');
    const transformed = lines
      .map((line, i) => {
        if (prefix === '1. ') return `${i + 1}. ${line.replace(/^\d+\.\s+/, '')}`;
        return line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`;
      })
      .join('\n');
    this.replaceRange(transformed, lineStart, endIdx, 0, transformed.length);
  }

  cycleHeading() {
    const ta = this.textarea;
    const value = ta.value;
    const lineStart = value.lastIndexOf('\n', Math.max(0, ta.selectionStart - 1)) + 1;
    let lineEnd = value.indexOf('\n', ta.selectionStart);
    if (lineEnd === -1) lineEnd = value.length;
    const line = value.slice(lineStart, lineEnd);

    let nextLine;
    if (line.startsWith('#### ')) nextLine = line.slice(5);
    else if (line.startsWith('### ')) nextLine = `#### ${line.slice(4)}`;
    else if (line.startsWith('## ')) nextLine = `### ${line.slice(3)}`;
    else if (line.startsWith('# ')) nextLine = `## ${line.slice(2)}`;
    else nextLine = `## ${line || '小标题'}`;

    this.replaceRange(nextLine, lineStart, lineEnd, nextLine.length, nextLine.length);
  }

  insertText(snippet) {
    const ta = this.textarea;
    this.replaceRange(snippet, ta.selectionStart, ta.selectionEnd, snippet.length, snippet.length);
  }

  async exec(cmd, triggerBtn) {
    if (typeof this.hooks[cmd] === 'function') {
      await this.hooks[cmd](this, triggerBtn);
      return;
    }

    switch (cmd) {
      case 'bold':
        this.wrapSelection('**', '**', '加粗文字');
        break;
      case 'italic':
        this.wrapSelection('*', '*', '斜体文字');
        break;
      case 'strike':
        this.wrapSelection('~~', '~~', '删除文字');
        break;
      case 'heading':
        this.cycleHeading();
        break;
      case 'quote':
        this.prefixSelectedLines('> ');
        break;
      case 'ul':
        this.prefixSelectedLines('- ');
        break;
      case 'ol':
        this.prefixSelectedLines('1. ');
        break;
      case 'task':
        this.prefixSelectedLines('- [ ] ');
        break;
      case 'code': {
        const ta = this.textarea;
        const selected = ta.value.slice(ta.selectionStart, ta.selectionEnd);
        if (!selected || selected.includes('\n')) {
          this.wrapSelection('\n```\n', '\n```\n', '在此输入代码');
        } else {
          this.wrapSelection('`', '`', 'code');
        }
        break;
      }
      case 'table':
        this.insertText('\n| 列一 | 列二 | 列三 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n');
        break;
      case 'hr':
        this.insertText('\n\n---\n\n');
        break;
      case 'link': {
        const ta = this.textarea;
        const selected = ta.value.slice(ta.selectionStart, ta.selectionEnd) || '链接文字';
        const url = await syPrompt('请输入目标链接地址：', {
          title: '插入链接',
          placeholder: 'https://example.com',
          okText: '插入',
        });
        if (!url) return;
        this.replaceRange(`[${selected}](${url})`, ta.selectionStart, ta.selectionEnd);
        break;
      }
      case 'image': {
        const url = await syPrompt('请输入图片链接地址：', {
          title: '插入图片',
          placeholder: 'https://...',
          okText: '插入',
        });
        if (!url) return;
        this.insertText(`\n![图片说明](${url})\n`);
        break;
      }
      default:
        break;
    }
  }
}

export function initMdToolbar(options) {
  return new MdToolbar(options);
}
