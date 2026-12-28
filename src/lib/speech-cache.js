// Audio of texts read aloud by a paid voice, kept in IndexedDB so that listening again or saving it is not
// paid twice. Permanent audio belongs to a chat, is deleted with it and also goes to the history folder
// (audio-folder.js); short-term audio lasts until the browser is closed.

const DB = 'margo-audio';
const STORE = 'clips';
const MAX_SHORT_TERM_BYTES = 200 * 1024 * 1024;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Id of this run of the browser: chrome.storage.session is emptied when the browser is closed. */
function browserSession() {
  return navigator.locks.request('margo-audio-session', async () => {
    let { audioSession } = await chrome.storage.session.get('audioSession');
    if (!audioSession) {
      audioSession = crypto.randomUUID();
      await chrome.storage.session.set({ audioSession });
    }
    return audioSession;
  });
}

const put = (clip) => run('readwrite', (s) => s.put(clip));
const all = () => run('readonly', (s) => s.getAll());

/**
 * A stored clip or null: { key, blob, chat, answer, session, inFolder, time }. `session` is null for permanent
 * audio, `inFolder` says that the history folder already has it.
 */
export async function findClip(key) {
  const clip = await run('readonly', (s) => s.get(key));
  return clip && (!clip.session || clip.session === (await browserSession())) ? clip : null;
}

/** Without `permanent` the clip lasts until the browser is closed. */
export async function storeClip({ key, blob, chat = null, answer = null }, permanent, inFolder = false) {
  await put({ key, blob, chat, answer, inFolder, session: permanent ? null : await browserSession(), time: Date.now() });
  if (!permanent) await dropShortTerm();
}

/** Removes short-term audio of an earlier run of the browser, and the oldest above the size limit. */
export async function dropShortTerm() {
  const session = await browserSession();
  const clips = (await all()).filter((c) => c.session).sort((a, b) => b.time - a.time);
  let bytes = 0;
  const old = clips.filter((c) => c.session !== session || (bytes += c.blob.size) > MAX_SHORT_TERM_BYTES);
  if (old.length) await deleteClips(old.map((c) => c.key));
}

export const deleteClips = (keys) => run('readwrite', (s) => keys.forEach((k) => s.delete(k)));

/** Deletes the clips for which test(clip) is true and returns them. */
export async function deleteClipsWhere(test) {
  const clips = (await all()).filter(test);
  if (clips.length) await deleteClips(clips.map((c) => c.key));
  return clips;
}

/** Permanent audio the history folder does not have yet. */
export const clipsForFolder = async () => (await all()).filter((c) => !c.session && c.chat && !c.inFolder);

export async function markInFolder(key) {
  const clip = await run('readonly', (s) => s.get(key));
  if (clip) await put({ ...clip, inFolder: true });
}

/** Another folder was chosen: it has none of the audio. */
export async function forgetInFolder() {
  for (const clip of await all()) if (clip.inFolder) await put({ ...clip, inFolder: false });
}

/** Size of the permanent audio in bytes. */
export const storedAudioSize = async () => (await all()).reduce((sum, c) => sum + (c.session ? 0 : c.blob.size), 0);
