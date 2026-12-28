// An answer laid out for paper. The browser's own printing makes the PDF, so no library is needed.
import { describeAnswer, fileNameOf } from '../lib/export-answer.js';
import { applyI18n, locale, setLang, t } from '../lib/i18n.js';
import { renderMarkdown } from '../lib/markdown.js';
import { loadModelInfo } from '../lib/providers.js';
import { getConversation, getSettings } from '../lib/storage.js';
import { linkTimes } from '../lib/video-times.js';
import { $ } from '../ui/dom.js';

function make(tag, className, ...children) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  n.append(...children);
  return n;
}

function makeLink(text, url) {
  const a = make('a', '', text);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function detailList(details) {
  const list = make('dl', 'details');
  for (const d of details) list.append(make('dt', '', d.label), make('dd', '', d.url ? makeLink(d.text, d.url) : d.text));
  return list;
}

function coverPage(answer, showDetails) {
  const cover = make('section', 'cover');
  const top = make('div', 'cover-top', make('div', 'cover-title', answer.title));
  if (answer.subtitle) top.append(make('div', 'cover-subtitle', answer.subtitle));
  // The date stays on the title page also without the other details.
  const date = make('div', 'cover-date', answer.time.toLocaleDateString(locale(), { dateStyle: 'long' }));
  cover.append(top, make('div', 'cover-bottom', showDetails ? detailList(answer.details) : date));
  return cover;
}

function bodyOf(answer) {
  const body = make('section', 'flow body');
  body.innerHTML = renderMarkdown(answer.body);
  if (answer.video) linkTimes(body, answer.video);
  if (answer.sources.length) {
    const items = answer.sources.map((s) => make('li', '', s.web ? makeLink(s.title, s.url) : s.title));
    body.append(make('h2', '', t('Sources')), make('ol', 'source-list', ...items));
  }
  return body;
}

/** The headings of the two highest levels used, as { node, level, id }. */
function headingsOf(body) {
  const all = [...body.querySelectorAll(':scope > :is(h1, h2, h3, h4)')].filter((h) => h.textContent.trim());
  const levels = [...new Set(all.map((h) => Number(h.tagName[1])))].sort().slice(0, 2);
  return all
    .filter((h) => levels.includes(Number(h.tagName[1])))
    .map((node, i) => {
      node.id = `heading-${i + 1}`;
      return { node, id: node.id, level: levels.indexOf(Number(node.tagName[1])) };
    });
}

function contentsPage(headings) {
  const page = make('section', 'flow contents', make('h1', '', t('Contents')));
  for (const h of headings) {
    const a = make('a', `level-${h.level}`, make('span', 'name', h.node.textContent), make('span', 'dots'), make('span', 'number', '0'));
    a.href = `#${h.id}`;
    page.append(a);
  }
  return page;
}

/**
 * Browsers cannot put page numbers into a table of contents by themselves. Columns of the size of a page break
 * the text by the same rules as paper does, so the column a heading falls into tells its page.
 * Printing rounds sizes a little differently, so the columns are a bit lower than the paper and every block that
 * starts a column is told to start a page, too: the pages then cannot come out different.
 * Returns { pages, pageOf(node) } counted from 0.
 */
function measure(section) {
  const box = make('div', 'measuring');
  section.replaceWith(box);
  box.append(section);
  const { left, width } = box.getBoundingClientRect();
  const columnOf = (node, end = false) => Math.floor((node.getClientRects()[end ? node.getClientRects().length - 1 : 0].left - left + 1) / width);
  // On paper the head of a table is repeated on each of its pages and never left alone at the end of one.
  for (const table of section.querySelectorAll('table')) {
    const head = table.tHead.rows[0];
    const rows = [...table.tBodies[0].rows];
    if (rows.length && columnOf(rows[0]) !== columnOf(head)) table.classList.add('column-start');
    rows.forEach((row, i) => {
      if (!i || columnOf(row) === columnOf(rows[i - 1])) return;
      const copy = head.cloneNode(true);
      copy.className = 'column-start repeated-head'; // stays for the preview, hidden on paper
      row.before(copy);
    });
  }
  const pages = section.getClientRects().length;
  const found = new Map([...section.querySelectorAll('[id^="heading-"]')].map((h) => [h, columnOf(h)]));
  const blocks = [...section.children];
  const starts = blocks.filter((block, i) => i && columnOf(block) > columnOf(blocks[i - 1], true));
  box.replaceWith(section);
  starts.forEach((block) => block.classList.add('page-start'));
  return { pages, pageOf: (node) => found.get(node) };
}

function paddingOf(node) {
  const style = getComputedStyle(node);
  return parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
}

/** Page numbers for paper (the preview has them on its sheets): one block for each page, over the text. */
function pageNumbers(from, to) {
  const box = make('div', 'page-numbers');
  for (let n = 1; n <= to; n++) box.append(make('span', '', n < from ? '' : String(n)));
  return box;
}

/** Shows a measured section in the preview as separate sheets of the real size, numbered from `first` (0 = no numbers). */
function onSheets(section, pages, first) {
  const sheets = make('div', 'sheets');
  for (let i = 0; i < pages; i++) {
    const sheet = make('div', 'sheet', first ? make('span', '', String(first + i)) : '');
    sheet.style.setProperty('--index', i);
    sheets.append(sheet);
  }
  const box = make('div', 'pages');
  section.replaceWith(box);
  box.append(sheets, make('div', 'columns', section));
  box.style.setProperty('--count', pages);
}

/** The paper: A4 unless the user asked the AI for another size. */
function setPageSize([width, height]) {
  const style = document.documentElement.style;
  style.setProperty('--page-width', `${width}mm`);
  style.setProperty('--page-height', `${height}mm`);
  style.setProperty('--margin', `${Math.min(22, Math.min(width, height) * 0.105).toFixed(1)}mm`);
  // @page does not know variables.
  document.head.append(make('style', '', `@page { size: ${width}mm ${height}mm; margin: 0; }`));
}

function render(answer) {
  const show = { cover: $('show-cover').checked, contents: $('show-contents').checked, details: $('show-details').checked };
  const root = $('document');
  root.textContent = '';
  const body = bodyOf(answer);
  const headings = headingsOf(body);
  $('show-contents').disabled = headings.length < 2;
  if (!show.cover) {
    const head = make('div', 'heading', make('div', 'title', answer.title));
    if (answer.subtitle) head.append(make('div', 'subtitle', answer.subtitle));
    if (show.details) head.append(detailList(answer.details));
    body.prepend(head);
  }
  const contents = show.contents && headings.length > 1 ? contentsPage(headings) : null;
  if (show.cover) root.append(coverPage(answer, show.details));
  if (contents) root.append(contents);
  root.append(body);

  // Anything wider than the text would make the browser shrink the whole document.
  for (const table of body.querySelectorAll('table')) table.classList.toggle('tight', table.offsetWidth > table.parentElement.clientWidth - paddingOf(table.parentElement));
  const contentsAt = show.cover ? 2 : 1;
  const contentsPages = contents ? measure(contents).pages : 0;
  const first = contentsAt + contentsPages;
  const { pages, pageOf } = measure(body);
  if (contents) {
    const numbers = contents.querySelectorAll('.number');
    headings.forEach((h, i) => (numbers[i].textContent = first + pageOf(h.node)));
  }
  const last = first + pages - 1;
  if (contents) onSheets(contents, contentsPages, contentsAt);
  onSheets(body, pages, last > 1 ? first : 0);
  if (last > 1) root.append(pageNumbers(contentsAt, last));
}

async function init() {
  const settings = await getSettings();
  setLang(settings.uiLanguage);
  applyI18n();
  const query = new URLSearchParams(location.search);
  const conv = await getConversation(query.get('chat'));
  const msg = conv?.messages.find((m) => m.responses?.some((r) => r.id === query.get('answer')));
  const r = msg?.responses.find((x) => x.id === query.get('answer'));
  if (!r?.content) {
    $('missing').classList.remove('hidden');
    document.querySelector('.toolbar').classList.add('hidden');
    return;
  }
  document.documentElement.lang = settings.language && settings.language !== 'auto' ? settings.language : settings.uiLanguage;
  const answer = describeAnswer(conv, msg, r, await loadModelInfo());
  document.title = fileNameOf(answer); // the browser offers it as the name of the PDF
  $('show-cover').checked = answer.isDocument;
  $('show-contents').checked = answer.isDocument;
  $('show-details').checked = !answer.isDocument;
  setPageSize(answer.page);
  await document.fonts.ready;
  render(answer);
  for (const id of ['show-cover', 'show-contents', 'show-details']) $(id).addEventListener('change', () => render(answer));
  $('print').addEventListener('click', () => window.print());
}

init();
