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

export const isSelectionAction = (action) => Object.hasOwn(ACTIONS, action);
export const selectionLabel = (action) => t(ACTIONS[action].label);
export const selectionPrompt = (action, language) => ACTIONS[action].prompt && t(ACTIONS[action].prompt, { language });
export const selectionMenuItems = () => Object.keys(ACTIONS).map((action) => ({ action, label: selectionLabel(action) }));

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
