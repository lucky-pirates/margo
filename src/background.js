// Margo service worker: opens the side panel when the toolbar icon is clicked,
// and keeps settings in step with chrome.storage.sync.
import { syncNow, pullSync } from './lib/storage.js';
import { syncVault, pullVault } from './lib/vault.js';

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

chrome.runtime.onInstalled.addListener(() => {
  enablePanelOnClick();
  sync();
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
