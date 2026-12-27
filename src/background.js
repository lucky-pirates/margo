// Margo service worker: opens the side panel when the toolbar icon is clicked,
// keeps settings in step with chrome.storage.sync, and passes text selected on a page to the panel.
import { syncNow, pullSync, getSettings } from './lib/storage.js';
import { syncVault, pullVault } from './lib/vault.js';
import { t, setLang } from './lib/i18n.js';
import { isSelectionAction, selectionMenu, putSelectionRequest } from './lib/selection.js';

// Web pages run Margo's selection menu script. Keep settings, history and keys out of its reach.
for (const area of [chrome.storage.local, chrome.storage.sync]) {
  area.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch((err) => console.warn('Margo: setAccessLevel failed', err));
}

function enablePanelOnClick() {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error('Margo: setPanelBehavior failed', err));
}

function sync() {
  syncNow()
    .then(syncVault)
    .catch((err) => console.warn('Margo: sync failed', err));
}

/** Pages that were open before Margo was installed or updated get the selection menu without a reload. */
async function addMenuToOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'], discarded: false });
  for (const tab of tabs) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['src/content/selection-menu.js'] })
      .catch(() => {}); // pages where extensions may not run
  }
}

chrome.runtime.onInstalled.addListener(() => {
  enablePanelOnClick();
  sync();
  addMenuToOpenTabs();
});
chrome.runtime.onStartup.addListener(() => {
  enablePanelOnClick();
  sync();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (changes.settings_meta) pullSync().catch(() => {});
  if (changes.vault_sync) pullVault().catch(() => {});
});

// ---------- Selection menu ----------

async function menuItems() {
  const settings = await getSettings();
  if (settings.selectionMenu === false) return null;
  setLang(settings.uiLanguage);
  return selectionMenu(settings);
}

async function handOver(message, tab, opening) {
  await putSelectionRequest(tab.windowId, {
    action: message.action,
    text: message.text,
    around: String(message.around || ''),
    title: tab.title || '',
    url: tab.url || '',
  });
  try {
    await opening;
    return {};
  } catch (err) {
    console.warn('Margo: the panel did not open', err);
    setLang((await getSettings()).uiLanguage);
    return { note: t('Open the Margo panel with its icon in the toolbar; the answer will be there.') };
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab) return false;
  if (message?.type === 'selection-menu') {
    menuItems().then(reply, (err) => {
      console.warn('Margo: selection menu failed', err);
      reply(null);
    });
    return true;
  }
  if (message?.type === 'selection-edit') {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html#selected-text'), windowId: sender.tab.windowId });
    return false;
  }
  if (message?.type === 'selection-action' && isSelectionAction(message.action) && typeof message.text === 'string') {
    // The browser opens the panel only right after a click, so this must come before anything asynchronous.
    const opening = chrome.sidePanel.open({ windowId: sender.tab.windowId });
    handOver(message, sender.tab, opening).then(reply, () => reply({}));
    return true;
  }
  return false;
});
