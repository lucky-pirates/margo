// Documents the user asks the AI for ("make a PDF of it, with a title page and contents"). The model writes the
// text between two marker lines and Margo turns it into a designed PDF, see src/print/.

const OPEN = /^[ \t]*<margo-document\b([^>\n]*)>[ \t]*$/m;
const CLOSE = /^[ \t]*<\/margo-document>[ \t]*$/m;
const MARKERS = /^[ \t]*<\/?margo-document\b[^\n]*(?:\n|$)/gm;

export const DOCUMENT_RULE = [
  'The browser extension you run in can turn your text into a designed PDF with a title page and a table of contents. When the user asks you to create a PDF or a document, never say that you cannot create files. Write the whole document in Markdown between these two marker lines, each alone on its line and not inside a code block:',
  '<margo-document subtitle="one short line for the title page">',
  '</margo-document>',
  'The first line of the document is its title as a "# " heading. Use "## " for chapters and "### " for sections in them. Do not write a title page, a table of contents or page numbers; the extension adds them. Tables, lists, quotes and code blocks are supported, images are not. Outside the markers write at most one short sentence. If the user asks for changes, write the whole document again. When the user only asks about an existing PDF, answer normally without the markers.',
].join('\n');

/** The rule goes only with questions that may need it: they mention a PDF, or the chat already has a document. */
export const mayNeedDocument = (messages) =>
  /pdf/i.test(messages.findLast((m) => m.role === 'user')?.content || '') ||
  messages.some((m) => m.responses?.some((r) => OPEN.test(r.content || '')));

/** The document in an answer: { subtitle, body }, or null. */
export function documentIn(text) {
  const open = OPEN.exec(text || '');
  if (!open) return null;
  const rest = text.slice(open.index + open[0].length);
  const end = CLOSE.exec(rest);
  return { subtitle: /subtitle="([^"]*)"/.exec(open[1])?.[1].trim() || '', body: (end ? rest.slice(0, end.index) : rest).trim() };
}

/** The answer as the user sees it, without the marker lines. */
export const withoutMarkers = (text) => (text || '').replace(MARKERS, '');
