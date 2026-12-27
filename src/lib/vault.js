// Encrypted storage for API keys.
//
// Keys are stored encrypted (AES-GCM 256) in chrome.storage.local.
// mode "password": the AES key is derived from the user's password (PBKDF2,
//   SHA-256, 600k iterations). After unlocking, the derived key is kept only in
//   chrome.storage.session (memory, cleared when the browser closes).
// mode "local": a random AES key is stored next to the data. This only keeps
//   keys from being readable as plain text; it is not real protection.
import { t } from './i18n.js';

const PBKDF2_ITERATIONS = 600000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    base,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function importRaw(raw) {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

export async function encryptJson(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { iv: b64(iv), data: b64(data) };
}

export async function decryptJson(key, box) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(box.iv) },
    key,
    unb64(box.data),
  );
  return JSON.parse(dec.decode(plain));
}

async function getVault() {
  const { vault } = await chrome.storage.local.get('vault');
  return vault || null;
}

async function getSessionKey() {
  const vault = await getVault();
  if (!vault) return null;
  if (vault.mode === 'local') return importRaw(unb64(vault.localKey));
  const { vaultKey } = await chrome.storage.session.get('vaultKey');
  if (vaultKey) return importRaw(unb64(vaultKey));
  // "Don't ask after browser start": the unlocked key was kept in local storage.
  if (vault.requirePassword === false && vault.rememberedKey) {
    await chrome.storage.session.set({ vaultKey: vault.rememberedKey });
    return importRaw(unb64(vault.rememberedKey));
  }
  return null;
}

/** Stores the unlocked key so the next browser start does not ask (only when the user turned that on). */
async function rememberKey(vault, rawB64) {
  if (vault.requirePassword === false) vault.rememberedKey = rawB64;
  else delete vault.rememberedKey;
}

export async function vaultStatus() {
  const vault = await getVault();
  if (!vault) return { exists: false, mode: null, unlocked: false };
  const key = await getSessionKey();
  return {
    exists: true,
    mode: vault.mode,
    unlocked: !!key,
    requirePassword: vault.requirePassword !== false,
    passkey: vault.mode === 'password' && !!vault.passkey,
  };
}

/** Create a new vault. password = '' means mode "local". Existing keys are kept if unlocked. */
export async function setupVault(password) {
  const previous = await getVault();
  let keys = {};
  try {
    keys = (await getKeys()) || {};
  } catch {
    keys = {};
  }
  const historyKeys = await getHistoryKeys().catch(() => null);
  let key;
  let vault;
  if (password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    key = await deriveKey(password, salt);
    vault = { mode: 'password', salt: b64(salt) };
    if (previous?.requirePassword === false) vault.requirePassword = false;
    const raw = b64(await crypto.subtle.exportKey('raw', key));
    await chrome.storage.session.set({ vaultKey: raw });
    await rememberKey(vault, raw);
  } else {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    key = await importRaw(raw);
    vault = { mode: 'local', localKey: b64(raw) };
    await chrome.storage.session.remove('vaultKey');
  }
  vault.box = await encryptJson(key, keys);
  if (password && historyKeys && Object.keys(historyKeys).length) vault.historyKeys = await encryptJson(key, historyKeys);
  await writeVault(vault);
}

/** Returns true if the password is correct. */
export async function unlock(password) {
  const vault = await getVault();
  if (!vault || vault.mode !== 'password') return true;
  const key = await deriveKey(password, unb64(vault.salt));
  try {
    await decryptJson(key, vault.box);
  } catch {
    return false;
  }
  const raw = b64(await crypto.subtle.exportKey('raw', key));
  await chrome.storage.session.set({ vaultKey: raw });
  if (vault.requirePassword === false) {
    await rememberKey(vault, raw);
    await chrome.storage.local.set({ vault });
  }
  return true;
}

/** Locks the keys. A remembered key is forgotten too, so the password is needed again. */
export async function lock() {
  // Forget the remembered key first: removing the session key wakes listeners that read the
  // vault, and with the remembered key still there they would unlock it again at once.
  const vault = await getVault();
  if (vault?.rememberedKey) {
    delete vault.rememberedKey;
    await chrome.storage.local.set({ vault });
  }
  await chrome.storage.session.remove('vaultKey');
}

/**
 * required = false: after unlocking once, the keys stay unlocked across browser restarts
 * (the key is kept in local storage). Turning it off needs the vault to be unlocked.
 */
export async function setRequirePassword(required) {
  const vault = await getVault();
  if (!vault || vault.mode !== 'password') return;
  if (required) {
    delete vault.requirePassword;
    delete vault.rememberedKey;
  } else {
    const { vaultKey } = await chrome.storage.session.get('vaultKey');
    if (!vaultKey) throw new Error(t('Unlock the keys first.'));
    vault.requirePassword = false;
    vault.rememberedKey = vaultKey;
  }
  await chrome.storage.local.set({ vault });
}

/** Returns {provider: apiKey} or null when the vault is locked. */
export async function getKeys() {
  const vault = await getVault();
  if (!vault) return {};
  const key = await getSessionKey();
  if (!key) return null;
  return decryptJson(key, vault.box);
}

export async function saveKeys(keys) {
  let vault = await getVault();
  if (!vault) {
    await setupVault('');
    vault = await getVault();
  }
  const key = await getSessionKey();
  if (!key) throw new Error(t('The key vault is locked.'));
  vault.box = await encryptJson(key, keys);
  await writeVault(vault);
}

// ---------- Keys of the encrypted history folder (see history-crypto.js) ----------
// Kept next to the API keys, encrypted with the same key, so unlocking the vault opens the history too.

/** {key id: raw key in base64}, or null when there is no password or the vault is locked. */
export async function getHistoryKeys() {
  const vault = await getVault();
  if (vault?.mode !== 'password') return null;
  const key = await getSessionKey();
  if (!key) return null;
  return vault.historyKeys ? decryptJson(key, vault.historyKeys) : {};
}

export async function saveHistoryKeys(historyKeys) {
  const vault = await getVault();
  const key = vault?.mode === 'password' ? await getSessionKey() : null;
  if (!key) throw new Error(t('The key vault is locked.'));
  vault.historyKeys = await encryptJson(key, historyKeys);
  await writeVault(vault);
}

/** The key made from the user's password and the salt it was made with, or null when not available. */
export async function passwordKey() {
  const vault = await getVault();
  const key = vault?.mode === 'password' ? await getSessionKey() : null;
  return key ? { key, salt: vault.salt } : null;
}

export async function resetVault() {
  await chrome.storage.local.remove('vault');
  await chrome.storage.session.remove('vaultKey');
  if (await syncEnabled()) await chrome.storage.sync.remove('vault_sync');
}

// ---------- Sync between computers ----------
// Only a password-protected vault is synced: salt + encrypted boxes (API keys, history folder keys). The password, the unlocked
// key and a remembered key never leave this computer.

async function syncEnabled() {
  const { settings } = await chrome.storage.local.get('settings');
  return settings?.syncSettings !== false;
}

/** Saves a vault whose encrypted content changed, and mirrors it to sync. */
async function writeVault(vault) {
  vault.updatedAt = Date.now();
  await chrome.storage.local.set({ vault });
  await pushVault(vault).catch((err) => console.warn('Margo: key sync failed', err));
}

async function pushVault(vault) {
  if (!(await syncEnabled())) return;
  if (vault.mode !== 'password') {
    await chrome.storage.sync.remove('vault_sync');
    return;
  }
  const { salt, box, updatedAt, historyKeys } = vault;
  await chrome.storage.sync.set({ vault_sync: { salt, box, updatedAt, ...(historyKeys && { historyKeys }) } });
}

/** Takes the synced vault when it is newer. A vault without a password on this computer is never replaced. */
export async function pullVault() {
  if (!(await syncEnabled())) return false;
  const { vault_sync: remote } = await chrome.storage.sync.get('vault_sync');
  if (!remote) return false;
  const local = await getVault();
  if (local && (local.mode !== 'password' || (local.updatedAt || 0) >= remote.updatedAt)) return false;
  const next = { mode: 'password', salt: remote.salt, box: remote.box, updatedAt: remote.updatedAt };
  if (local?.requirePassword === false) next.requirePassword = false;
  if (local && local.salt === remote.salt && local.rememberedKey) next.rememberedKey = local.rememberedKey;
  // Same password = same key, so the Windows Hello / Touch ID unlock of this computer still works.
  if (local && local.salt === remote.salt && local.passkey) next.passkey = local.passkey;
  // A computer with an older version of Margo syncs the vault without the history keys.
  const historyKeys = remote.historyKeys || (local?.salt === remote.salt && local.historyKeys);
  if (historyKeys) next.historyKeys = historyKeys;
  if (!local || local.salt !== remote.salt) await chrome.storage.session.remove('vaultKey');
  await chrome.storage.local.set({ vault: next });
  return true;
}

/** Pull a newer synced vault, or push this one when sync has nothing newer. */
export async function syncVault() {
  if (await pullVault()) return;
  const local = await getVault();
  if (!local || local.mode !== 'password' || !(await syncEnabled())) return;
  const { vault_sync: remote } = await chrome.storage.sync.get('vault_sync');
  if (!local.updatedAt) {
    local.updatedAt = Date.now();
    await chrome.storage.local.set({ vault: local });
  }
  if (!remote || local.updatedAt > remote.updatedAt) await pushVault(local);
}

// ---------- Unlock with Windows Hello / Touch ID ----------
// A passkey on this computer with the WebAuthn PRF extension gives a secret that only the
// operating system releases after fingerprint, face or PIN. That secret encrypts a copy of the
// password-derived key. The copy stays on this computer (never synced); the password keeps
// working, and changing it removes the copy.

const PRF_INFO = enc.encode('margo-vault-unlock-v1');

export function passkeyAvailable() {
  return typeof PublicKeyCredential !== 'undefined' && !!navigator.credentials;
}

async function wrappingKey(prfOutput) {
  const base = await crypto.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: PRF_INFO },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function prfSecret(credentialId, prfSalt) {
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: credentialId }],
      userVerification: 'required',
      timeout: 120000,
      extensions: { prf: { eval: { first: prfSalt } } },
    },
  });
  const out = assertion?.getClientExtensionResults().prf?.results?.first;
  if (!out) throw new Error(t('This computer cannot unlock with Windows Hello / Touch ID.'));
  return out;
}

/** Turns on the unlock with Windows Hello / Touch ID. The keys must be unlocked. */
export async function enablePasskey() {
  const vault = await getVault();
  if (!vault || vault.mode !== 'password') throw new Error(t('Set a password first.'));
  const { vaultKey } = await chrome.storage.session.get('vaultKey');
  if (!vaultKey) throw new Error(t('Unlock the keys first.'));
  const prfSalt = crypto.getRandomValues(new Uint8Array(32));
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Margo' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Margo', displayName: 'Margo' },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged',
      },
      timeout: 120000,
      extensions: { prf: { eval: { first: prfSalt } } },
    },
  });
  const prf = cred.getClientExtensionResults().prf;
  if (!prf?.enabled && !prf?.results?.first) {
    throw new Error(t('This computer cannot unlock with Windows Hello / Touch ID.'));
  }
  // Some systems return the secret only when the passkey is used, not when it is created.
  const secret = prf.results?.first || (await prfSecret(cred.rawId, prfSalt));
  const box = await encryptJson(await wrappingKey(secret), vaultKey);
  vault.passkey = { id: b64(cred.rawId), salt: b64(prfSalt), box };
  await chrome.storage.local.set({ vault });
}

export async function disablePasskey() {
  const vault = await getVault();
  if (!vault?.passkey) return;
  delete vault.passkey;
  await chrome.storage.local.set({ vault });
}

/** Returns true when the keys were unlocked with Windows Hello / Touch ID. */
export async function unlockWithPasskey() {
  const vault = await getVault();
  if (!vault?.passkey) return false;
  const secret = await prfSecret(unb64(vault.passkey.id), unb64(vault.passkey.salt));
  let raw;
  try {
    raw = await decryptJson(await wrappingKey(secret), vault.passkey.box);
    await decryptJson(await importRaw(unb64(raw)), vault.box);
  } catch {
    return false;
  }
  await chrome.storage.session.set({ vaultKey: raw });
  if (vault.requirePassword === false) {
    await rememberKey(vault, raw);
    await chrome.storage.local.set({ vault });
  }
  return true;
}
