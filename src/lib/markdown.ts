/**
 * 零依赖安全 Markdown 渲染器（专为 Cloudflare Workers + 岁月古风排版定制）
 * - 自动转义原始 HTML，彻底免疫 XSS；严控链接与图片协议
 * - 支持标题锚点（供目录跟随高亮）、GFM 表格、任务清单、引用、分割线、围栏代码块（带复制按钮）
 * - 输出类名严格与 03-components.css 对齐（.sy-article-img-wrap / .code-lang-tag / .table-scroll-wrap / .task-list）
 */

export interface TocHeading {
  id: string;
  level: number;
  text: string;
}

export interface RenderedMarkdown {
  html: string;
  toc: TocHeading[];
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 安全注入 <script type="application/json"> 数据岛（防 </script> 闭合注入） */
export function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/-->/g, '--\\u003e');
}

function sanitizeHref(raw: string): string {
  const url = raw.trim();
  if (!url) return '#';
  if (/^(https?:\/\/|mailto:|\/|#|\.{1,2}\/)/i.test(url)) {
    return escapeHtml(url);
  }
  return '#';
}

function sanitizeImageSrc(raw: string): string {
  const url = raw.trim();
  if (!url) return '';
  if (/^(https?:\/\/|\/|\.{1,2}\/)/i.test(url)) {
    return escapeHtml(url);
  }
  return '';
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function renderImageHtml(alt: string, rawUrl: string, title?: string): string {
  const safeSrc = sanitizeImageSrc(rawUrl);
  if (!safeSrc) return escapeHtml(alt);
  const safeAlt = escapeHtml(alt);
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  const captionText = (title || alt || '').trim();
  const caption = captionText
    ? `<figcaption class="image-caption">${escapeHtml(captionText)}</figcaption>`
    : '';
  return `<figure><span class="sy-article-img-wrap sy-img-stage is-loading"><img src="${safeSrc}" alt="${safeAlt}"${titleAttr} loading="lazy" decoding="async" data-lightbox="post-img"></span>${caption}</figure>`;
}

/** 行内语法渲染：行内代码保护 → 图片 → 链接 → 粗斜体/删除线 → 自动链接 */
function renderInline(text: string): string {
  const tokens: string[] = [];
  const stash = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000T${idx}\u0000`;
  };

  // 1. 行内代码（支持双反引号与单反引号）
  let s = text.replace(/``([^`]+?)``|`([^`\n]+?)`/g, (_m, dbl: string, single: string) => {
    const code = dbl ?? single ?? '';
    return stash(`<code>${escapeHtml(code)}</code>`);
  });

  // 2. 转义剩余文本 HTML
  s = escapeHtml(s);

  // 3. Markdown 图片 ![alt](url "title")
  s = s.replace(
    /!\[([^\]]*)\]\(([^\s)]+)(?:\s+&quot;([^&]*)&quot;|\s+"([^"]*)")?\)/g,
    (_m, alt: string, url: string, t1?: string, t2?: string) => {
      return stash(renderImageHtml(alt, url.replace(/&amp;/g, '&'), t1 || t2));
    }
  );

  // 4. Markdown 链接 [text](url "title")
  s = s.replace(
    /\[([^\]]+)\]\(([^\s)]+)(?:\s+&quot;([^&]*)&quot;|\s+"([^"]*)")?\)/g,
    (_m, label: string, url: string, t1?: string, t2?: string) => {
      const cleanUrl = url.replace(/&amp;/g, '&');
      const href = sanitizeHref(cleanUrl);
      const isExternal = /^https?:\/\//i.test(cleanUrl);
      const extAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const titleAttr = t1 || t2 ? ` title="${escapeHtml(t1 || t2 || '')}"` : '';
      return stash(`<a href="${href}"${titleAttr}${extAttr}>${renderInlineNoLinks(label)}</a>`);
    }
  );

  // 5. 裸露链接 <https://...>
  s = s.replace(/&lt;(https?:\/\/[^\s&<>]+)&gt;/gi, (_m, rawUrl: string) => {
    const cleanUrl = rawUrl.replace(/&amp;/g, '&');
    const href = sanitizeHref(cleanUrl);
    return stash(`<a href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanUrl)}</a>`);
  });

  // 6. 强调、删除线与换行
  s = applyEmphasis(s);

  // 7. 还原占位符
  return s.replace(/\u0000T(\d+)\u0000/g, (_m, i: string) => tokens[Number(i)] ?? '');
}

function renderInlineNoLinks(alreadyEscaped: string): string {
  return applyEmphasis(alreadyEscaped);
}

function applyEmphasis(s: string): string {
  return s
    .replace(/\*\*\*([^*]+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+?)__/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
    .replace(/(^|[^a-zA-Z0-9])_([^_\n]+?)_(?=$|[^a-zA-Z0-9])/g, '$1<em>$2</em>')
    .replace(/~~([^~]+?)~~/g, '<del>$1</del>')
    .replace(/ {2,}\n/g, '<br>')
    .replace(/\n/g, '<br>');
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  let escaped = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (escaped) {
      cur += ch;
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !/^:?-+:?$/.test(trimmed)) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAligns(line: string): Array<'' | 'left' | 'center' | 'right'> {
  return splitTableRow(line).map((c) => {
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return '';
  });
}

function isBlockStart(lines: string[], idx: number): boolean {
  const line = lines[idx];
  if (/^\s*$/.test(line)) return true;
  if (/^\s*(`{3,}|~{3,})/.test(line)) return true;
  if (/^\s{0,3}#{1,6}\s+/.test(line)) return true;
  if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) return true;
  if (/^\s{0,3}>\s?/.test(line)) return true;
  if (/^\s*([-*+])\s+/.test(line)) return true;
  if (/^\s*\d+\.\s+/.test(line)) return true;
  if (line.includes('|') && idx + 1 < lines.length && isTableSeparator(lines[idx + 1])) {
    return true;
  }
  return false;
}

/** 渲染完整 Markdown 为安全 HTML，并返回目录节点列表 */
export function renderMarkdown(markdown: string): RenderedMarkdown {
  const src = (markdown || '').replace(/\r\n?/g, '\n');
  const lines = src.split('\n');
  const out: string[] = [];
  const toc: TocHeading[] = [];
  let headingSeq = 0;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // 1. 围栏代码块（类名对齐 03-components.css: .code-block-wrap / .code-lang-tag / .code-copy-btn）
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})\s*([^\s`~]*)/);
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const lang = (fenceMatch[2] || '').replace(/[^a-zA-Z0-9_+#.-]/g, '').slice(0, 24);
      const codeLines: string[] = [];
      i++;
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const codeHtml = escapeHtml(codeLines.join('\n'));
      const langLabel = lang ? `<span class="code-lang-tag">${escapeHtml(lang)}</span>` : '';
      const langClass = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      out.push(
        `<div class="code-block-wrap">${langLabel}<button type="button" class="code-copy-btn" data-action="copy-code"><i class="ph ph-copy" aria-hidden="true"></i> 复制</button><pre><code${langClass}>${codeHtml}</code></pre></div>`
      );
      continue;
    }

    // 2. 标题 H1–H6（为 H2/H3/H4 生成目录锚点，H1 作为文内主标同样赋锚点）
    const hMatch = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const innerHtml = renderInline(hMatch[2]);
      const plainText = stripTags(innerHtml);
      let idAttr = '';
      if (level >= 1 && level <= 4 && plainText) {
        headingSeq++;
        const id = `sec-${headingSeq}`;
        idAttr = ` id="${id}"`;
        toc.push({ id, level, text: plainText });
      }
      out.push(`<h${level}${idAttr}>${innerHtml}</h${level}>`);
      i++;
      continue;
    }

    // 3. 分割线
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // 4. 引用块（支持嵌套解析）
    if (/^\s{0,3}>\s?/.test(line)) {
      const qLines: string[] = [];
      while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i++;
      }
      const inner = renderMarkdown(qLines.join('\n'));
      out.push(`<blockquote>${inner.html}</blockquote>`);
      continue;
    }

    // 5. GFM 表格（类名对齐 .table-scroll-wrap / .text-center / .text-right）
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      const aligns = parseTableAligns(lines[i + 1]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thHtml = headers
        .map((cell, idx) => {
          const al = aligns[idx];
          const cls = al === 'center' || al === 'right' ? ` class="text-${al}"` : '';
          return `<th${cls}>${renderInline(cell)}</th>`;
        })
        .join('');
      const bodyHtml = rows
        .map((row) => {
          const tds = headers
            .map((_h, idx) => {
              const al = aligns[idx];
              const cls = al === 'center' || al === 'right' ? ` class="text-${al}"` : '';
              return `<td${cls}>${renderInline(row[idx] ?? '')}</td>`;
            })
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');
      out.push(
        `<div class="table-scroll-wrap"><table><thead><tr>${thHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`
      );
      continue;
    }

    // 6. 无序/有序列表（含任务清单 - [ ] / - [x]，对齐 .task-list / .task-item / .task-box / .task-done）
    const ulMatch = line.match(/^\s*([-*+])\s+(.+)$/);
    const olMatch = line.match(/^\s*(\d+)\.\s+(.+)$/);
    if (ulMatch || olMatch) {
      const isOrdered = Boolean(olMatch);
      const tag = isOrdered ? 'ol' : 'ul';
      const items: string[] = [];
      let hasTaskItem = false;
      while (i < lines.length) {
        const cur = lines[i];
        const m = isOrdered ? cur.match(/^\s*\d+\.\s+(.+)$/) : cur.match(/^\s*[-*+]\s+(.+)$/);
        if (!m) break;
        let itemText = m[1];
        i++;
        while (
          i < lines.length &&
          !/^\s*$/.test(lines[i]) &&
          /^\s{2,}/.test(lines[i]) &&
          !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])
        ) {
          itemText += `\n${lines[i].trim()}`;
          i++;
        }
        const taskMatch = !isOrdered ? itemText.match(/^\[([ xX])\]\s+([\s\S]+)$/) : null;
        if (taskMatch) {
          hasTaskItem = true;
          const checked = taskMatch[1].toLowerCase() === 'x';
          items.push(
            `<li class="task-item${checked ? ' task-done' : ''}"><span class="task-box" aria-hidden="true"></span><span>${renderInline(taskMatch[2])}</span></li>`
          );
        } else {
          items.push(`<li>${renderInline(itemText)}</li>`);
        }
      }
      const listCls = !isOrdered && hasTaskItem ? ' class="task-list"' : '';
      out.push(`<${tag}${listCls}>${items.join('')}</${tag}>`);
      continue;
    }

    // 7. 普通段落（若整段仅为单张图片，直接输出 figure 不套 <p>）
    const pLines: string[] = [];
    while (i < lines.length && !isBlockStart(lines, i)) {
      pLines.push(lines[i]);
      i++;
    }
    const rawPara = pLines.join('\n').trim();
    if (!rawPara) continue;
    const rendered = renderInline(rawPara);
    if (/^<figure>[\s\S]*<\/figure>$/.test(rendered.trim())) {
      out.push(rendered);
    } else {
      out.push(`<p>${rendered}</p>`);
    }
  }

  return { html: out.join('\n'), toc };
}

/** 检测已缓存的 content_html 是否使用了阶段 3 初版的旧类名，用于触发实时重渲染兼容 */
export function hasLegacyMarkdownClasses(html: string): boolean {
  if (!html) return true;
  return (
    html.includes('sy-img-figure') ||
    html.includes('sy-img-skeleton') ||
    html.includes('sy-img-caption') ||
    html.includes('code-block-head') ||
    html.includes('code-lang-badge') ||
    html.includes('md-table-wrap') ||
    html.includes('md-task-list') ||
    html.includes('md-task-item')
  );
}

/** 从已渲染 HTML 提取目录节点（修复 m[3] 标题文本提取） */
export function extractTocFromHtml(html: string): TocHeading[] {
  const toc: TocHeading[] = [];
  const re = /<h([1-4])\s+id="(sec-\d+)">([\s\S]*?)<\/h\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html || '')) !== null) {
    const text = stripTags(m[3]);
    if (text) {
      toc.push({
        level: Number(m[1]),
        id: m[2],
        text,
      });
    }
  }
  return toc;
}

/** 统计文章字数（中文汉字按字计、英文/数字按词计）与预计阅读分钟数 */
export function countArticleWords(markdown: string): { words: number; minutes: number } {
  const plain = (markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~\-|]/g, ' ');

  const cjk = (plain.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latin = (plain.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[a-zA-Z0-9]+/g) || []).length;
  const words = cjk + latin;
  const minutes = Math.max(1, Math.ceil(words / 300));
  return { words, minutes };
}

/** 从 Markdown 正文自动摘取纯文本摘要（不超过 maxLen 字符） */
export function extractExcerpt(markdown: string, maxLen = 140): string {
  const plain = (markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[`*_~>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const chars = Array.from(plain);
  if (chars.length <= maxLen) return plain;
  return `${chars.slice(0, maxLen).join('').trim()}…`;
}
