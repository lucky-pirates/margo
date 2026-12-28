// Small, safe Markdown renderer for model answers. All input is HTML-escaped first.
import { t } from './i18n.js';

const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(text) {
  const codes = [];
  let s = esc(text).replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  // Links are turned into HTML in one pass and parked as placeholders, so no later rule
  // can run over the generated tags and break out of an attribute.
  const links = [];
  const park = (html) => `\u0001${links.push(html) - 1}\u0001`;
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(^|[\s(])(https?:\/\/[^\s<)]+)/g,
    (_, label, url, pre, bare) =>
      label !== undefined
        ? park(`<a href="${url}" title="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`)
        : pre + park(`<a href="${bare}" target="_blank" rel="noopener noreferrer">${bare}</a>`),
  );
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>');
  return s
    .replace(/\u0001(\d+)\u0001/g, (_, i) => links[i])
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

export function renderMarkdown(src) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    const fence = line.match(/^\s*```\s*([\w+-]*)/);
    if (fence) {
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(
        `<div class="code-block"><div class="code-head"><span class="code-lang">${esc(fence[1] || t('code'))}</span></div><pre><code${fence[1] ? ` data-lang="${esc(fence[1])}"` : ''}>${esc(buf.join('\n'))}</code></pre></div>`,
      );
      continue;
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      i++;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(splitRow(lines[i++]));
      out.push(
        `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`,
      );
      continue;
    }

    if (/^\s*>/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${renderMarkdown(buf.join('\n'))}</blockquote>`);
      continue;
    }

    const listMatch = line.match(/^(\s*)([-*+]|\d+[.)])\s+/);
    if (listMatch) {
      const ordered = /\d/.test(listMatch[2]);
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (m && m[1].length <= listMatch[1].length && /\d/.test(m[2]) !== ordered) break;
        if (m) {
          items.push({ indent: m[1].length, text: m[3] });
          i++;
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1].text += ' ' + lines[i].trim();
          i++;
        } else if (!lines[i].trim() && continuesList(lines, i, listMatch[1].length, ordered)) i++;
        else break;
      }
      out.push(renderList(items, ordered, parseInt(listMatch[2], 10)));
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|\s*```|\s*>|\s*([-*+]|\d+[.)])\s+)/.test(lines[i])
    ) {
      para.push(lines[i++]);
    }
    out.push(`<p>${para.map(inline).join('<br>')}</p>`);
  }
  return out.join('\n');
}

/** Whether the next line with text is another item, so blank line `i` only separates the items of one list. */
function continuesList(lines, i, indent, ordered) {
  while (i < lines.length && !lines[i].trim()) i++;
  const m = lines[i]?.match(/^(\s*)([-*+]|\d+[.)])\s+/);
  if (!m) return false;
  if (m[1].length > indent) return true;
  // A number 1 starts a new list.
  return /\d/.test(m[2]) === ordered && parseInt(m[2], 10) !== 1;
}

/** `start` keeps the numbering when a paragraph splits a numbered list. */
function renderList(items, ordered, start = 1) {
  const tag = ordered ? 'ol' : 'ul';
  let html = ordered && start > 1 ? `<ol start="${start}">` : `<${tag}>`;
  const base = items[0]?.indent || 0;
  let j = 0;
  while (j < items.length) {
    const item = items[j];
    html += `<li>${inline(item.text)}`;
    j++;
    const nested = [];
    while (j < items.length && items[j].indent > base) nested.push(items[j++]);
    if (nested.length) html += renderList(nested, false);
    html += '</li>';
  }
  return html + `</${tag}>`;
}
