// Audio of read answers in the history folder, in its subfolder "audio" (versions of Margo that do not know it
// ignore folders). A file belongs to a chat and is deleted with it:
//   <chat>.<clip key>.mp3            in a folder that is not encrypted
//   <chat>.<name>.<key id>.margo     in an encrypted one. The clip key is made from the text, so it is not
//                                    in the name: <name> is a keyed hash of it, and the key itself is inside.
// All functions need the folder and its opened, unlocked `crypt` (history-crypto.js) and run inside the folder lock.

import { decryptBytes, encryptBytes } from './history-crypto.js';
import { writeFile } from './folder-handles.js';
import { unb64 } from './vault.js';

const DIR = 'audio';
// Sync clients add the name of the computer to a conflict copy: "….mp3" becomes "…-LAPTOP.mp3".
const PLAIN = /^([\w-]+)\.([0-9a-f]{64})[^.]*\.mp3$/;
const ENCRYPTED = /^([\w-]+)\.([0-9a-f]{64})\.([0-9a-f]{16})[^.]*\.margo$/;

const baseName = (id) => id.replace(/[^\w-]/g, '_');
const enc = new TextEncoder();
const dec = new TextDecoder();

async function audioDir(dir, create = false) {
  try {
    return await dir.getDirectoryHandle(DIR, { create });
  } catch (err) {
    if (err.name === 'NotFoundError') return null;
    throw err;
  }
}

async function nameOf(crypt, chatBase, key) {
  if (!crypt.on) return `${chatBase}.${key}.mp3`;
  const mac = await crypto.subtle.importKey('raw', unb64(crypt.raws[crypt.kid]), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sum = new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(`audio ${key}`)));
  return `${chatBase}.${[...sum].map((b) => b.toString(16).padStart(2, '0')).join('')}.${crypt.kid}.margo`;
}

async function readFile(sub, name) {
  try {
    return await (await sub.getFileHandle(name)).getFile();
  } catch (err) {
    if (err.name === 'NotFoundError') return null;
    throw err;
  }
}

/** Encrypted content: the clip key, a line break, the audio. */
async function decryptAudio(crypt, file) {
  const { bytes, kid } = await decryptBytes(crypt, file, 'audio');
  const end = bytes.indexOf(10);
  return { key: dec.decode(bytes.subarray(0, end)), audio: bytes.slice(end + 1), kid };
}

async function writeAudio(sub, crypt, chatBase, key, audio) {
  const name = await nameOf(crypt, chatBase, key);
  const plain = new Uint8Array(audio);
  const data = crypt.on ? await encryptBytes(crypt, new Uint8Array(await new Blob([key, '\n', plain]).arrayBuffer()), 'audio') : plain;
  await writeFile(sub, name, data);
  return name;
}

export async function putAudio(dir, crypt, { key, chat, blob }) {
  await writeAudio(await audioDir(dir, true), crypt, baseName(chat), key, await blob.arrayBuffer());
}

/** The audio Blob, or null when the folder does not have it. */
export async function getAudio(dir, crypt, chat, key) {
  const sub = await audioDir(dir);
  const file = sub && (await readFile(sub, await nameOf(crypt, baseName(chat), key)));
  if (!file) return null;
  const audio = crypt.on ? (await decryptAudio(crypt, file)).audio : await file.arrayBuffer();
  return new Blob([audio], { type: 'audio/mpeg' });
}

export async function removeAudio(dir, crypt, clips) {
  const sub = await audioDir(dir);
  if (!sub) return;
  for (const { chat, key } of clips) {
    await sub.removeEntry(await nameOf(crypt, baseName(chat), key)).catch((err) => {
      if (err.name !== 'NotFoundError') throw err;
    });
  }
}

/** Deletes all audio of the chats; it does not need the key. */
export async function removeChatAudio(dir, chats) {
  const sub = chats.length ? await audioDir(dir) : null;
  if (!sub) return;
  const bases = new Set(chats.map(baseName));
  const names = [];
  for await (const [name, entry] of sub.entries()) if (entry.kind === 'file' && bases.has(name.split('.')[0])) names.push(name);
  for (const name of names) await sub.removeEntry(name);
}

/** Names of files in the other form (plain in an encrypted folder or the other way round) or with an old key. */
export async function audioToConvert(dir, crypt) {
  const sub = await audioDir(dir);
  const names = [];
  if (!sub) return names;
  for await (const [name, entry] of sub.entries()) {
    if (entry.kind !== 'file') continue;
    const kid = name.match(ENCRYPTED)?.[3];
    if (kid ? (!crypt.on || kid !== crypt.kid) && !crypt.dropped.includes(kid) : crypt.on && PLAIN.test(name)) names.push(name);
  }
  return names;
}

/** Rewrites one file in the current form. The original is removed only after its replacement was read back. */
export async function convertAudio(dir, crypt, name) {
  const sub = await audioDir(dir);
  const file = sub && (await readFile(sub, name));
  if (!file) return;
  const plain = name.match(PLAIN);
  const { key, audio } = plain ? { key: plain[2], audio: new Uint8Array(await file.arrayBuffer()) } : await decryptAudio(crypt, file);
  const target = await writeAudio(sub, crypt, name.split('.')[0], key, audio);
  const written = await readFile(sub, target);
  const copy = crypt.on ? (await decryptAudio(crypt, written)).audio : new Uint8Array(await written.arrayBuffer());
  if (copy.length !== audio.length || copy.some((b, i) => b !== audio[i])) throw new Error('The written file differs.');
  if (target !== name) await sub.removeEntry(name);
}
