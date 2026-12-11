/**
 * 动态生成站点朱砂阳文印 SVG（用于 /favicon.svg）
 */
const DEFAULT_SEAL = '岁';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function getSealChar(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_SEAL;
  return Array.from(trimmed)[0] || DEFAULT_SEAL;
}

export function renderSealSvg(raw?: string): string {
  const char = escapeXml(getSealChar(raw));
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">',
    '  <rect x="2" y="2" width="60" height="60" rx="10" fill="#8b3a3a"/>',
    '  <rect x="7" y="7" width="50" height="50" rx="6" fill="none" stroke="#f7f1e3" stroke-width="2" stroke-opacity="0.92"/>',
    `  <text x="32" y="33" text-anchor="middle" dominant-baseline="central" fill="#f7f1e3" font-family="'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', 'LXGW WenKai Screen', 'STKaiti', 'KaiTi', serif" font-size="34" font-weight="700">${char}</text>`,
    '</svg>',
    '',
  ].join('\n');
}
