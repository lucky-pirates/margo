// Chat history in a folder the user picks (e.g. a OneDrive or Dropbox folder), so it can be shared
// between computers. Each chat is one JSON file; a deleted chat leaves a small "deleted" marker so
// other computers remove it too. When the folder is encrypted (history-crypto.js), the files are "<id>.margo"
// instead of "<id>.json"; versions of Margo that cannot decrypt them ignore that name, and whatever plain
// files such a version writes are taken over and encrypted at the next sync. The folder handle is kept in IndexedDB (it cannot go to chrome.storage).

import { openCrypt, encryptChat, decryptChat, isKeyFile, setLocalRing, turnOn, turnOff, passwordChanged } from './history-crypto.js';
import { t } from './i18n.js';

const DB = 'margo';
const STORE = 'handles';
const KEY = 'historyFolder';

function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}

export const getFolder = () => idb('readonly', (s) => s.get(KEY)).catch(() => null);
export const setFolder = (handle) => idb('readwrite', (s) => s.put(handle, KEY));
export async function forgetFolder() {
  await idb('readwrite', (s) => s.delete(KEY));
  await setLocalRing(null); // the key file stays in the folder
}

/** 'granted', 'prompt' or 'denied'. With request = true (needs a click) the browser asks the user. */
export async function folderAccess(handle, request = false) {
  if (!handle) return 'denied';
  const opts = { mode: 'readwrite' };
  let state = await handle.queryPermission(opts);
  if (state === 'prompt' && request) state = await handle.requestPermission(opts);
  return state;
}

/** The folder, only when it can be used without asking. */
async function usableFolder() {
  const handle = await getFolder();
  return handle && (await folderAccess(handle)) === 'granted' ? handle : null;
}

/** One change of the folder at a time, across the panel and the settings page. */
const withFolderLock = (fn) => navigator.locks.request('margo-history-folder', fn);

/**
 * Whether the folder is encrypted and why it cannot be opened: { on, locked }, see openCrypt().
 * With `password` it also tries to open the history key with it (a folder encrypted on another computer).
 */
export function folderEncryption(password = null) {
  return withFolderLock(async () => {
    if (!(await getFolder())) return { on: false, locked: null };
    const { on, locked } = await openCrypt(await usableFolder(), false, password);
    return { on, locked };
  });
}

/** Turns encryption of the folder on or off; the next syncWithFolder() converts the files. */
export function setFolderEncryption(on, startAgain = false) {
  return withFolderLock(async () => {
    const dir = await usableFolder();
    if (!dir) throw new Error(t('Margo has no access to the history folder.'));
    if (on) await turnOn(dir, startAgain);
    else await turnOff(dir);
  });
}

/** Call after the vault password was changed. Without access to the folder, the next sync updates it. */
export const folderPasswordChanged = () => withFolderLock(async () => passwordChanged(await usableFolder()));

const PLAIN = '.json';
const ENCRYPTED = '.margo';
const baseName = (id) => id.replace(/[^\w-]/g, '_');
const extension = (crypt) => (crypt.on ? ENCRYPTED : PLAIN);

async function writeFile(dir, name, data) {
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(data);
  await w.close();
}

const isChat = (d) =>
  !!d && typeof d.id === 'string' && typeof d.updated === 'number' && (d.deleted === true || Array.isArray(d.messages));

const encode = async (crypt, data) => (crypt.on ? encryptChat(crypt, data) : JSON.stringify(data));

/** Writes one chat in the form the folder uses. Needs the key when the folder is encrypted. */
async function writeChat(dir, crypt, data, base = baseName(data.id)) {
  await writeFile(dir, base + extension(crypt), await encode(crypt, data));
}

/** Reads one file: { data, kid }. Throws when it cannot be read or decrypted. */
async function readChat(crypt, name, file) {
  return name.endsWith(ENCRYPTED) ? decryptChat(crypt, file) : { data: JSON.parse(await file.text()), kid: null };
}

export function writeToFolder(conv) {
  return withFolderLock(async () => {
    const dir = await usableFolder();
    if (!dir) return;
    const crypt = await openCrypt(dir);
    // Locked: nothing is written. The chat is newer than its file, so the next sync writes it.
    if (!crypt.locked) await writeChat(dir, crypt, conv);
  });
}

// Deletions the folder does not know about yet: { chat id: time of deletion }. The browser often forgets the
// folder permission, and without this list the next sync would bring the deleted chats back.
const PENDING = 'pendingDeletions';

const pendingDeletions = async () => (await chrome.storage.local.get(PENDING))[PENDING] || {};

const deletedMarker = (id, updated) => ({ id, deleted: true, updated });

async function writeDeletions(dir, crypt, deletions) {
  for (const [id, time] of Object.entries(deletions)) {
    await writeChat(dir, crypt, deletedMarker(id, time));
    const left = await pendingDeletions();
    delete left[id];
    await chrome.storage.local.set({ [PENDING]: left });
  }
}

export async function markDeletedInFolder(ids) {
  if (!(await getFolder())) return;
  const now = Date.now();
  const deletions = Object.fromEntries(ids.map((id) => [id, now]));
  await chrome.storage.local.set({ [PENDING]: { ...(await pendingDeletions()), ...deletions } });
  await withFolderLock(async () => {
    const dir = await usableFolder();
    const crypt = dir && (await openCrypt(dir));
    if (crypt && !crypt.locked) await writeDeletions(dir, crypt, deletions);
  });
}

/**
 * Files in the other form (plain in an encrypted folder or the other way round) or with an old key are
 * rewritten in the current form. The original is removed only after its replacement was read back.
 * Returns the number of files that could not be converted.
 */
async function convertFiles(dir, crypt, files, current) {
  let failed = 0;
  for (const { name, base, data, modified } of files) {
    const target = base + extension(crypt);
    try {
      if (!(current.get(target) >= data.updated)) {
        await writeChat(dir, crypt, data, base);
        const copy = await readChat(crypt, target, await (await dir.getFileHandle(target)).getFile());
        if (JSON.stringify(copy.data) !== JSON.stringify(data)) throw new Error('The written file differs.');
        current.set(target, data.updated);
      }
      if (name === target) continue;
      // Changed by another program or computer in the meantime: the next sync takes care of it.
      const now = await (await dir.getFileHandle(name)).getFile();
      if (now.lastModified === modified) await dir.removeEntry(name);
    } catch (err) {
      console.warn('Margo: a history file was not converted', err);
      failed++;
    }
  }
  return failed;
}

/**
 * Merges the folder with the local history (newer copy wins) and writes local chats the folder
 * does not have yet. Returns { list, unreadable }, { locked: reason } when the folder is encrypted and its
 * key is not available, or null when the folder is not set or not allowed.
 */
export function syncWithFolder(localList) {
  return withFolderLock(async () => {
    const dir = await usableFolder();
    if (!dir) return null;
    const crypt = await openCrypt(dir, true);
    return crypt.locked ? { locked: crypt.locked } : mergeFolder(dir, crypt, localList);
  });
}

async function mergeFolder(dir, crypt, localList) {
  const ext = extension(crypt);
  const remote = new Map();
  const unreadable = new Set();
  const convert = [];
  const current = new Map(); // files already in the current form: name -> time of the chat in them
  let failed = 0;
  for await (const [name, entry] of dir.entries()) {
    const suffix = [PLAIN, ENCRYPTED].find((x) => name.endsWith(x));
    if (entry.kind !== 'file' || !suffix || isKeyFile(name)) continue;
    try {
      const file = await entry.getFile();
      const { data, kid } = await readChat(crypt, name, file);
      if (!isChat(data)) continue;
      // OneDrive keeps both versions as "<id>-<computer>.json" after a conflict: the newer one counts.
      if (!(remote.get(data.id)?.updated >= data.updated)) remote.set(data.id, data);
      const oldKey = suffix === ENCRYPTED && crypt.on && kid !== crypt.kid;
      if (suffix === ext && !oldKey) current.set(name, data.updated);
      else convert.push({ name, base: name.slice(0, -suffix.length), data, modified: file.lastModified });
    } catch (err) {
      // The key was given up with "start again": such a file is as good as missing.
      if (err.dropped) continue;
      // not a Margo file, half-written or not downloaded yet by the sync client: skip it this time
      unreadable.add(name);
      if (suffix === ENCRYPTED) failed++;
    }
  }
  // Chats deleted here while the folder was not available, unless another computer continued them later.
  const deletions = await pendingDeletions();
  for (const [id, time] of Object.entries(deletions)) {
    if (remote.get(id)?.updated > time) delete deletions[id];
    else remote.set(id, deletedMarker(id, time));
  }
  await chrome.storage.local.set({ [PENDING]: deletions });
  for (const [id, time] of Object.entries(deletions)) current.set(baseName(id) + ext, time);
  await writeDeletions(dir, crypt, deletions);
  const merged = new Map();
  for (const c of localList) {
    const r = remote.get(c.id);
    if (!r || c.updated > r.updated) {
      merged.set(c.id, c);
      // A file that could not be read may hold a newer version: leave it alone.
      if (!unreadable.has(baseName(c.id) + PLAIN) && !unreadable.has(baseName(c.id) + ENCRYPTED)) {
        await writeChat(dir, crypt, c);
        current.set(baseName(c.id) + ext, c.updated);
      }
    } else if (!r.deleted) {
      merged.set(c.id, r);
    }
  }
  for (const [id, r] of remote) {
    if (!merged.has(id) && !r.deleted && !localList.some((c) => c.id === id)) merged.set(id, r);
  }
  failed += await convertFiles(
    dir,
    crypt,
    convert.filter((f) => !unreadable.has(f.base + ext)),
    current,
  );
  return { list: [...merged.values()], unreadable: failed };
}
