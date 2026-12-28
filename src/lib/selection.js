// The menu under selected text, and handing the selected text over from the page to the side panel.
// Its buttons are settings.selectionActions, all of them editable: {id, name, prompt, ask, useContext, visible, model}.
import { t } from './i18n.js';

const IN_BAR = 4; // the first buttons are in the menu itself, the others in its submenu

// A button that waits for the user's question works also without an instruction.
const usable = (b) => b.visible !== false && b.name?.trim() && (b.prompt?.trim() || b.ask);

/** What the menu shows, or null when it is turned off or has no buttons. */
export function selectionMenu(settings) {
  const buttons = settings.selectionActions.filter(usable).map((b) => ({ action: b.id, label: b.name }));
  if (settings.selectionMenu === false || !buttons.length) return null;
  return { items: buttons.slice(0, IN_BAR), rest: buttons.slice(IN_BAR), more: t('More'), edit: t('Edit buttons…') };
}

// Requests from outside the panel: a button of this menu, or a keyboard shortcut ({shortcut}, see shortcuts.js).
// The panel may still be opening when the user clicks, so the request waits for it in session
// storage, one for each browser window.
const requestKey = (windowId) => `selection_${windowId}`;
const MAX_AGE = 60000; // an older request belongs to a panel that never opened

export async function putPanelRequest(windowId, request) {
  await chrome.storage.session.set({ [requestKey(windowId)]: { ...request, at: Date.now() } });
}

/** Calls handler with each request for this window: one already waiting, and all later ones. */
export async function onPanelRequest(windowId, handler) {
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
