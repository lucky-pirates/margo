import {
  getSettings,
  saveSettings,
  defaultButtons,
  defaultSelectionActions,
  portableSettings,
  importSettings,
  syncNow,
  newId,
  deleteAllConversations,
  syncHistory,
  listConversations,
} from '../lib/storage.js';
import {
  getFolder,
  setFolder,
  forgetFolder,
  folderAccess,
  folderEncryption,
  setFolderEncryption,
  folderPasswordChanged,
} from '../lib/history-folder.js';
import { getAnswersFolder, setAnswersFolder, forgetAnswersFolder } from '../lib/export-answer.js';
import { chatsToMarkdown } from '../lib/export-chats.js';
import {
  vaultStatus,
  setupVault,
  unlock,
  lock,
  getKeys,
  saveKeys,
  resetVault,
  setRequirePassword,
  passkeyAvailable,
  enablePasskey,
  disablePasskey,
  unlockWithPasskey,
  syncVault,
} from '../lib/vault.js';
import { t, setLang, applyI18n, locale } from '../lib/i18n.js';
import { $, today, downloadText } from '../ui/dom.js';
import { GITHUB_URL, ROUTSTR_CONFIDENTIAL_URL } from '../lib/about.js';
import { playSpeech, readingModel, readingLabel, OPENAI_VOICES, SPEECH_PROVIDERS, listSpeechModels, defaultSpeechModel, languageNote } from '../lib/speech.js';
import {
  PROVIDERS,
  PROVIDER_ORDER,
  listModels,
  starterModels,
  formatPrice,
  configureProviders,
  modelKey as mkey,
  loadModelInfo,
  modelLabel,
  SEARCH_ENGINES,
} from '../lib/providers.js';
import {
  loadSpending,
  onSpendingChanged,
  sumSpending,
  formatSum,
  formatReading,
  recordReading,
  parseKey,
  dayKey,
  monthKey,
  previousMonth,
} from '../lib/spending.js';
import { storedAudioSize } from '../lib/speech-cache.js';
import { allLanguages } from '../lib/languages.js';
import { SLOTS, YOUTUBE, chosenButton, defaultButton, shortcutKeys } from '../lib/shortcuts.js';

const MIN_PASSWORD = 12; // for new passwords; shorter ones set earlier keep working

let settings;
let saveTimer;

function flashSaved() {
  const s = $('saved');
  s.classList.remove('hidden');
  clearTimeout(s._t);
  s._t = setTimeout(() => s.classList.add('hidden'), 1200);
}

let pending = {};
function saveSoon(patch) {
  Object.assign(settings, patch);
  Object.assign(pending, patch);
  if (patch.buttons) renderShortcuts(); // names and order of the buttons
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const toSave = pending;
    pending = {};
    settings = await saveSettings(toSave);
    flashSaved();
    if (toSave.providers) {
      configureProviders(settings);
      renderModelTabs();
    }
  }, 400);
}

// ---------------------------------------------------------------- answers

function initAnswers() {
  const sel = $('language');
  sel.append(new Option(t('Automatic (language of the question)'), 'auto'));
  for (const l of allLanguages()) {
    sel.append(new Option(l.name === l.english ? l.name : `${l.name} – ${l.english}`, l.code));
  }
  sel.value = settings.language;
  sel.addEventListener('change', () => saveSoon({ language: sel.value }));

  $('system-prompt').value = settings.systemPrompt || '';
  $('system-prompt').addEventListener('input', (e) => saveSoon({ systemPrompt: e.target.value }));

  $('web-search').checked = settings.webSearch !== false;
  const searchDeps = () => {
    // Search settings are greyed out while web search is off.
    for (const id of ['search-mode', 'search-engine']) {
      $(id).disabled = !$('web-search').checked;
      $(id).closest('.field').classList.toggle('off', !$('web-search').checked);
    }
  };
  $('web-search').addEventListener('change', (e) => {
    saveSoon({ webSearch: e.target.checked });
    searchDeps();
  });
  searchDeps();
  $('search-engine').value = SEARCH_ENGINES.includes(settings.searchEngine) ? settings.searchEngine : 'exa';
  $('search-mode').value = settings.searchMode === 'always' ? 'always' : 'auto';
  $('search-mode').addEventListener('change', (e) => saveSoon({ searchMode: e.target.value }));
  $('search-engine').addEventListener('change', (e) => saveSoon({ searchEngine: e.target.value }));

  $('max-context').value = settings.maxContextChars;
  // Rough input-token estimate: about 4 characters per token in English, 2.5 in Slovak and similar.
  const showTokens = () => {
    const n = Number($('max-context').value) || 0;
    const k = (x) => (x >= 1000 ? `${Math.round(x / 1000)}k` : String(Math.round(x)));
    $('max-context-tokens').textContent = n ? t('≈ {min}–{max} input tokens', { min: k(n / 4), max: k(n / 2.5) }) : '';
  };
  showTokens();
  $('max-context').addEventListener('input', showTokens);
  $('max-context').addEventListener('change', (e) => {
    const v = Math.max(5000, Number(e.target.value) || 100000);
    e.target.value = v;
    saveSoon({ maxContextChars: v });
  });
}

// ---------------------------------------------------------------- models

const mstate = { provider: 'openrouter', models: [], info: {} };
async function loadInfo() {
  mstate.info = await loadModelInfo();
}

const favLabel = (f) => modelLabel(mstate.info, f.provider, f.model);

function renderFavs() {
  const box = $('fav-list');
  box.textContent = '';
  for (const f of settings.favoriteModels) {
    const chip = document.createElement('span');
    chip.className = 'fav';
    chip.append(favLabel(f));
    const price = document.createElement('span');
    price.className = 'price';
    price.textContent = formatPrice(mstate.info[mkey(f.provider, f.model)]);
    const x = document.createElement('button');
    x.textContent = '✕';
    x.title = t('Remove from list');
    x.disabled = settings.favoriteModels.length === 1;
    x.addEventListener('click', () => toggleFav(f.provider, f.model));
    chip.append(price, x);
    box.append(chip);
  }
  // Buttons choose from the same models.
  for (const select of document.querySelectorAll('select.button-model')) fillModelSelect(select);
}

/** The model of one button: the one selected in the panel, or a model from the list on the AI and models page. */
function modelSelect(chosen, onChange) {
  const select = document.createElement('select');
  select.className = 'button-model';
  select.chosen = chosen;
  select.addEventListener('change', () => {
    select.chosen = select.value ? JSON.parse(select.value) : null;
    onChange(select.chosen);
  });
  fillModelSelect(select);
  return select;
}

function fillModelSelect(select) {
  const value = (m) => JSON.stringify({ provider: m.provider, model: m.model });
  const { chosen } = select;
  const models = [...settings.favoriteModels];
  // A model taken off the list meanwhile stays with its button until another one is chosen.
  if (chosen && !models.some((m) => value(m) === value(chosen))) models.push(chosen);
  select.replaceChildren(
    new Option(t('The model selected in the panel'), ''),
    ...models.map((m) => new Option(favLabel(m), value(m))),
  );
  select.value = chosen ? value(chosen) : '';
}

function toggleFav(provider, model) {
  const favs = settings.favoriteModels;
  const i = favs.findIndex((f) => f.provider === provider && f.model === model);
  if (i >= 0) {
    if (favs.length === 1) return;
    favs.splice(i, 1);
  } else {
    favs.push({ provider, model });
  }
  const patch = { favoriteModels: favs };
  const sel = settings.selectedModels[0];
  if (!favs.some((f) => f.provider === sel.provider && f.model === sel.model)) patch.selectedModels = [favs[0]];
  saveSoon(patch);
  renderFavs();
  renderModelList();
}

function renderModelTabs() {
  const sel = $('model-provider');
  sel.textContent = '';
  for (const p of PROVIDER_ORDER) sel.append(new Option(PROVIDERS[p].name, p));
  sel.value = mstate.provider;
}

async function loadModelList(force) {
  const provider = mstate.provider;
  const status = $('model-status');
  status.textContent = t('Loading models…');
  mstate.models = [];
  renderModelList();
  try {
    const keys = await getKeys();
    const apiKey = keys?.[provider];
    if (!apiKey && (provider === 'openai' || provider === 'anthropic')) {
      throw new Error(t('To load {name} models, first save its API key and unlock the keys.', { name: PROVIDERS[provider].name }));
    }
    const models = await listModels(provider, apiKey, settings, force);
    if (provider !== mstate.provider) return;
    mstate.models = models;
    await loadInfo();
    status.textContent = t('{n} models', { n: models.length });
    renderModelList();
    renderFavs();
  } catch (err) {
    if (provider === mstate.provider) status.textContent = `⚠ ${err.message}`;
  }
}

function renderModelList() {
  const list = $('model-list');
  list.textContent = '';
  const q = $('model-search').value.trim().toLowerCase();
  let models = mstate.models.filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q));
  if ($('model-sort').value === 'price') {
    const p = (m) => (m.input == null ? Infinity : m.input + m.output * 3);
    models = [...models].sort((a, b) => p(a) - p(b));
  }
  for (const m of models.slice(0, 600)) {
    const li = document.createElement('li');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = settings.favoriteModels.some((f) => f.provider === mstate.provider && f.model === m.id);
    const text = document.createElement('div');
    text.className = 'm-text';
    const name = document.createElement('div');
    name.textContent = m.name;
    const meta = document.createElement('div');
    meta.className = 'm-meta';
    meta.textContent = [formatPrice(m), m.context ? t('{n}k context', { n: Math.round(m.context / 1000) }) : '', m.id !== m.name ? m.id : '']
      .filter(Boolean)
      .join(' · ');
    text.append(name, meta);
    li.append(cb, text);
    li.addEventListener('click', (e) => {
      if (e.target !== cb) cb.checked = !cb.checked;
      toggleFav(mstate.provider, m.id);
    });
    list.append(li);
  }
}

async function initModels() {
  await loadInfo();
  renderFavs();
  renderModelTabs();
  $('model-provider').addEventListener('change', (e) => {
    mstate.provider = e.target.value;
    loadModelList(false);
  });
  $('model-search').addEventListener('input', renderModelList);
  $('model-sort').addEventListener('change', renderModelList);
  $('model-refresh').addEventListener('click', () => loadModelList(true));
  loadModelList(false);
}

// ---------------------------------------------------------------- look

function initLook() {
  const r = $('font-size');
  const show = () => {
    $('font-size-val').textContent = `${r.value} px`;
    $('font-preview').style.fontSize = `${r.value}px`;
  };
  r.value = settings.fontSize || 14;
  show();
  r.addEventListener('input', () => {
    show();
    saveSoon({ fontSize: Number(r.value) });
  });
}

// ---------------------------------------------------------------- speech engines and models

/** Speech follows the answer language (not the interface language); "automatic" falls back to the browser's. */
const answerLanguage = () =>
  (settings.language && settings.language !== 'auto' ? settings.language : navigator.language).slice(0, 2).toLowerCase();

/** Test sentence for "Try it", in the answer language. */
const VOICE_SAMPLES = {
  en: 'Hello, this is how my voice sounds when reading answers.',
  sk: 'Ahoj, takto znie môj hlas, keď čítam odpovede.',
  cs: 'Ahoj, takhle zní můj hlas, když čtu odpovědi.',
  de: 'Hallo, so klingt meine Stimme, wenn ich Antworten vorlese.',
  fr: 'Bonjour, voici ma voix quand je lis les réponses.',
  es: 'Hola, así suena mi voz cuando leo las respuestas.',
  it: 'Ciao, questa è la mia voce quando leggo le risposte.',
  pl: 'Cześć, tak brzmi mój głos, gdy czytam odpowiedzi.',
  hu: 'Szia, így szól a hangom, amikor felolvasom a válaszokat.',
  uk: 'Привіт, так звучить мій голос, коли я читаю відповіді.',
  ru: 'Привет, так звучит мой голос, когда я читаю ответы.',
  pt: 'Olá, é assim que soa a minha voz ao ler as respostas.',
  nl: 'Hallo, zo klinkt mijn stem als ik antwoorden voorlees.',
};

const ENGINE_LABELS = {
  stt: {
    browser: 'Browser (built-in speech recognition, free)',
    openrouter: 'OpenRouter',
    openai: 'OpenAI',
    custom: 'Custom API',
  },
  tts: {
    browser: 'Browser (voices of the system and browser, free)',
    azure: 'Azure Speech (Microsoft neural voices, has a free tier)',
    openrouter: 'OpenRouter',
    openai: 'OpenAI (paid; OpenAI ends this service on 6 January 2027)',
    custom: 'Custom API',
  },
};
const speechModelCache = new Map();
let speechKeys = {};

/** Fills both engine lists: the browser (and Azure for reading) plus the AI providers that can be used. */
async function renderSpeechEngines() {
  speechKeys = (await getKeys().catch(() => null)) || {};
  for (const kind of ['stt', 'tts']) {
    const sel = $(`${kind}-engine`);
    const current = settings[`${kind}Engine`] || 'browser';
    const usable = Object.keys(ENGINE_LABELS[kind]).filter(
      (e) =>
        e === 'browser' ||
        e === 'azure' ||
        (e === 'custom' ? !!settings.providers?.custom?.baseUrl : !!speechKeys[e]),
    );
    sel.textContent = '';
    for (const e of usable) sel.append(new Option(t(ENGINE_LABELS[kind][e]), e));
    if (!usable.includes(current)) sel.append(new Option(`${t(ENGINE_LABELS[kind][current])} – ${t('no API key')}`, current));
    sel.value = current;
    renderSpeechModels(kind);
  }
}

/** Shows the speech models of the chosen provider (and the voices for reading aloud). */
async function renderSpeechModels(kind) {
  const engine = settings[`${kind}Engine`] || 'browser';
  if (kind === 'stt') {
    $('stt-model-field').classList.toggle('hidden', !SPEECH_PROVIDERS.includes(engine));
  } else {
    $('tts-browser').classList.toggle('hidden', engine !== 'browser');
    $('tts-azure').classList.toggle('hidden', engine !== 'azure');
    $('tts-keep').classList.toggle('hidden', engine === 'browser');
    $('tts-ai').classList.toggle('hidden', !SPEECH_PROVIDERS.includes(engine));
  }
  if (!SPEECH_PROVIDERS.includes(engine)) return;
  const sel = $(`${kind}-model`);
  const current = settings[`${kind}Model`] || '';
  sel.textContent = '';
  sel.append(new Option(t('Loading…'), current));
  const key = `${kind}:${engine}`;
  let models = speechModelCache.get(key);
  let error = '';
  if (!models) {
    try {
      models = await listSpeechModels(kind, engine, speechKeys[engine], settings);
      speechModelCache.set(key, models);
    } catch (err) {
      models = [];
      error = err.message;
    }
  }
  if ((settings[`${kind}Engine`] || 'browser') !== engine) return; // changed meanwhile
  sel.textContent = '';
  sel.append(new Option(t('Default ({model})', { model: defaultSpeechModel(kind, engine) }), ''));
  const wanted = answerLanguage();
  for (const m of models) {
    const langs = languageNote(m, wanted);
    sel.append(new Option(`${m.name}${langs ? ` (${langs})` : ''}`, m.id));
  }
  if (current && !models.some((m) => m.id === current)) sel.append(new Option(current, current));
  if (error) {
    const o = new Option(`⚠ ${error}`, '');
    o.disabled = true;
    sel.append(o);
  }
  sel.value = current;
  if (kind === 'tts') showVoices();
}

/** Offers the voices of the chosen reading-aloud model and picks one when the current voice does not fit. */
function showVoices() {
  const engine = settings.ttsEngine;
  const models = speechModelCache.get(`tts:${engine}`) || [];
  const id = settings.ttsModel || defaultSpeechModel('tts', engine);
  const listed = models.find((m) => m.id === id)?.voices || [];
  // Without a published list, the OpenAI voices are the usual ones for OpenAI-compatible APIs.
  const voices = listed.length ? listed : OPENAI_VOICES;
  const sel = $('tts-ai-voice');
  sel.textContent = '';
  for (const v of voices) sel.append(new Option(v, v));
  if (!voices.includes(settings.ttsAiVoice)) {
    saveSoon({ ttsAiVoice: voices[0] });
  }
  sel.value = settings.ttsAiVoice;
}

// ---------------------------------------------------------------- read aloud

function initTts() {
  // Dictation and reading-aloud engines: the browser plus the providers that have a key.
  $('stt-engine').addEventListener('change', (e) => {
    saveSoon({ sttEngine: e.target.value, sttModel: '' });
    renderSpeechModels('stt');
  });
  $('stt-model').addEventListener('change', (e) => saveSoon({ sttModel: e.target.value }));
  $('dictation-silence').value = settings.dictationSilence ?? 8;
  $('dictation-silence').addEventListener('change', (e) => {
    const v = Math.max(0, Math.min(120, Math.round(Number(e.target.value) || 0)));
    e.target.value = v;
    saveSoon({ dictationSilence: v });
  });
  $('dictation-after').value = settings.dictationAutoSend ? 'send' : 'stay';
  $('dictation-after').addEventListener('change', (e) => saveSoon({ dictationAutoSend: e.target.value === 'send' }));

  $('audio-keep').value = settings.audioKeep;
  $('audio-keep').addEventListener('change', (e) => saveSoon({ audioKeep: e.target.value }));
  const showSize = async () => {
    const bytes = await storedAudioSize().catch(() => 0);
    $('audio-size').textContent = bytes ? t('Permanently kept on this computer: {size} MB', { size: Math.max(0.1, bytes / 1e6).toLocaleString(locale(), { maximumFractionDigits: 1 }) }) : '';
  };
  showSize();
  document.addEventListener('visibilitychange', () => !document.hidden && showSize());

  const engine = $('tts-engine');
  engine.addEventListener('change', () => {
    saveSoon({ ttsEngine: engine.value, ttsModel: '', ttsAiVoice: '' });
    renderSpeechModels('tts');
  });
  $('azure-region').value = settings.azureRegion || '';
  $('azure-region').addEventListener('change', (e) => saveSoon({ azureRegion: e.target.value.trim() }));
  $('azure-voice').value = settings.azureVoice || '';
  $('azure-voice').addEventListener('change', (e) => saveSoon({ azureVoice: e.target.value.trim() }));
  $('azure-key-save').addEventListener('click', async () => {
    const v = $('azure-key').value.trim();
    if (!v) return;
    try {
      const keys = (await getKeys()) || {};
      keys.azure = v;
      await saveKeys(keys);
      $('azure-key').value = '';
      $('azure-key-status').textContent = t('Keys saved ✓');
    } catch (err) {
      $('azure-key-status').textContent = `⚠ ${err.message}`;
    }
    setTimeout(() => ($('azure-key-status').textContent = ''), 3000);
  });
  $('tts-model').addEventListener('change', (e) => {
    saveSoon({ ttsModel: e.target.value });
    showVoices();
  });
  $('tts-ai-voice').addEventListener('change', (e) => {
    saveSoon({ ttsAiVoice: e.target.value });
  });
  renderSpeechEngines();

  // Browser voices
  const sel = $('tts-voice');
  const all = $('tts-all');
  const fill = () => {
    const voices = speechSynthesis.getVoices();
    const lang = (settings.language && settings.language !== 'auto' ? settings.language : navigator.language).slice(0, 2);
    const list = all.checked ? voices : voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
    sel.textContent = '';
    sel.append(new Option(t('Automatic (by answer language)'), ''));
    for (const v of list.sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name))) {
      sel.append(new Option(`${v.name} (${v.lang})`, v.name));
    }
    if (settings.ttsVoice && !list.some((v) => v.name === settings.ttsVoice) && voices.some((v) => v.name === settings.ttsVoice)) {
      all.checked = true;
      return fill();
    }
    sel.value = settings.ttsVoice || '';
  };
  fill();
  speechSynthesis.onvoiceschanged = fill;
  all.addEventListener('change', fill);
  sel.addEventListener('change', () => saveSoon({ ttsVoice: sel.value }));
  $('language').addEventListener('change', () => setTimeout(fill, 500));

  const rate = $('tts-rate');
  rate.value = settings.ttsRate || 1;
  $('tts-rate-val').textContent = `${Number(rate.value).toFixed(1)}×`;
  rate.addEventListener('input', () => {
    $('tts-rate-val').textContent = `${Number(rate.value).toFixed(1)}×`;
    saveSoon({ ttsRate: Number(rate.value) });
  });

  let stopTest = null;
  $('tts-test').addEventListener('click', async () => {
    speechSynthesis.cancel();
    stopTest?.();
    const lang = answerLanguage();
    const sample = VOICE_SAMPLES[lang] || VOICE_SAMPLES.en;
    if (engine.value !== 'browser') {
      const keys = (await getKeys()) || {};
      const by = engine.value;
      const chosen = { ...settings, ttsRate: Number(rate.value) };
      const model = readingModel(by, chosen);
      stopTest = playSpeech(
        sample,
        { engine: by, apiKey: keys[by], settings: chosen, onPaid: (price) => recordReading(by, model, price) },
        () => (stopTest = null),
        (err) => alert(err.message),
      );
      return;
    }
    const u = new SpeechSynthesisUtterance(sample);
    u.lang = lang;
    const v = speechSynthesis.getVoices().find((x) => x.name === sel.value);
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    u.rate = Number(rate.value);
    speechSynthesis.speak(u);
  });
}

// ---------------------------------------------------------------- buttons

/** The two lists of the user's buttons: in the panel, and in the menu under selected text (all with `ask`). */
const BUTTON_LISTS = {
  buttons: {
    box: 'buttons',
    show: 'Show in panel',
    example: 'Instruction for the AI, e.g. “Make a short summary of the page.”',
    context: 'Add the content of the open page (even when context is off in the panel)',
  },
  selectionActions: {
    box: 'selection-buttons',
    show: 'Show in the menu',
    example: 'Instruction for the AI, e.g. “Rewrite the selected text in simple words.”',
    context: 'Add the content of the whole page, not only the selected text',
    ask: 'Wait for my question before sending',
  },
};

function renderButtons(key = 'buttons', openId = null) {
  const texts = BUTTON_LISTS[key];
  const box = $(texts.box);
  const open = new Set([...box.querySelectorAll('details[open]')].map((d) => d.dataset.button));
  if (openId) open.add(openId);
  box.textContent = '';
  // `settings` is replaced by a fresh copy after every save, so the rows keep editing (and saving) this list.
  const buttons = settings[key];
  const save = () => saveSoon({ [key]: buttons });
  buttons.forEach((b, i) => {
    const row = document.createElement('details');
    row.className = 'btn-row';
    row.dataset.button = b.id;
    row.open = open.has(b.id);

    // Closed row: name, order arrows and the switch for showing the button in the panel.
    const summary = document.createElement('summary');
    const title = document.createElement('strong');
    title.textContent = b.name || t('Button name');
    const mk = (label, text, fn, disabled = false) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'icon';
      btn.textContent = label;
      btn.title = text;
      btn.setAttribute('aria-label', text);
      btn.disabled = disabled;
      btn.addEventListener('click', fn);
      return btn;
    };
    const vis = document.createElement('input');
    vis.type = 'checkbox';
    vis.className = 'switch';
    vis.setAttribute('role', 'switch');
    vis.title = t(texts.show);
    vis.setAttribute('aria-label', t(texts.show));
    vis.checked = b.visible !== false;
    vis.addEventListener('change', () => {
      b.visible = vis.checked;
      save();
    });
    const order = document.createElement('span');
    order.className = 'btn-order';
    order.append(
      mk('↑', t('Move up'), () => move(key, i, -1), i === 0),
      mk('↓', t('Move down'), () => move(key, i, 1), i === buttons.length - 1),
    );
    summary.append(title, order, vis);

    // Open row: name, instruction and the rest.
    const field = (label, input) => {
      const l = document.createElement('label');
      l.className = 'field stack';
      const span = document.createElement('span');
      span.textContent = label;
      l.append(span, input);
      return l;
    };
    const name = document.createElement('input');
    name.type = 'text';
    name.value = b.name;
    name.addEventListener('input', () => {
      b.name = name.value;
      title.textContent = b.name || t('Button name');
      save();
    });

    const prompt = document.createElement('textarea');
    prompt.rows = 4;
    prompt.value = b.prompt;
    prompt.placeholder = t(texts.example);
    prompt.addEventListener('input', () => {
      b.prompt = prompt.value;
      save();
    });

    const check = document.createElement('label');
    check.className = 'check-inline';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = key === 'buttons' ? b.useContext !== false : b.useContext === true;
    cb.addEventListener('change', () => {
      b.useContext = cb.checked;
      save();
    });
    check.append(cb, t(texts.context));

    const remove = document.createElement('button');
    remove.className = 'small danger';
    remove.textContent = t('Remove');
    remove.addEventListener('click', () => {
      buttons.splice(i, 1);
      save();
      renderButtons(key);
    });
    const foot = document.createElement('div');
    foot.className = 'btn-foot';
    const checks = document.createElement('div');
    checks.append(check);
    if (texts.ask) {
      const ask = document.createElement('label');
      ask.className = 'check-inline';
      const box2 = document.createElement('input');
      box2.type = 'checkbox';
      box2.checked = !!b.ask;
      box2.addEventListener('change', () => {
        b.ask = box2.checked;
        save();
      });
      ask.append(box2, t(texts.ask));
      checks.prepend(ask);
    }
    foot.append(checks, remove);

    const body = document.createElement('div');
    body.className = 'btn-body';
    const model = modelSelect(b.model, (chosen) => {
      b.model = chosen;
      save();
    });
    body.append(field(t('Button name'), name), field(t('Instruction for the AI'), prompt), field(t('Model'), model), foot);
    row.append(summary, body);
    box.append(row);
  });
}

function move(key, i, d) {
  const arr = settings[key];
  [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
  saveSoon({ [key]: arr });
  renderButtons(key);
}

function addButton(key, useContext) {
  const added = { id: newId('btn'), name: t('New button'), prompt: '', useContext };
  settings[key].push(added);
  saveSoon({ [key]: settings[key] });
  renderButtons(key, added.id);
  $(BUTTON_LISTS[key].box).lastElementChild.querySelector('input[type=text]').select();
}

function initButtons() {
  $('yt-button').checked = settings.youtubeButton !== false;
  $('yt-button').addEventListener('change', (e) => saveSoon({ youtubeButton: e.target.checked }));
  $('yt-prompt').value = settings.youtubePrompt || '';
  $('yt-prompt').addEventListener('input', (e) => saveSoon({ youtubePrompt: e.target.value }));
  $('yt-model').append(modelSelect(settings.youtubeModel, (youtubeModel) => saveSoon({ youtubeModel })));
  renderButtons();
  $('add-button').addEventListener('click', () => addButton('buttons', true));
  $('reset-buttons').addEventListener('click', () => {
    settings.buttons = defaultButtons(settings.uiLanguage);
    saveSoon({ buttons: settings.buttons });
    renderButtons();
  });
}

function initSelectionMenu() {
  $('selection-menu').checked = settings.selectionMenu !== false;
  $('selection-menu').addEventListener('change', (e) => saveSoon({ selectionMenu: e.target.checked }));
  renderButtons('selectionActions');
  $('add-selection-button').addEventListener('click', () => addButton('selectionActions', false));
  // Brings back the built-in buttons and keeps the user's own ones.
  $('reset-selection-buttons').addEventListener('click', () => {
    const builtin = defaultSelectionActions(settings.uiLanguage);
    const own = settings.selectionActions.filter((b) => !builtin.some((d) => d.id === b.id));
    saveSoon({ selectionActions: [...builtin, ...own] });
    renderButtons('selectionActions');
  });
}

// ---------------------------------------------------------------- keyboard shortcuts

/** One row per shortcut: which button it runs, and its keys. */
function renderShortcuts() {
  const box = $('shortcut-buttons');
  box.textContent = '';
  for (let slot = 0; slot < SLOTS; slot++) {
    const row = document.createElement('label');
    row.className = 'field shortcut';
    const select = document.createElement('select');
    select.setAttribute('aria-label', t('Button for shortcut {n}', { n: slot + 1 }));
    const first = defaultButton(settings, slot);
    const byPosition = first
      ? t('Button {n} in the panel ({name})', { n: slot + 1, name: first.name })
      : t('Button {n} in the panel (none now)', { n: slot + 1 });
    select.append(
      new Option(byPosition, ''),
      ...settings.buttons.map((b) => new Option(b.name || t('Button name'), b.id)),
      new Option(`${t('Summarize video')} (YouTube)`, YOUTUBE),
    );
    select.value = chosenButton(settings, slot) ?? '';
    select.addEventListener('change', () => {
      const shortcutButtons = Array.from({ length: SLOTS }, (_, i) => settings.shortcutButtons?.[i] ?? null);
      shortcutButtons[slot] = select.value || null;
      saveSoon({ shortcutButtons });
    });
    const keys = document.createElement('span');
    keys.className = 'keys';
    row.append(select, keys);
    box.append(row);
  }
  renderShortcutKeys();
}

async function renderShortcutKeys() {
  const { open, buttons } = await shortcutKeys();
  const show = (node, key) => {
    const k = document.createElement(key ? 'kbd' : 'span');
    if (!key) k.className = 'field-note';
    k.textContent = key || t('not set');
    node.replaceChildren(k);
  };
  show($('shortcut-open'), open);
  document.querySelectorAll('#shortcut-buttons .keys').forEach((node, slot) => show(node, buttons[slot]));
}

function initShortcuts() {
  renderShortcuts();
  $('change-shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })); // Edge opens its own edge:// page
  // Back from the browser's shortcuts page.
  document.addEventListener('visibilitychange', () => !document.hidden && renderShortcutKeys());
  window.addEventListener('focus', renderShortcutKeys);
}

// ---------------------------------------------------------------- vault

/** Changing a password offers only a new password. */
function showNoPassword(show) {
  $('no-password').classList.toggle('hidden', !show);
  $('no-password-note').classList.toggle('hidden', !show);
}

async function renderVault() {
  const st = await vaultStatus();
  $('start-hint').classList.toggle('hidden', st.exists);
  $('vault-setup').classList.add('hidden');
  showNoPassword(true);
  $('vault-locked').classList.add('hidden');
  $('vault-unlocked').classList.add('hidden');
  let text;
  if (!st.exists) {
    text = t('No keys are set yet. Set a password or continue without one.');
    $('vault-setup').classList.remove('hidden');
  } else if (st.mode === 'local') {
    text = t('⚠ Keys are stored without a password.');
    $('vault-unlocked').classList.remove('hidden');
    $('lock').classList.add('hidden');
  } else if (!st.unlocked) {
    text = t('🔒 Keys are locked with a password.');
    $('vault-locked').classList.remove('hidden');
  } else {
    text = t('🔓 Keys are protected by a password and unlocked now.');
    $('vault-unlocked').classList.remove('hidden');
    $('lock').classList.remove('hidden');
  }
  $('vault-status').textContent = text;
  renderSyncInfo(st);
  const showRequire = st.exists && st.mode === 'password';
  $('require-password-line').classList.toggle('hidden', !showRequire);
  $('require-password').checked = st.requirePassword !== false;
  $('require-password').disabled = !st.unlocked && st.requirePassword !== false;
  const canPasskey = showRequire && passkeyAvailable();
  $('passkey-line').classList.toggle('hidden', !canPasskey || !st.unlocked);
  $('passkey-on').classList.toggle('hidden', !!st.passkey);
  $('passkey-off').classList.toggle('hidden', !st.passkey);
  $('passkey-status').textContent = st.passkey ? t('✓ On for this computer') : '';
  $('unlock-passkey').classList.toggle('hidden', !(canPasskey && st.passkey));
  await renderProviders(st);
}

function renderSyncInfo(st) {
  const box = $('vault-sync-info');
  const syncOn = settings.syncSettings !== false;
  let text;
  if (!syncOn) {
    text = t('🔁 Key sync: OFF. Sync between computers is turned off in Data and sync.');
  } else if (st.exists && st.mode === 'password') {
    text = t('🔁 Key sync: ON. The keys are protected by a password, so their encrypted copy is synced to your other computers. Unlock them there with the same password.');
  } else {
    text = t('🔁 Key sync: OFF. Keys are synced only when they are protected by a password. Set a password to sync them.');
  }
  box.textContent = text;
}

let keyWanted = null; // provider whose key the user wanted to enter before the keys were set up or unlocked

/** In place of the key field while no key can be saved: what to do first, with the buttons for it. */
function keyGate(provider, st) {
  const button = (text, className, onclick) => {
    const b = node('button', className, text);
    b.addEventListener('click', () => {
      keyWanted = provider;
      onclick();
    });
    return b;
  };
  const goTo = (id) => () => {
    $('security').scrollIntoView({ block: 'start' });
    $(id).focus({ preventScroll: true });
  };
  const locked = st.exists;
  return node(
    'div',
    'key-gate',
    node('p', '', locked ? t('The keys are locked. Unlock them to enter an API key.') : t('Before you enter an API key, set a password for the keys or continue without one.')),
    node(
      'div',
      'row',
      ...(locked
        ? [button(t('Unlock'), 'primary', goTo('unlock-password'))]
        : [button(t('Set password'), 'primary', goTo('new-password')), button(t('Continue without a password'), '', withoutPassword)]),
    ),
    locked ? '' : node('p', 'hint', t(WEAKER_NOTE)),
  );
}

const WEAKER_NOTE = 'Without a password the keys are protected less: they are encrypted, but the key to them is kept in the browser, so someone with access to your computer could get to them.';

async function withoutPassword() {
  await setupVault('');
  await renderVault();
}

/** Back to the key field the user came from. */
function returnToKey(typed = '') {
  const input = keyWanted && document.querySelector(`#providers-section input[data-provider="${keyWanted}"]`);
  if (!input) return;
  keyWanted = null;
  input.value = typed;
  input.closest('details').open = true;
  input.scrollIntoView({ block: 'center' });
  input.focus({ preventScroll: true });
}

let providersRender = 0;
async function renderProviders(st) {
  const box = $('providers');
  const run = ++providersRender;
  const usable = st.exists && (st.mode === 'local' || st.unlocked);
  const keys = usable ? (await getKeys()) || {} : {};
  if (run !== providersRender) return; // a newer render started meanwhile
  const open = new Set([...box.querySelectorAll('.provider[open]')].map((d) => d.dataset.provider));
  // A change of the vault can redraw the list more than once: the user stays in the field, with what they typed.
  const typing = box.querySelector('input[data-provider]:focus');
  const typed = typing?.value;
  if (typing) keyWanted = typing.dataset.provider;
  box.textContent = '';
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids.filter(Boolean));
    return n;
  };
  const saveProvider = (p, patch) => {
    saveSoon({ providers: { ...settings.providers, [p]: { ...(settings.providers?.[p] || {}), ...patch } } });
    if ('baseUrl' in patch) {
      speechModelCache.clear();
      renderSpeechEngines(); // the custom API becomes a speech option once it has an address
    }
  };

  for (const p of PROVIDER_ORDER) {
    const info = PROVIDERS[p];
    const details = el('details', { className: 'provider' });
    details.dataset.provider = p;
    details.id = `provider-${p}`;
    if (open.has(p) || (p === 'openrouter' && usable && !Object.keys(keys).length)) details.open = true;

    let state = '';
    if (keys[p]) state = t('key saved');
    else if (p === 'ollama') state = t('local, no key');
    else if (info.editableUrl && settings.providers?.[p]?.baseUrl) state = settings.providers[p].baseUrl;
    const summary = el(
      'summary',
      {},
      el('strong', { textContent: info.name }),
      state ? el('span', { className: 'tag', textContent: state }) : null,
    );
    details.append(summary);
    const body = el('div', { className: 'provider-body' });
    details.append(body);
    if (info.keyUrl) {
      body.append(el('a', { href: info.keyUrl, target: '_blank', className: 'key-link', textContent: t('Get an API key') }));
    }

    if (p === 'routstr') {
      body.append(el('p', { className: 'hint', textContent: t('Routstr is a marketplace of independent AI nodes. You pay per request in bitcoin (Lightning or Cashu), with no account. The API key is a Cashu token or an sk- key from the node. The address can be any node from the list on routstr.com/providers.') }));
    }
    if (!info.editableUrl) {
      body.append(el('p', { className: 'api-url' }, `${t('API address')}: `, el('code', { textContent: info.baseUrl })));
    } else {
      if (p === 'custom') {
        body.append(el('p', { className: 'hint', textContent: t('Any OpenAI-compatible API, e.g. LM Studio, LiteLLM, Groq, Mistral or your own server. The address usually ends with /v1.') }));
        const name = el('input', { type: 'text', value: settings.providers?.custom?.name || '', placeholder: t('Name, e.g. My server') });
        name.addEventListener('change', () => {
          saveProvider('custom', { name: name.value.trim() });
          summary.querySelector('strong').textContent = name.value.trim() || t('Custom API');
        });
        body.append(el('label', { className: 'field' }, el('span', { textContent: t('Name') }), name));
      }
      const url = el('input', {
        type: 'url',
        value: settings.providers?.[p]?.baseUrl || info.baseUrl,
        placeholder: info.baseUrl || 'https://example.com/v1',
      });
      url.addEventListener('change', () => saveProvider(p, { baseUrl: url.value.trim() }));
      body.append(el('label', { className: 'field' }, el('span', { textContent: t('API address') }), url));
      if (p === 'custom') {
        const models = el('input', {
          type: 'text',
          value: settings.providers?.custom?.models || '',
          placeholder: t('e.g. llama-3.3-70b, qwen3-32b'),
        });
        models.addEventListener('change', () => saveProvider('custom', { models: models.value }));
        body.append(
          el('label', { className: 'field' }, el('span', { textContent: t('Models (optional, separated by commas, when the API does not list them)') }), models),
        );
      } else if (p === 'ollama') {
        body.append(el('p', { className: 'hint', textContent: t('Ollama needs no key. To accept requests from the browser, set the system variable OLLAMA_ORIGINS=chrome-extension://* and restart Ollama.') }));
      }
    }
    if (p !== 'ollama' && !usable) body.append(keyGate(p, st));
    else if (p !== 'ollama') {
      const input = el('input', {
        type: 'password',
        placeholder: keys[p] ? t('•••••••• (leave empty to keep it)') : p === 'custom' ? t('API key (optional)') : t('API key'),
        autocomplete: 'off',
      });
      input.dataset.provider = p;
      const save = el('button', { className: 'primary', textContent: t('Save key') });
      save.addEventListener('click', saveTypedKeys);
      input.addEventListener('keydown', (e) => e.key === 'Enter' && saveTypedKeys());
      body.append(el('label', { className: 'field' }, el('span', { textContent: t('API key') }), el('div', { className: 'row' }, input, save)));
      if (keys[p]) {
        const rm = el('button', { className: 'small danger', textContent: t('Remove key') });
        rm.addEventListener('click', async () => {
          const k = (await getKeys()) || {};
          delete k[p];
          await saveKeys(k);
          renderVault();
        });
        body.append(rm);
      }
    }
    box.append(details);
  }
  speechModelCache.clear();
  renderSpeechEngines();
  if (usable) returnToKey(typed);
}

function initVault() {
  $('set-password').addEventListener('click', async () => {
    const a = $('new-password').value;
    const b = $('new-password2').value;
    if (a.length < MIN_PASSWORD) return alertInline(t('The password must have at least {n} characters.', { n: MIN_PASSWORD }));
    if (a !== b) return alertInline(t('The passwords do not match.'));
    const { exists } = await vaultStatus();
    await setupVault(a);
    if (exists) await folderPasswordChanged().catch((err) => console.warn('Margo: the history key was not updated', err));
    await folderEncryption(a).catch(() => {}); // a folder encrypted on another computer with the same password
    $('new-password').value = $('new-password2').value = '';
    renderVault();
  });
  $('no-password').addEventListener('click', withoutPassword);
  const doUnlock = async () => {
    const password = $('unlock-password').value;
    const ok = await unlock(password);
    if (ok) await folderEncryption(password).catch(() => {});
    $('unlock-password').value = '';
    if (!ok) $('unlock-password').placeholder = t('Wrong password');
    renderVault();
  };
  $('unlock').addEventListener('click', doUnlock);
  $('unlock-password').addEventListener('keydown', (e) => e.key === 'Enter' && doUnlock());
  $('unlock-passkey').addEventListener('click', async () => {
    try {
      if (!(await unlockWithPasskey())) alertInline(t('Unlocking failed. Use the password.'));
    } catch (err) {
      if (err.name !== 'NotAllowedError') alertInline(err.message);
    }
    renderVault();
  });
  $('passkey-on').addEventListener('click', async () => {
    try {
      await enablePasskey();
    } catch (err) {
      alertInline(err.name === 'NotAllowedError' ? t('Cancelled.') : err.message);
    }
    renderVault();
  });
  $('passkey-off').addEventListener('click', async () => {
    await disablePasskey();
    renderVault();
  });
  $('forgot').addEventListener('click', async () => {
    if (!confirm(t('Delete all saved API keys and set a new password?'))) return;
    await resetVault();
    renderVault();
  });
  $('require-password').addEventListener('change', async (e) => {
    try {
      await setRequirePassword(e.target.checked);
    } catch (err) {
      alertInline(err.message);
    }
    renderVault();
  });
  $('lock').addEventListener('click', async () => {
    await lock();
    renderVault();
  });
  $('change-password').addEventListener('click', () => {
    $('vault-unlocked').classList.add('hidden');
    $('vault-setup').classList.remove('hidden');
    showNoPassword(false);
  });
}

/** Saves every key typed into the provider forms. */
async function saveTypedKeys() {
  const keys = (await getKeys()) || {};
  let changed = 0;
  const added = [];
  document.querySelectorAll('#providers-section input[data-provider]').forEach((inp) => {
    const v = inp.value.trim();
    if (v) {
      if (!keys[inp.dataset.provider]) added.push(inp.dataset.provider);
      keys[inp.dataset.provider] = v;
      inp.value = ''; // saved below, not to be carried into the redrawn field
      changed++;
    }
  });
  await saveKeys(keys);
  const suggested = await suggestModels(added, keys);
  $('keys-status').textContent = suggested
    ? t('Keys saved ✓ Suggested models were added to Models; change them as you like.')
    : changed
      ? t('Keys saved ✓')
      : t('Nothing changed.');
  setTimeout(() => ($('keys-status').textContent = ''), suggested ? 8000 : 2500);
  renderVault();
}

/**
 * A provider that just got its first key and has no favourites yet (OpenRouter: only Auto)
 * gets a starter list, so a new user is not left facing hundreds of models.
 */
async function suggestModels(providers, keys) {
  let count = 0;
  for (const provider of providers) {
    const own = settings.favoriteModels.filter((f) => f.provider === provider);
    if (own.some((f) => f.model !== 'openrouter/auto')) continue;
    try {
      const models = await listModels(provider, keys[provider], settings);
      for (const id of starterModels(provider, models)) {
        if (settings.favoriteModels.some((f) => f.provider === provider && f.model === id)) continue;
        settings.favoriteModels.push({ provider, model: id });
        count++;
      }
    } catch {
      /* the model list could not be loaded: the user picks models by hand */
    }
  }
  if (!count) return 0;
  saveSoon({ favoriteModels: settings.favoriteModels });
  await loadInfo();
  renderFavs();
  renderModelList();
  return count;
}

function alertInline(text) {
  $('vault-status').textContent = `⚠ ${text}`;
}

// ---------------------------------------------------------------- history

async function renderHistoryFolder() {
  const folder = await getFolder();
  const access = folder ? await folderAccess(folder) : 'denied';
  $('history-folder-state').textContent = !folder
    ? t('No folder is set: the history stays on this computer.')
    : access === 'granted'
      ? t('Folder: {name}', { name: folder.name })
      : t('Folder: {name} (click “Sync now” to allow access again)', { name: folder.name });
  $('history-folder-pick').textContent = folder ? t('Choose another folder') : t('Choose folder');
  $('history-folder-sync').classList.toggle('hidden', !folder);
  $('history-folder-forget').classList.toggle('hidden', !folder);
  $('history-encrypt-line').classList.toggle('hidden', !folder);
  if (folder) await renderEncryption();
}

async function renderEncryption() {
  const vault = await vaultStatus();
  const hasPassword = vault.mode === 'password';
  let on = true;
  let locked = null;
  let text;
  try {
    ({ on, locked } = await folderEncryption());
    if (locked === 'no-password') text = t('🔒 The history in the folder is encrypted. Set a password in AI and models first, best the same one as on your other computer.');
    else if (locked === 'password') text = t('🔒 The history in the folder is encrypted with another password. Enter the password of the computer where you turned the encryption on or last changed it.');
    else if (locked) text = t('🔒 The history in the folder is encrypted. It syncs only while the API keys are unlocked.');
    else if (on) text = t('🔒 Chats in the folder are encrypted. If you forget the password, nobody can open the files.');
    else if (!hasPassword) text = t('Chats in the folder are not encrypted, including the page content you shared with the AI. To encrypt them, set a password in AI and models first.');
    else text = t('Chats in the folder are not encrypted, including the page content you shared with the AI.');
  } catch (err) {
    text = `⚠ ${err.message}`;
    locked = 'error';
  }
  $('history-encrypt').checked = on;
  $('history-encrypt').disabled = !!locked || !hasPassword;
  $('history-encrypt-state').textContent = text;
  $('history-unlock').classList.toggle('hidden', !(locked === 'password' || locked === 'locked' || (!on && hasPassword && !vault.unlocked)));
  $('history-start-again').classList.toggle('hidden', locked !== 'password');
  if (!on && hasPassword && !vault.unlocked) $('history-encrypt').disabled = true;
}

/** Shows the result of a sync; `done` is the message when everything went well. */
function showSyncResult({ synced, unreadable }, done) {
  if (unreadable) $('history-status').textContent = t('⚠ Files in the folder that could not be read or converted: {n}. They were left as they are.', { n: unreadable });
  else $('history-status').textContent = synced ? done : '';
}

/** Chats and the audio of read answers; files of both that failed are counted together. */
async function syncAll() {
  const result = await syncHistory();
  return { ...result, unreadable: (result.unreadable || 0) + ((await result.audio) || 0) };
}

async function syncFolderNow() {
  try {
    if ((await folderAccess(await getFolder(), true)) !== 'granted') return;
    showSyncResult(await syncAll(), t('History synced with the folder.'));
  } catch (err) {
    $('history-status').textContent = err.message;
  }
  renderHistoryFolder();
}

/** Turns the encryption on or off and converts the files. */
async function changeEncryption(on, startAgain = false) {
  const box = $('history-encrypt');
  try {
    if ((await folderAccess(await getFolder(), true)) !== 'granted') return;
    box.disabled = true;
    $('history-status').textContent = on ? t('Encrypting the history… Keep this page open.') : t('Decrypting the history… Keep this page open.');
    await setFolderEncryption(on, startAgain);
    showSyncResult(await syncAll(), on ? t('The history in the folder is encrypted ✓') : t('The history in the folder is no longer encrypted.'));
  } catch (err) {
    $('history-status').textContent = `⚠ ${err.message}`;
  } finally {
    await renderHistoryFolder();
  }
}

async function unlockHistory() {
  const input = $('history-password');
  const password = input.value;
  input.value = '';
  try {
    const { unlocked } = await vaultStatus();
    const opened = unlocked || (await unlock(password));
    const { locked } = opened ? await folderEncryption(password) : { locked: 'locked' };
    input.placeholder = opened && (!locked || !unlocked) ? t('Password') : t('Wrong password');
    if (!locked) return syncFolderNow();
  } catch (err) {
    $('history-status').textContent = `⚠ ${err.message}`;
  }
  renderHistoryFolder();
}

function initHistory() {
  renderHistoryFolder();
  $('history-folder-pick').addEventListener('click', async () => {
    let handle;
    try {
      handle = await window.showDirectoryPicker({ id: 'margo-history', mode: 'readwrite' });
    } catch {
      return; // cancelled
    }
    await setFolder(handle);
    await syncFolderNow();
  });
  $('history-folder-sync').addEventListener('click', syncFolderNow);
  $('history-folder-forget').addEventListener('click', async () => {
    await forgetFolder();
    $('history-status').textContent = '';
    renderHistoryFolder();
  });
  $('history-encrypt').addEventListener('change', (e) => {
    const on = e.target.checked;
    const question = on
      ? t('Encrypt all chats in the folder with the password of your API keys?\n\nIf you forget the password, nobody can open the files. Only the history kept in the browser stays.')
      : t('Decrypt all chats in the folder? Anyone with access to the folder will be able to read them.');
    if (confirm(question)) changeEncryption(on);
    else e.target.checked = !on;
  });
  $('history-unlock-btn').addEventListener('click', unlockHistory);
  $('history-password').addEventListener('keydown', (e) => e.key === 'Enter' && unlockHistory());
  $('history-start-again').addEventListener('click', () => {
    if (confirm(t('Start again with the password of this computer?\n\nChats from this browser are encrypted again. Chats that are only in the folder stay unreadable, unless another computer that can still open them syncs again.'))) {
      changeEncryption(true, true);
    }
  });
  $('export-chats').addEventListener('click', async () => {
    const chats = await listConversations();
    if (!chats.length) $('history-status').textContent = t('History is empty.');
    else downloadText(chatsToMarkdown(chats), `margo-chats-${today()}.md`, 'text/markdown;charset=utf-8');
  });
  $('clear-history').addEventListener('click', async () => {
    if (!confirm(t('Really delete the whole chat history?'))) return;
    await deleteAllConversations();
    $('history-status').textContent = t('History deleted.');
  });
}

// ---------------------------------------------------------------- folder for saved answers

async function renderAnswersFolder() {
  const folder = await getAnswersFolder();
  $('answers-folder-state').textContent = folder
    ? t('Folder: {name}', { name: folder.name })
    : t('No folder is set: Markdown files go to the downloads.');
  $('answers-folder-pick').textContent = folder ? t('Choose another folder') : t('Choose folder');
  $('answers-folder-forget').classList.toggle('hidden', !folder);
}

function initAnswersFolder() {
  renderAnswersFolder();
  $('answers-folder-pick').addEventListener('click', async () => {
    let handle;
    try {
      handle = await window.showDirectoryPicker({ id: 'margo-answers', mode: 'readwrite' });
    } catch {
      return; // cancelled
    }
    await setAnswersFolder(handle);
    renderAnswersFolder();
  });
  $('answers-folder-forget').addEventListener('click', async () => {
    await forgetAnswersFolder();
    renderAnswersFolder();
  });
}

// ---------------------------------------------------------------- general: language, sync, backup

function initGeneral() {
  const ui = $('ui-language');
  ui.value = settings.uiLanguage === 'sk' ? 'sk' : 'en';
  ui.addEventListener('change', async () => {
    clearTimeout(saveTimer);
    const patch = { ...pending, uiLanguage: ui.value }; // built-in button texts follow the language by themselves
    pending = {};
    await saveSettings(patch);
    location.reload();
  });

  $('sync-settings').checked = settings.syncSettings !== false;
  $('sync-settings').addEventListener('change', async (e) => {
    settings = await saveSettings({ syncSettings: e.target.checked });
    flashSaved();
    renderVault();
    if (e.target.checked) syncNow().then(syncVault).catch(() => {});
  });

  $('export-settings').addEventListener('click', () => {
    const data = { app: 'margo', version: chrome.runtime.getManifest().version, exported: new Date().toISOString(), settings: portableSettings(settings) };
    downloadText(JSON.stringify(data, null, 2), `margo-settings-${today()}.json`, 'application/json');
  });
  $('import-settings').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let ok = false;
    try {
      ok = await importSettings(JSON.parse(await file.text()));
    } catch {
      ok = false;
    }
    $('backup-status').textContent = ok ? t('Settings imported ✓') : t('This file does not contain Margo settings.');
    if (ok) setTimeout(() => location.reload(), 900);
  });
}

// ---------------------------------------------------------------- spending

function node(tag, className, ...children) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  n.append(...children);
  return n;
}

async function renderSpending() {
  const data = await loadSpending();
  const info = await loadModelInfo();
  const day = sumSpending(data, dayKey());
  const month = sumSpending(data, monthKey());
  const last = previousMonth();
  const lastSum = sumSpending(data, monthKey(last));

  const tile = (label, sum, limit) => {
    const box = node('div', 'total', node('span', 'total-label', label), node('strong', '', formatSum(sum.usd)));
    const notes = [t('Answers: {n}', { n: sum.n })];
    if (sum.reading.n) notes.push(t('reading aloud {cost}', { cost: formatReading(sum.reading, formatSum) }));
    if (limit > 0) {
      const fill = node('span', sum.usd >= limit ? 'over' : '');
      fill.style.width = `${Math.min(100, (sum.usd / limit) * 100)}%`;
      box.append(node('span', 'total-bar', fill));
      notes.push(t('limit {limit}', { limit: `$${limit}` }));
    }
    box.append(node('span', 'total-label', notes.join(' · ')));
    return box;
  };
  const tiles = [
    tile(t('Today'), day, Number(settings.dailyLimit)),
    tile(t('This month'), month, Number(settings.monthlyLimit)),
  ];
  if (lastSum.n || lastSum.reading.n) tiles.push(tile(last.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }), lastSum, 0));
  $('spending-totals').replaceChildren(...tiles);

  // One amount: a dash without answers, "price unknown" when none of them has a price.
  const amount = (row) => {
    if (!row) return '–';
    if (row.estimated) return formatReading(row, formatSum);
    if (row.unknown === row.n && !row.usd) return t('price unknown');
    return row.usd ? formatSum(row.usd) : t('free');
  };
  const rows = Object.entries(month.models).sort(([, a], [, b]) => b.usd - a.usd || b.n - a.n);
  const line = (cell, ...texts) => node('tr', '', ...texts.map((x) => node(cell, '', x)));
  $('spending-models').replaceChildren(
    ...(rows.length ? [line('th', t('Model'), t('Today'), t('This month'))] : []),
    ...rows.map(([key, row]) => {
      const { reading, provider, model } = parseKey(key);
      const name = reading ? `${readingLabel(provider, model)} (${t('reading aloud')})` : modelLabel(info, provider, model);
      return line('td', name, amount(day.models[key]), amount(row));
    }),
  );
  $('spending-unknown').textContent = month.unknown
    ? t('Answers without a known price this month: {n}. They are not in the total.', { n: month.unknown })
    : '';
}

function initSpending() {
  for (const [id, key] of [['daily-limit', 'dailyLimit'], ['monthly-limit', 'monthlyLimit']]) {
    $(id).value = Number(settings[key]) || 0;
    $(id).addEventListener('change', (e) => {
      const v = Math.max(0, Number(e.target.value) || 0);
      e.target.value = v;
      saveSoon({ [key]: v });
      renderSpending();
    });
  }
  renderSpending();
  onSpendingChanged(renderSpending);
  document.addEventListener('visibilitychange', () => !document.hidden && renderSpending()); // a new day may have begun
}

// ---------------------------------------------------------------- navigation

/** One menu item per section; only the chosen section is shown. */
function renderNav() {
  const nav = $('nav');
  nav.textContent = '';
  for (const sec of document.querySelectorAll('.page > section[id]')) {
    const a = document.createElement('a');
    a.href = `#${sec.id}`;
    a.textContent = sec.querySelector('h2').textContent;
    nav.append(a);
  }
}

/** Shows the section named in the address. A card inside a section (e.g. #models) works too. */
function showSection(fallback = 'general') {
  const target = document.getElementById(location.hash.slice(1));
  const section = target?.closest('.page > section') || $(fallback);
  document.querySelectorAll('.page > section').forEach((s) => s.classList.toggle('hidden', s !== section));
  document.querySelectorAll('#nav a').forEach((a) => {
    const active = a.hash === `#${section.id}`;
    a.classList.toggle('active', active);
    if (active) {
      a.setAttribute('aria-current', 'page');
      a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // the menu scrolls sideways in a narrow window
    } else a.removeAttribute('aria-current');
  });
  if (target?.id === 'models') $('model-picker').open = true;
  if (target && target !== section) target.scrollIntoView();
  else window.scrollTo(0, 0);
}

/** The small "?" buttons show and hide the longer explanation of a setting. */
function initInfo() {
  document.querySelectorAll('.info').forEach((b) => {
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-controls', b.dataset.info);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      const hidden = $(b.dataset.info).classList.toggle('hidden');
      b.setAttribute('aria-expanded', String(!hidden));
    });
  });
}

// ---------------------------------------------------------------- about

/** Link to the source code; leave empty until the GitHub repository exists. */
function initAbout() {
  $('about-version').textContent = `Margo ${chrome.runtime.getManifest().version}`;
  $('about-by').textContent = t('made by');
  const links = { 'link-github': GITHUB_URL, 'link-routstr-confidential': ROUTSTR_CONFIDENTIAL_URL };
  for (const [cls, url] of Object.entries(links)) document.querySelectorAll(`.${cls}`).forEach((a) => (a.href = url));
}

async function init() {
  settings = await getSettings();
  setLang(settings.uiLanguage);
  configureProviders(settings);
  applyI18n();
  renderNav();
  initInfo();
  window.addEventListener('hashchange', () => showSection());
  initGeneral();
  initAbout();
  initAnswers();
  initModels();
  initSpending();
  initLook();
  initTts();
  initButtons();
  initSelectionMenu();
  initShortcuts();
  initVault();
  initHistory();
  initAnswersFolder();
  await renderVault();
  // Without keys Margo cannot answer, so a new user starts there.
  showSection((await vaultStatus()).exists ? 'general' : 'ai');
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'session' && !(area === 'local' && changes.vault)) return;
    renderVault();
    renderHistoryFolder();
  });
}

init();
