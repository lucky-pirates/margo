// Chat history in a folder the user picks (e.g. a OneDrive or Dropbox folder), so it can be shared
// between computers. Each chat is one JSON file; a deleted chat leaves a small "deleted" marker so
// other computers remove it too. The folder handle is kept in IndexedDB (it cannot go to chrome.storage).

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
export const forgetFolder = () => idb('readwrite', (s) => s.delete(KEY));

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

const fileName = (id) => `${id.replace(/[^\w-]/g, '_')}.json`;

async function writeJson(dir, name, data) {
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(JSON.stringify(data));
  await w.close();
}

export async function writeToFolder(conv) {
  const dir = await usableFolder();
  if (dir) await writeJson(dir, fileName(conv.id), conv);
}

// Deletions the folder does not know about yet: { chat id: time of deletion }. The browser often forgets the
// folder permission, and without this list the next sync would bring the deleted chats back.
const PENDING = 'pendingDeletions';

const pendingDeletions = async () => (await chrome.storage.local.get(PENDING))[PENDING] || {};

const deletedMarker = (id, updated) => ({ id, deleted: true, updated });

async function writeDeletions(dir, deletions) {
  for (const [id, time] of Object.entries(deletions)) {
    await writeJson(dir, fileName(id), deletedMarker(id, time));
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
  const dir = await usableFolder();
  if (dir) await writeDeletions(dir, deletions);
}

/**
 * Merges the folder with the local history (newer copy wins) and writes local chats the folder
 * does not have yet. Returns the merged list, or null when the folder is not set or not allowed.
 */
export async function syncWithFolder(localList) {
  const dir = await usableFolder();
  if (!dir) return null;
  const remote = new Map();
  const unreadable = new Set();
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind !== 'file' || !name.endsWith('.json')) continue;
    try {
      const data = JSON.parse(await (await entry.getFile()).text());
      if (data && typeof data.id === 'string' && typeof data.updated === 'number') {
        // OneDrive keeps both versions as "<id>-<computer>.json" after a conflict: the newer one counts.
        if (!(remote.get(data.id)?.updated >= data.updated)) remote.set(data.id, data);
      }
    } catch {
      // not a Margo file, half-written or not downloaded yet by the sync client: skip it this time
      unreadable.add(name);
    }
  }
  // Chats deleted here while the folder was not available, unless another computer continued them later.
  const deletions = await pendingDeletions();
  for (const [id, time] of Object.entries(deletions)) {
    if (remote.get(id)?.updated > time) delete deletions[id];
    else remote.set(id, deletedMarker(id, time));
  }
  await chrome.storage.local.set({ [PENDING]: deletions });
  await writeDeletions(dir, deletions);
  const merged = new Map();
  for (const c of localList) {
    const r = remote.get(c.id);
    if (!r || c.updated > r.updated) {
      merged.set(c.id, c);
      // A file that could not be read may hold a newer version: leave it alone.
      if (!unreadable.has(fileName(c.id))) await writeJson(dir, fileName(c.id), c);
    } else if (!r.deleted) {
      merged.set(c.id, r);
    }
  }
  for (const [id, r] of remote) {
    if (!merged.has(id) && !r.deleted && !localList.some((c) => c.id === id)) merged.set(id, r);
  }
  return [...merged.values()];
}
