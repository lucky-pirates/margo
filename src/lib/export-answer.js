// One answer as a Markdown file or as data for the PDF page (src/print/).
import { answerLabel, pagesOf, videoFor } from './answers.js';
import { documentIn, pageSize } from './documents.js';
import { getHandle, setHandle, deleteHandle, folderAccess, writeFile } from './folder-handles.js';
import { locale, t } from './i18n.js';
import { answerCost, formatCost } from './providers.js';
import { dayKey } from './spending.js';
import { timesToMarkdown } from './video-times.js';

const isWeb = (url) => /^https?:\/\//i.test(url || '');
const oneLine = (text) => (text || '').replace(/\s+/g, ' ').trim();
/** Markdown marks that would format a heading are of no use in a title. */
const plainHeading = (text) => oneLine(text.replace(/\s#+\s*$/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]|__|~~/g, ''));

/** The id of an answer holds the time it was asked. */
function timeOf(r, conv) {
  const time = parseInt(String(r.id).split('-')[1], 36);
  return new Date(time > 0 && time <= Date.now() ? time : conv.updated);
}

/**
 * Everything the exports need about one answer: { title, subtitle, body, isDocument, page, time, details, sources, video }.
 * `details` are rows { label, text, url } about where the answer comes from.
 */
export function describeAnswer(conv, msg, r, modelInfo) {
  const question = conv.messages[conv.messages.indexOf(msg) - 1] || {};
  const pages = pagesOf(question);
  const doc = documentIn(r.content);
  let body = doc ? doc.body : r.content.trim();

  const about = pages.map((p) => p.title).filter(Boolean).join(', ');
  const asked = oneLine(question.content);
  let title = oneLine(question.label ? [question.label, about].filter(Boolean).join(': ') : asked).slice(0, 100) || conv.title;
  const heading = body.match(/^#\s+(.+)(?:\n|$)/);
  if (heading && plainHeading(heading[1])) {
    title = plainHeading(heading[1]);
    body = body.slice(heading[0].length).trim();
  }

  const time = timeOf(r, conv);
  const cost = answerCost(modelInfo, r);
  const details = pages.map((p) => ({ label: t('Page'), text: oneLine(p.title) || p.url, url: isWeb(p.url) ? p.url : null }));
  if (!question.label && asked && asked !== title) details.push({ label: t('Question'), text: asked });
  details.push({ label: t('Date'), text: time.toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' }) });
  details.push({ label: t('Model'), text: answerLabel(modelInfo, r) });
  details.push({ label: t('Price'), text: cost == null ? t('price unknown') : formatCost(cost) });
  return {
    title,
    subtitle: doc?.subtitle || '',
    body,
    isDocument: !!doc,
    page: pageSize(doc?.page),
    time,
    details,
    sources: (r.sources || []).map((s) => ({ title: oneLine(s.title) || s.url, url: s.url, web: isWeb(s.url) })),
    video: videoFor(conv.messages, msg),
  };
}

/** Text from a page or a provider inside our own Markdown: it must not start a link or other formatting. */
const escapeMd = (text) => text.replace(/[\\`*_[\]<>]/g, '\\$&');
const link = (text, url) => `[${escapeMd(text)}](${url.replace(/[\s()<>]/g, encodeURIComponent).replace(/\(/g, '%28').replace(/\)/g, '%29')})`;

export function answerToMarkdown(answer) {
  const { title, subtitle, body, details, sources, video } = answer;
  const parts = [`# ${escapeMd(title)}`];
  if (subtitle) parts.push(`*${escapeMd(subtitle)}*`);
  parts.push(details.map((d) => `- **${d.label}:** ${d.url ? link(d.text, d.url) : escapeMd(d.text)}`).join('\n'));
  parts.push('---');
  // Code samples are left alone: a time in them is not a time of the video.
  parts.push(video ? body.split(/(```[\s\S]*?(?:```|$))/).map((part, i) => (i % 2 ? part : timesToMarkdown(part, video))).join('') : body);
  if (sources.length) {
    parts.push(`## ${t('Sources')}`);
    parts.push(sources.map((s, i) => `${i + 1}. ${s.web ? link(s.title, s.url) : escapeMd(s.title)}`).join('\n'));
  }
  return `${parts.join('\n\n')}\n`;
}

/** A name every system accepts; # ^ [ ] are left out because Obsidian cannot link to files with them. */
export function fileNameOf(answer) {
  const name = answer.title
    .replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${dayKey(answer.time)} ${[...name].slice(0, 80).join('')}`.replace(/[. ]+$/, '');
}

// ---------------------------------------------------------------- folder for Markdown files

const KEY = 'answersFolder';
export const getAnswersFolder = () => getHandle(KEY);
export const setAnswersFolder = (handle) => setHandle(KEY, handle);
export const forgetAnswersFolder = () => deleteHandle(KEY);

async function exists(dir, name) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (err) {
    if (err.name === 'NotFoundError') return false;
    if (err.name === 'TypeMismatchError') return true; // a folder of that name
    throw err;
  }
}

/** Saves the text as a new file, never over an existing one. Returns its name. Needs a click: the browser may ask for access. */
export async function saveToFolder(dir, base, text) {
  if ((await folderAccess(dir, true)) !== 'granted') throw new Error(t('Margo has no access to the folder.'));
  let name = `${base}.md`;
  for (let n = 2; await exists(dir, name); n++) name = `${base} (${n}).md`;
  await writeFile(dir, name, text);
  return name;
}
