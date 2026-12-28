// Encryption of the history folder.
//
// Chats are encrypted (AES-GCM 256) with a random history key. The folder itself holds that key in
// "margo-key.json", encrypted with a key made from the user's password, so another computer needs only the
// password, and changing the password does not touch the chats. On a computer that opened the folder once,
// the history key is kept in the key vault (vault.js) and opens together with the API keys.
//
// The content of margo-key.json ("ring"):
//   on       whether chats in the folder are encrypted
//   changed  time of the last change of `on`; the newest one counts
//   active   id of the key new files are encrypted with
//   keys     {key id: {salt, box, time}}: the history key encrypted with password + salt
//   dropped  ids of keys given up with "start again" after a forgotten password
//   off      written when encryption is turned off, encrypted with the history key: proof that it was done
//            by someone who can read the history, so a changed file cannot make Margo write plain chats
// Each computer also remembers the ring in chrome.storage.local and restores a lost key file from it.
import {
  b64,
  unb64,
  deriveKey,
  importRaw,
  encryptJson,
  decryptJson,
  getHistoryKeys,
  saveHistoryKeys,
  passwordKey,
  vaultStatus,
} from './vault.js';
import { t } from './i18n.js';

const KEY_FILE = 'margo-key.json';
const LOCAL = 'historyRing';
const KEY_ID = /^[0-9a-f]{16}$/;

/** Also the copies a sync client makes after a conflict, e.g. "margo-key-LAPTOP.json". */
export const isKeyFile = (name) => /^margo-key.*\.json$/i.test(name);

// ---------- Files: one line of JSON (key id, iv), then the encrypted chat or audio ----------

const enc = new TextEncoder();
const dec = new TextDecoder();

/** `kind` = 'chat' or 'audio'. */
export async function encryptBytes(crypt, bytes, kind) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, crypt.key, bytes);
  return new Blob([JSON.stringify({ margo: kind, v: 1, kid: crypt.kid, iv: b64(iv) }), '\n', body]);
}

/** Returns { bytes, kid }. Throws when it is not readable; err.dropped marks files of a key that was given up. */
export async function decryptBytes(crypt, file, kind) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const end = bytes.indexOf(10);
  const head = JSON.parse(dec.decode(bytes.subarray(0, end)));
  if (head.margo !== kind || head.v !== 1) throw new Error('Unknown file format.');
  const raw = Object.hasOwn(crypt.raws, head.kid) ? crypt.raws[head.kid] : null;
  if (!raw) throw Object.assign(new Error('No key for this file.'), { dropped: crypt.dropped.includes(head.kid) });
  const key = head.kid === crypt.kid ? crypt.key : await importRaw(unb64(raw));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(head.iv) }, key, bytes.subarray(end + 1));
  return { bytes: new Uint8Array(plain), kid: head.kid };
}

export const encryptChat = (crypt, data) => encryptBytes(crypt, enc.encode(JSON.stringify(data)), 'chat');

export async function decryptChat(crypt, file) {
  const { bytes, kid } = await decryptBytes(crypt, file, 'chat');
  return { data: JSON.parse(dec.decode(bytes)), kid };
}

// ---------- The ring ----------

function checkRing(ring) {
  if (ring?.margo !== 'history-key' || ring.v !== 1 || !ring.keys || typeof ring.keys !== 'object') {
    throw new Error(t('The file margo-key.json in the history folder cannot be read. Wait until the folder is synced and try again.'));
  }
  return ring;
}

async function getLocalRing() {
  return (await chrome.storage.local.get(LOCAL))[LOCAL] || null;
}

export async function setLocalRing(ring) {
  if (ring) await chrome.storage.local.set({ [LOCAL]: ring });
  else await chrome.storage.local.remove(LOCAL);
}

/** The ring in margo-key.json, or null when the folder has none. A damaged file throws: it must not pass for "not encrypted". */
async function readKeyFile(dir) {
  let handle;
  try {
    handle = await dir.getFileHandle(KEY_FILE);
  } catch (err) {
    if (err.name === 'NotFoundError') return null;
    throw err;
  }
  let ring = null;
  try {
    ring = JSON.parse(await (await handle.getFile()).text());
  } catch {
    // reported by checkRing
  }
  return checkRing(ring);
}

async function readConflictCopies(dir) {
  const rings = [];
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind !== 'file' || !isKeyFile(name) || name.toLowerCase() === KEY_FILE) continue;
    try {
      rings.push(checkRing(JSON.parse(await (await entry.getFile()).text())));
    } catch {
      // only a copy: the main file decides
    }
  }
  return rings;
}

async function writeKeyFile(dir, ring) {
  const file = await dir.getFileHandle(KEY_FILE, { create: true });
  const w = await file.createWritable();
  await w.write(JSON.stringify(ring, null, 2));
  await w.close();
}

async function isRealOff(ring, raws) {
  const raw = Object.hasOwn(raws, ring.active) ? raws[ring.active] : null;
  if (!raw || !ring.off) return false;
  try {
    return (await decryptJson(await importRaw(unb64(raw)), ring.off)).changed === ring.changed;
  } catch {
    return false;
  }
}

/** Puts rings together: no key gets lost, the newest encrypted copy of each key and the newest on/off count. */
async function mergeRings(rings, raws) {
  const dropped = [...new Set(rings.flatMap((r) => (Array.isArray(r.dropped) ? r.dropped : [])))].sort();
  const keys = {};
  for (const r of rings) {
    for (const [kid, k] of Object.entries(r.keys)) {
      if (KEY_ID.test(kid) && !dropped.includes(kid) && !(keys[kid]?.time >= k.time)) keys[kid] = k;
    }
  }
  const newest = [...rings].sort((a, b) => b.changed - a.changed);
  let state = newest[0];
  if (!state.on && rings.some((r) => r.on) && !(await isRealOff(state, raws))) state = newest.find((r) => r.on);
  const sorted = Object.fromEntries(Object.entries(keys).sort(([a], [b]) => (a < b ? -1 : 1)));
  return {
    margo: 'history-key',
    v: 1,
    note: 'Key of the encrypted Margo chat history, protected by your password. Without this file the chats in this folder cannot be opened.',
    on: state.on,
    changed: state.changed,
    active: state.active,
    keys: sorted,
    dropped,
    ...(!state.on && state.off && { off: state.off }),
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Opens history keys that are encrypted with this computer's vault password or with `password`, and keeps them in the vault. */
async function learnKeys(ring, raws, password = null) {
  const own = await passwordKey();
  if (!own) return raws;
  const known = { ...raws };
  const derived = new Map([[own.salt, own.key]]);
  for (const [kid, k] of Object.entries(ring.keys)) {
    if (Object.hasOwn(known, kid)) continue;
    try {
      if (!derived.has(k.salt) && password) derived.set(k.salt, await deriveKey(password, unb64(k.salt)));
      const key = derived.get(k.salt);
      if (key) known[kid] = await decryptJson(key, k.box);
    } catch {
      // another password
    }
  }
  if (Object.keys(known).length > Object.keys(raws).length) await saveHistoryKeys(known);
  return known;
}

async function lockReason() {
  const st = await vaultStatus();
  if (st.mode !== 'password') return 'no-password';
  return st.unlocked ? 'password' : 'locked';
}

/**
 * How the folder is written now: { on, kid, key, raws, dropped, locked }. `locked` is null, or why an encrypted
 * folder cannot be used: 'locked' (unlock the vault), 'password' (the folder has another password) or
 * 'no-password' (this computer has no password yet). Call it inside withFolderLock.
 * Without `dir` it goes by what this computer remembers. `all` also reads conflict copies of the key file.
 */
export async function openCrypt(dir, all = false, password = null) {
  let raws = (await getHistoryKeys()) || {};
  const local = await getLocalRing();
  const file = dir ? await readKeyFile(dir) : null;
  const rings = [file, local, ...(dir && all ? await readConflictCopies(dir) : [])].filter(Boolean);
  if (!rings.length) return { on: false, raws, dropped: [], locked: null, ring: null };
  for (const r of rings) raws = await learnKeys(r, raws, password);
  const ring = await mergeRings(rings, raws);
  if (dir && !same(ring, file)) await writeKeyFile(dir, ring);
  if (!same(ring, local)) await setLocalRing(ring);
  const raw = Object.hasOwn(raws, ring.active) ? raws[ring.active] : null;
  return {
    on: ring.on,
    kid: ring.active,
    key: raw ? await importRaw(unb64(raw)) : null,
    raws,
    dropped: ring.dropped,
    locked: ring.on && !raw ? await lockReason() : null,
    ring,
  };
}

async function saveRing(dir, ring) {
  if (dir) await writeKeyFile(dir, ring);
  await setLocalRing(ring);
}

const wrap = async (own, raw) => ({ salt: own.salt, box: await encryptJson(own.key, raw), time: Date.now() });

/**
 * Turns encryption of the folder on. The chats are converted by the next sync. With `startAgain`, keys that
 * cannot be opened here are given up and a new one is made (forgotten password).
 */
export async function turnOn(dir, startAgain = false) {
  const own = await passwordKey();
  if (!own) throw new Error(t((await vaultStatus()).mode === 'password' ? 'Unlock the keys first.' : 'Set a password first.'));
  const { ring, raws, kid: oldKid } = await openCrypt(dir, true);
  let kid = oldKid;
  const keys = { ...ring?.keys };
  const dropped = [...(ring?.dropped || [])];
  if (startAgain) {
    for (const id of Object.keys(keys)) {
      if (Object.hasOwn(raws, id)) continue;
      delete keys[id];
      dropped.push(id);
    }
  }
  if (!kid || !Object.hasOwn(raws, kid)) {
    kid = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    raws[kid] = b64(crypto.getRandomValues(new Uint8Array(32)));
    await saveHistoryKeys(raws);
  }
  keys[kid] = await wrap(own, raws[kid]);
  const changed = Math.max(Date.now(), (ring?.changed || 0) + 1);
  const next = await mergeRings([{ on: true, changed, active: kid, keys, dropped }], raws);
  await saveRing(dir, next);
  // Nothing gets encrypted before the key in the folder is proven to open with the password.
  const written = await readKeyFile(dir);
  if (!same(written, next) || (await decryptJson(own.key, written.keys[kid].box)) !== raws[kid]) {
    throw new Error(t('The key could not be saved to the folder.'));
  }
}

/** Turns encryption of the folder off. The next sync writes the chats as plain files again. */
export async function turnOff(dir) {
  const { ring, key, locked } = await openCrypt(dir, true);
  if (!ring?.on) return;
  if (locked) throw new Error(t('Unlock the history first.'));
  const changed = Math.max(Date.now(), ring.changed + 1);
  await saveRing(dir, { ...ring, on: false, changed, off: await encryptJson(key, { changed }) });
}

/** After the vault password changed: the folder has to open with the new one. */
export async function passwordChanged(dir) {
  const own = await passwordKey();
  const { ring, raws } = await openCrypt(dir, true);
  if (!own || !ring) return;
  const keys = { ...ring.keys };
  for (const kid of Object.keys(keys)) if (Object.hasOwn(raws, kid)) keys[kid] = await wrap(own, raws[kid]);
  await saveRing(dir, { ...ring, keys });
}
