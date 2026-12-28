// Folders the user picked. Their handles are kept in IndexedDB, because they cannot go to chrome.storage.

const DB = 'margo';
const STORE = 'handles';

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

export const getHandle = (key) => idb('readonly', (s) => s.get(key)).catch(() => null);
export const setHandle = (key, handle) => idb('readwrite', (s) => s.put(handle, key));
export const deleteHandle = (key) => idb('readwrite', (s) => s.delete(key));

/** 'granted', 'prompt' or 'denied'. With request = true (needs a click) the browser asks the user. */
export async function folderAccess(handle, request = false) {
  if (!handle) return 'denied';
  const opts = { mode: 'readwrite' };
  let state = await handle.queryPermission(opts);
  if (state === 'prompt' && request) state = await handle.requestPermission(opts);
  return state;
}

export async function writeFile(dir, name, data) {
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(data);
  await w.close();
}
