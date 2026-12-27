// Several open tabs in one question: which tabs can be picked, and reading them.
import { getPageContext } from './page-context.js';
import { t } from './i18n.js';

const READ_TIMEOUT = 20000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const readable = (tab) => /^(https?|file):/.test(tab.url || '');

/** Open tabs that can be read, those of this window first. A private window and a normal one do not mix. */
export async function listTabs() {
  const win = await chrome.windows.getCurrent();
  const tabs = (await chrome.tabs.query({})).filter((tab) => readable(tab) && tab.incognito === win.incognito);
  return {
    here: tabs.filter((tab) => tab.windowId === win.id),
    elsewhere: tabs.filter((tab) => tab.windowId !== win.id),
  };
}

/** The browser drops tabs that were not used for a long time from memory; such a tab has to load first. */
async function wake(id) {
  await chrome.tabs.reload(id);
  const deadline = Date.now() + READ_TIMEOUT;
  do await wait(300);
  while ((await chrome.tabs.get(id)).status !== 'complete' && Date.now() < deadline);
  await wait(1000); // many pages draw their text only after loading
}

async function readTab(id, options) {
  const tab = await chrome.tabs.get(id);
  if (tab.discarded) await wake(id);
  const page = await getPageContext({ ...options, tab: await chrome.tabs.get(id) });
  if (!page.text.trim()) throw new Error(t('there is no text on it'));
  return page;
}

/** A sleeping tab does not answer until it is opened, so no tab may hold up the others. */
function withTimeout(promise) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(t('it is asleep or still loading, open it and try again'))), READ_TIMEOUT);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** The longest text one page may have so that all of them fit into `max`: short pages leave their share to the long ones. */
export function shareLimit(lengths, max) {
  let left = max;
  const sorted = [...lengths].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    const share = Math.floor(left / (sorted.length - i));
    if (sorted[i] > share) return share;
    left -= sorted[i];
  }
  return max;
}

/**
 * Reads the picked tabs. Together they get the length limit of one page.
 * Returns { pages: [{kind, title, url, text}] (a video also duration, timed), notes: [text for the user], failed: number }.
 */
export async function readTabs(picked, { maxChars, language }) {
  const results = await Promise.allSettled(picked.map((tab) => withTimeout(readTab(tab.id, { maxChars, language }))));
  const notes = [];
  const pages = [];
  results.forEach((res, i) => {
    if (res.status === 'rejected') {
      notes.push(t('Could not read the tab “{title}”: {error}.', { title: picked[i].title, error: res.reason.message.replace(/\.$/, '') }));
      return;
    }
    const { kind, title, url, text, note, duration, timed } = res.value;
    if (note) notes.push(`${title}: ${note}`);
    pages.push({ kind, title, url, text, ...(kind === 'youtube' && { duration, timed }) });
  });
  const limit = shareLimit(pages.map((p) => p.text.length), maxChars);
  if (pages.some((p) => p.text.length > limit)) {
    notes.push(t('The tabs are long together, so I used only the beginning of the longer ones.'));
    for (const p of pages) p.text = p.text.slice(0, limit);
  }
  return { pages, notes, failed: picked.length - pages.length };
}
