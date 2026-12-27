// The selection menu: its actions, and handing the selected text over from the page to the side panel.
import { t } from './i18n.js';

/** Actions in the order the menu shows them. 'ask' has no prompt: the user writes the question. */
const ACTIONS = {
  explain: {
    label: 'Explain',
    prompt:
      'Explain the selected text. If it is a word or a short phrase, say what it means in this context. If it is a longer passage, explain it simply and briefly.',
  },
  translate: {
    label: 'Translate',
    prompt:
      'Translate the selected text into this language: {language}. Write only the translation. If the text already is in that language, just say so in one short sentence.',
  },
  ask: { label: 'Ask', prompt: null },
  summarize: { label: 'Summarize', prompt: 'Summarize the selected text in a few sentences.' },
};

// The user's own buttons are actions too, named "own:<button id>".
const OWN = 'own:';
const usable = (b) => b.visible !== false && b.name?.trim() && b.prompt?.trim();

export const isSelectionAction = (action) => typeof action === 'string' && (Object.hasOwn(ACTIONS, action) || action.startsWith(OWN));

/** What the menu shows: the built-in actions, and the user's own buttons for the submenu. */
export function selectionMenu(settings) {
  const own = settings.selectionButtons.filter(usable);
  return {
    items: Object.entries(ACTIONS).map(([action, { label }]) => ({ action, label: t(label) })),
    own: own.map((b) => ({ action: OWN + b.id, label: b.name })),
    more: t('More'),
    edit: own.length ? t('Edit my buttons…') : t('＋ Add my own button…'),
  };
}

/** {label, prompt, useContext} of an action, or null for a button that no longer exists. */
export function selectionAction(action, settings, language) {
  if (action.startsWith(OWN)) {
    const b = settings.selectionButtons.find((x) => OWN + x.id === action);
    return b ? { label: b.name, prompt: b.prompt, useContext: b.useContext === true } : null;
  }
  const { label, prompt } = ACTIONS[action];
  return { label: t(label), prompt: prompt && t(prompt, { language }), useContext: false };
}

// The panel may still be opening when the user clicks, so the request waits for it in session
// storage, one for each browser window.
const requestKey = (windowId) => `selection_${windowId}`;
const MAX_AGE = 60000; // an older request belongs to a panel that never opened

export async function putSelectionRequest(windowId, request) {
  await chrome.storage.session.set({ [requestKey(windowId)]: { ...request, at: Date.now() } });
}

/** Calls handler with each request for this window: one already waiting, and all later ones. */
export async function onSelectionRequest(windowId, handler) {
  const key = requestKey(windowId);
  let last = 0;
  const take = (request) => {
    if (!request || request.at === last) return;
    last = request.at;
    chrome.storage.session.remove(key);
    if (Date.now() - request.at < MAX_AGE) handler(request);
  };
  chrome.storage.session.onChanged.addListener((changes) => take(changes[key]?.newValue));
  take((await chrome.storage.session.get(key))[key]);
}
