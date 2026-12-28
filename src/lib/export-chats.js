// Chats as readable text (Markdown), for keeping them outside Margo.
import { withoutMarkers } from './documents.js';
import { t } from './i18n.js';

const date = (time) => new Date(time).toLocaleString();
const quote = (text) => text.trim().replace(/^/gm, '> ');

function userPart(m) {
  const lines = [`**${t('You')}:** ${m.label || m.content || ''}`];
  if (m.label && m.content && m.content !== m.label) lines.push(m.content);
  const c = m.context;
  if (c?.title || c?.url) lines.push(`${t('Page: {title}', { title: c.title || '' })} ${c.url || ''}`.trim());
  for (const p of m.tabs || []) lines.push(`${t('Page: {title}', { title: p.title || '' })} ${p.url || ''}`.trim());
  if (c?.selection) lines.push(`${t('Selected text')}:\n\n${quote(c.selection)}`);
  if (m.attachments?.length) lines.push(t('Attachments: {names}', { names: m.attachments.map((a) => a.name).join(', ') }));
  return lines.join('\n\n');
}

/** Every answer, also the compared ones, under the name of its model. */
function answerPart(m) {
  return (m.responses || [])
    .map((r) => `**${r.usage?.model || r.model}:**\n\n${withoutMarkers(r.content) || r.error || ''}`.trim())
    .join('\n\n');
}

export function chatsToMarkdown(chats) {
  const parts = chats.map((chat) =>
    [`# ${chat.title}`, `*${date(chat.updated)}*`, ...chat.messages.map((m) => (m.role === 'user' ? userPart(m) : answerPart(m)))].join('\n\n'),
  );
  return `${parts.join('\n\n---\n\n')}\n`;
}
