// Settings and conversation history, kept in chrome.storage.local.
import { writeToFolder, markDeletedInFolder, syncWithFolder, syncAudio, removeAudioFromFolder } from './history-folder.js';
import { deleteClipsWhere } from './speech-cache.js';
// Settings can also be mirrored to chrome.storage.sync so they follow the browser account.

const BUTTONS = {
  en: [
    {
      id: 'btn-short',
      name: 'Summary',
      prompt:
        'Write the point of the article in at most 3 short sentences. Then summarize the key ideas of the text in short paragraphs.',
      useContext: true,
    },
    {
      id: 'btn-long',
      name: 'Detailed summary',
      prompt:
        'Write a detailed summary of the page content. Split it into sections with headings and include all important facts, numbers and conclusions.',
      useContext: true,
    },
    {
      id: 'btn-critique',
      name: 'Critique',
      prompt:
        'Write a short critique of the text or its context based on the quality of the content. It can be positive too, not only negative.',
      useContext: true,
    },
    {
      id: 'btn-points',
      name: 'What is it about?',
      prompt:
        'Explain the topic of the text to someone who knows little or nothing about it: briefly introduce them to the subject, then explain the aspects of the content in relation to the topic. At the end give a short critique (positive or negative, whichever the context calls for more).',
      useContext: true,
    },
  ],
  sk: [
    {
      id: 'btn-short',
      name: 'Zhrnutie',
      prompt:
        'Napíš pointu článku do max. 3 krátkych viet. Potom zhrň kľúčové myšlienky textu do krátkych odstavcov.',
      useContext: true,
    },
    {
      id: 'btn-long',
      name: 'Podrobné zhrnutie',
      prompt:
        'Urob podrobné zhrnutie obsahu stránky. Rozdeľ ho do sekcií s nadpismi a uveď všetky dôležité fakty, čísla a závery.',
      useContext: true,
    },
    {
      id: 'btn-critique',
      name: 'Kritika',
      prompt:
        'Napíš krátku kritiku textu respektive kontextu podľa kvality obsahu. Môže byť aj pozitívna, nie len negatívna.',
      useContext: true,
    },
    {
      id: 'btn-points',
      name: 'O čo ide?',
      prompt:
        'Vysvetli tému, ktorou sa text zaoberá ako človeku, ktorý vie o téme veľmi málo alebo nič tak, že ho v krátkosti uvedieš do problematiky a potom mu vysvetlíš aspekty obsahu vzhľadom na tému. Na záver daj krátku kritiku (môže byť pozitívna alebo negatívna, podľa toho, čo je viac vzhľadom na kontext potrebné).',
      useContext: true,
    },
  ],
};

/** Built-in buttons of the menu under selected text. `ask` = the user writes a question first. */
const SELECTION_ACTIONS = {
  en: [
    {
      id: 'sel-explain',
      name: 'Explain',
      prompt:
        'Explain the selected text. If it is a word or a short phrase, say what it means in this context. If it is a longer passage, explain it simply and briefly.',
    },
    { id: 'sel-ask', name: 'Ask', prompt: '', ask: true },
    { id: 'sel-summarize', name: 'Summarize', prompt: 'Summarize the selected text in a few sentences.' },
  ],
  sk: [
    {
      id: 'sel-explain',
      name: 'Vysvetliť',
      prompt:
        'Vysvetli označený text. Ak je to slovo alebo krátke spojenie, povedz, čo znamená v tejto súvislosti. Ak je to dlhšia pasáž, vysvetli ju jednoducho a stručne.',
    },
    { id: 'sel-ask', name: 'Opýtať sa', prompt: '', ask: true },
    { id: 'sel-summarize', name: 'Zhrnúť', prompt: 'Zhrň označený text do niekoľkých viet.' },
  ],
};

/** Built-in buttons of earlier versions: when still unedited, they are replaced by the current ones. */
const OLD_BUTTONS = [
  ['btn-short', 'Short summary', 'Write a short summary of the page content in 3 to 5 sentences.'],
  ['btn-short', 'Krátke zhrnutie', 'Urob krátke zhrnutie obsahu stránky v 3 až 5 vetách.'],
  ['btn-points', 'Key points', 'List the most important points of the page content as a short list.'],
  ['btn-points', 'Kľúčové body', 'Vypíš najdôležitejšie body obsahu stránky ako stručný zoznam.'],
];

const YOUTUBE_PROMPT = {
  en: 'Summarize this YouTube video from its subtitles: what it is about, the main points and conclusions. If subtitles are not available, say so and summarize at least the video description.',
  sk: 'Zhrň obsah tohto YouTube videa podľa jeho titulkov: o čom je, hlavné body a závery. Ak titulky nie sú k dispozícii, povedz to a zhrň aspoň popis videa.',
};

const uiKey = (lang) => (lang === 'sk' ? 'sk' : 'en');

export function defaultButtons(lang) {
  return structuredClone(BUTTONS[uiKey(lang)]);
}

export function defaultSelectionActions(lang) {
  return structuredClone(SELECTION_ACTIONS[uiKey(lang)]);
}

export function defaultYoutubePrompt(lang) {
  return YOUTUBE_PROMPT[uiKey(lang)];
}

export const DEFAULT_SETTINGS = {
  uiLanguage: 'en',
  language: 'auto',
  systemPrompt: '',
  selectedModels: [{ provider: 'openrouter', model: 'openrouter/auto' }],
  favoriteModels: [{ provider: 'openrouter', model: 'openrouter/auto' }],
  pageContext: true,
  reasoning: false,
  autoSpeak: false, // read each new answer aloud when it is done
  dictationAutoSend: false, // send the dictated text as soon as dictation stops
  dictationSilence: 8, // stop dictation after this many seconds of silence (0 = never)
  webSearch: true,
  searchMode: 'auto', // 'auto' = the model's own search when it has one; 'always' = searchEngine
  searchEngine: 'exa', // exa | parallel | firecrawl (through OpenRouter)
  ttsVoice: '',
  ttsRate: 1,
  sttEngine: 'browser', // browser | openrouter | openai | custom
  sttModel: '',
  ttsEngine: 'browser', // browser | azure | openrouter | openai | custom
  ttsAiVoice: '',
  ttsModel: '',
  audioKeep: 'chat', // audio of a paid voice: 'chat' = as long as its chat, 'session' = until the browser is closed
  azureRegion: '',
  azureVoice: 'sk-SK-ViktoriaNeural',
  fontSize: 14,
  youtubeButton: true,
  youtubePrompt: null, // null = default for the interface language
  selectionMenu: true, // the small menu under text selected on a web page
  selectionActions: null, // buttons of that menu, see selection.js; null = defaults for the interface language
  shortcutButtons: [null, null, null], // ids of the buttons run by the keyboard shortcuts, see shortcuts.js
  youtubeModel: null, // {provider, model} for that button; null = the model selected in the panel
  maxContextChars: 100000,
  dailyLimit: 0, // USD; the panel warns near and over it (0 = no limit)
  monthlyLimit: 0,
  syncSettings: true,
  providers: {
    ollama: { baseUrl: 'http://localhost:11434' },
  },
  buttons: null, // null = defaults for the interface language
};

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  const merged = { ...structuredClone(DEFAULT_SETTINGS), ...(settings || {}) };
  merged.providers = { ...DEFAULT_SETTINGS.providers, ...(settings?.providers || {}) };
  if (!Array.isArray(merged.selectedModels) || merged.selectedModels.length === 0) {
    merged.selectedModels = structuredClone(DEFAULT_SETTINGS.selectedModels);
  }
  if (!Array.isArray(merged.favoriteModels) || merged.favoriteModels.length === 0) {
    merged.favoriteModels = structuredClone(merged.selectedModels);
  }
  if (!Array.isArray(merged.selectionActions)) {
    // The first 1.1.0 builds kept only the user's own buttons, under another name.
    const own = Array.isArray(merged.selectionButtons) ? merged.selectionButtons : [];
    merged.selectionActions = [...defaultSelectionActions(merged.uiLanguage), ...own];
  }
  delete merged.selectionButtons;
  if (!Array.isArray(merged.buttons)) merged.buttons = defaultButtons(merged.uiLanguage);
  if (!merged.youtubePrompt) merged.youtubePrompt = defaultYoutubePrompt(merged.uiLanguage);
  return localizeBuiltins(merged);
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch, updatedAt: Date.now() };
  await chrome.storage.local.set({ settings: next });
  if (next.syncSettings !== false) pushSync(next).catch((err) => console.warn('Margo: sync failed', err));
  return next;
}

/**
 * When the interface language changes, built-in buttons and the video prompt that the
 * user has not edited are swapped for the new language's version.
 */
/**
 * Built-in buttons and the video prompt that the user has not edited follow the interface language
 * (they may have been saved in another language). Edited texts stay as they are.
 */
function localizeBuiltins(settings) {
  const lang = uiKey(settings.uiLanguage);
  const localize = (list, builtins, old = []) =>
    list.map((b) => {
      const untouched =
        Object.values(builtins).some((defs) => defs.some((d) => d.id === b.id && d.name === b.name && d.prompt === b.prompt)) ||
        old.some(([id, name, prompt]) => id === b.id && name === b.name && prompt === b.prompt);
      const target = builtins[lang].find((d) => d.id === b.id);
      return untouched && target ? { ...b, name: target.name, prompt: target.prompt } : b;
    });
  settings.buttons = localize(settings.buttons, BUTTONS, OLD_BUTTONS);
  settings.selectionActions = localize(settings.selectionActions, SELECTION_ACTIONS);
  if (Object.values(YOUTUBE_PROMPT).includes(settings.youtubePrompt)) settings.youtubePrompt = YOUTUBE_PROMPT[lang];
  return settings;
}

// ---------- Export / import ----------

/** Settings that stay on one device: voices and local server addresses differ between computers. */
const DEVICE_ONLY = ['ttsVoice', 'providers', 'updatedAt'];

export function portableSettings(settings) {
  const out = { ...settings };
  for (const k of DEVICE_ONLY) delete out[k];
  return out;
}

export async function importSettings(data) {
  if (!data || data.app !== 'margo' || typeof data.settings !== 'object') return false;
  const allowed = Object.keys(DEFAULT_SETTINGS).filter((k) => !DEVICE_ONLY.includes(k));
  const patch = {};
  const ENGINES = {
    sttEngine: ['browser', 'openrouter', 'openai', 'custom'],
    ttsEngine: ['browser', 'azure', 'openrouter', 'openai', 'custom'],
    audioKeep: ['chat', 'session'],
  };
  for (const k of allowed) {
    if (!(k in data.settings)) continue;
    const v = data.settings[k];
    const def = DEFAULT_SETTINGS[k];
    // Only values of the expected type; engines from a fixed list (an engine decides which API key is used).
    if (def !== null && v !== null && typeof v !== typeof def) continue;
    if (ENGINES[k] && !ENGINES[k].includes(v)) continue;
    patch[k] = v;
  }
  await saveSettings(patch);
  return true;
}

// ---------- Sync between computers (chrome.storage.sync, via the browser account) ----------
// storage.sync allows about 8 KB per item, so the JSON is split into chunks.

const CHUNK = 6000;

async function pushSync(settings) {
  const json = JSON.stringify(portableSettings(settings));
  const parts = {};
  let n = 0;
  for (let i = 0; i < json.length; i += CHUNK) parts[`settings_${n++}`] = json.slice(i, i + CHUNK);
  const old = (await chrome.storage.sync.get('settings_meta')).settings_meta;
  await chrome.storage.sync.set({ ...parts, settings_meta: { n, updatedAt: settings.updatedAt } });
  if (old && old.n > n) {
    await chrome.storage.sync.remove(Array.from({ length: old.n - n }, (_, i) => `settings_${n + i}`));
  }
}

/** Takes settings from sync when they are newer than the local ones. Returns true if anything changed. */
export async function pullSync() {
  const { settings } = await chrome.storage.local.get('settings');
  if (settings && settings.syncSettings === false) return false;
  const { settings_meta: meta } = await chrome.storage.sync.get('settings_meta');
  if (!meta || !meta.n) return false;
  if (settings?.updatedAt && settings.updatedAt >= meta.updatedAt) return false;
  const keys = Array.from({ length: meta.n }, (_, i) => `settings_${i}`);
  const parts = await chrome.storage.sync.get(keys);
  let remote;
  try {
    remote = JSON.parse(keys.map((k) => parts[k] || '').join(''));
  } catch {
    return false;
  }
  const local = settings || {};
  const next = { ...local, ...remote };
  for (const k of DEVICE_ONLY) if (k in local) next[k] = local[k];
  next.updatedAt = meta.updatedAt;
  await chrome.storage.local.set({ settings: next });
  return true;
}

export function onSettingsChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) callback(changes.settings.newValue);
  });
}

/** Pull newer settings from sync, or push local ones when sync has nothing newer. */
export async function syncNow() {
  if (await pullSync()) return;
  const settings = await getSettings();
  if (settings.syncSettings === false) return;
  const { settings_meta: meta } = await chrome.storage.sync.get('settings_meta');
  if (!settings.updatedAt) settings.updatedAt = Date.now();
  if (!meta || settings.updatedAt > meta.updatedAt) await pushSync(settings);
}

// ---------- Conversations ----------

export function newId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listConversations() {
  const { conversations } = await chrome.storage.local.get('conversations');
  return (conversations || []).sort((a, b) => b.updated - a.updated);
}

export async function getConversation(id) {
  const list = await listConversations();
  return list.find((c) => c.id === id) || null;
}

export async function saveConversation(conv) {
  const { conversations } = await chrome.storage.local.get('conversations');
  const list = conversations || [];
  conv.updated = Date.now();
  const idx = list.findIndex((c) => c.id === conv.id);
  if (idx >= 0) list[idx] = conv;
  else list.push(conv);
  await chrome.storage.local.set({ conversations: list });
  writeToFolder(conv).catch(() => {});
}

export async function deleteConversation(id) {
  const { conversations } = await chrome.storage.local.get('conversations');
  await chrome.storage.local.set({
    conversations: (conversations || []).filter((c) => c.id !== id),
  });
  await deleteClipsWhere((c) => c.chat === id).catch(() => {});
  await markDeletedInFolder([id]).catch(() => {});
}

export async function deleteAllConversations() {
  const { conversations } = await chrome.storage.local.get('conversations');
  await chrome.storage.local.set({ conversations: [] });
  await deleteClipsWhere((c) => c.chat).catch(() => {});
  await markDeletedInFolder((conversations || []).map((c) => c.id)).catch(() => {});
}

/** An answer was replaced by a new one: nobody can reach the audio of the old one any more. */
export async function deleteAnswerAudio(chat, answer, keys) {
  await deleteClipsWhere((c) => c.answer === answer || keys.includes(c.key));
  await removeAudioFromFolder(keys.map((key) => ({ chat, key })));
}

/**
 * Merges the history with the history folder. Returns { synced, locked, unreadable, audio }: `locked` says why an
 * encrypted folder could not be opened, `unreadable` counts its files that could not be decrypted.
 * Audio takes longer: `audio` is a promise of the number of audio files that failed.
 */
export async function syncHistory() {
  const { conversations } = await chrome.storage.local.get('conversations');
  const { list: merged, deleted = [], locked = null, unreadable = 0 } = (await syncWithFolder(conversations || [])) || {};
  if (!merged) return { synced: false, locked, unreadable };
  // Reading the folder takes a while: keep chats saved, and leave out chats deleted, in the meantime.
  const before = new Map((conversations || []).map((c) => [c.id, c.updated]));
  const now = new Map(((await chrome.storage.local.get('conversations')).conversations || []).map((c) => [c.id, c]));
  const result = merged.filter((c) => now.has(c.id) || !before.has(c.id));
  for (const c of now.values()) {
    if (before.get(c.id) === c.updated) continue;
    const i = result.findIndex((x) => x.id === c.id);
    if (i < 0) result.push(c);
    else if (c.updated > result[i].updated) result[i] = c;
  }
  await chrome.storage.local.set({ conversations: result });
  const gone = new Set(deleted.filter((id) => !result.some((c) => c.id === id)));
  if (gone.size) await deleteClipsWhere((c) => gone.has(c.chat)).catch(() => {});
  const audio = syncAudio().catch(() => 1);
  return { synced: true, locked, unreadable, audio };
}
