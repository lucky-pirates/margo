// Documents the user asks the AI for ("make a PDF of it, with a title page and contents"). The model writes the
// text between two marker lines and Margo turns it into a designed PDF, see src/print/.

const OPEN = /^[ \t]*<margo-document\b([^>\n]*)>[ \t]*$/m;
const CLOSE = /^[ \t]*<\/margo-document>[ \t]*$/m;
const MARKERS = /^[ \t]*<\/?margo-document\b[^\n]*(?:\n|$)/gm;

export const DOCUMENT_RULE = [
  'The browser extension you run in can turn your text into a designed PDF with a title page and a table of contents. When the user asks you to create a PDF or a document, never say that you cannot create files. Write the whole document in Markdown between these two marker lines, each alone on its line and not inside a code block:',
  '<margo-document subtitle="one short line for the title page">',
  '</margo-document>',
  'The pages are A4. Only when the user explicitly asks for another page size, add it to the first marker line as page="A5"; allowed are A3, A4, A5, A6, B5, Letter and Legal, each also with " landscape", or a size such as 170x240mm. The first line of the document is its title as a "# " heading. Use "## " for chapters and "### " for sections in them. Do not write a title page, a table of contents or page numbers; the extension adds them. Tables, lists, quotes and code blocks are supported, images are not. Outside the markers write at most one short sentence. If the user asks for changes, write the whole document again. When the user only asks about an existing PDF, answer normally without the markers.',
].join('\n');

/** The rule goes only with questions that may need it: they mention a PDF, or the chat already has a document. */
export const mayNeedDocument = (messages) =>
  /pdf/i.test(messages.findLast((m) => m.role === 'user')?.content || '') ||
  messages.some((m) => m.responses?.some((r) => OPEN.test(r.content || '')));

const MM = { a3: [297, 420], a4: [210, 297], a5: [148, 210], a6: [105, 148], b5: [176, 250], letter: [215.9, 279.4], legal: [215.9, 355.6] };

/** Page size in millimetres as [width, height]. Anything unknown or unusable is A4. */
export function pageSize(text) {
  const words = (text || '').toLowerCase().trim();
  const own = words.match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm)?$/);
  if (own) {
    const size = [Number(own[1]), Number(own[2])];
    return size.every((n) => n >= 90 && n <= 1000) ? size : MM.a4;
  }
  const [name, orientation] = words.split(/\s+/);
  const size = Object.hasOwn(MM, name) ? MM[name] : MM.a4;
  return orientation === 'landscape' ? [size[1], size[0]] : size;
}

/** The document in an answer: { subtitle, page, body }, or null. */
export function documentIn(text) {
  const open = OPEN.exec(text || '');
  if (!open) return null;
  const rest = text.slice(open.index + open[0].length);
  const end = CLOSE.exec(rest);
  const attribute = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(open[1])?.[1].trim() || '';
  return { subtitle: attribute('subtitle'), page: attribute('page'), body: (end ? rest.slice(0, end.index) : rest).trim() };
}

/** The answer as the user sees it, without the marker lines. */
export const withoutMarkers = (text) => (text || '').replace(MARKERS, '');
