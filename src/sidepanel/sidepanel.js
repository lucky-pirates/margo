import {
  getSettings,
  saveSettings,
  onSettingsChanged,
  newId,
  listConversations,
  getConversation,
  saveConversation,
  deleteConversation,
  deleteAnswerAudio,
  syncHistory,
} from '../lib/storage.js';
import { getFolder, folderAccess, folderEncryption } from '../lib/history-folder.js';
import { getKeys, lock, unlock, unlockWithPasskey, vaultStatus } from '../lib/vault.js';
import {
  PROVIDERS,
  PDF_PROVIDERS,
  REASONING_PROVIDERS,
  listModels,
  formatPrice,
  answerCost,
  formatCost,
  tokenCostOf,
  streamChat,
  asksForSearch,
  hasOwnSearch,
  webDigest,
  searchEngineOf,
  configureProviders,
  modelKey,
  loadModelInfo as readModelInfo,
  findModel,
  modelName as nameOf,
  modelLabel as labelOf,
} from '../lib/providers.js';
import {
  loadSpending,
  recordAnswer,
  onSpendingChanged,
  sumSpending,
  spendingWarning,
  hideWarning,
  formatSum,
  formatReading,
  recordReading,
  dayKey,
  monthKey,
} from '../lib/spending.js';
import { answerLabel as labelOfAnswer, answeringModel, onlyVideo, pagesOf, videoFor } from '../lib/answers.js';
import { DOCUMENT_RULE, documentIn, mayNeedDocument, withoutMarkers } from '../lib/documents.js';
import { answerToMarkdown, describeAnswer, fileNameOf, getAnswersFolder, saveToFolder } from '../lib/export-answer.js';
import { renderMarkdown } from '../lib/markdown.js';
import { languageName } from '../lib/languages.js';
import { getPageContext, getActiveTab, isYouTubeVideo } from '../lib/page-context.js';
import { listTabs, readTabs } from '../lib/tabs.js';
import { readFiles } from '../lib/attachments.js';
import { t, setLang, getLang, applyI18n, locale } from '../lib/i18n.js';
import { transcribe, playSpeech, audioKeys, isAudioStored, storedFile, speechFile, readingModel, readingLabel } from '../lib/speech.js';
import { dropShortTerm } from '../lib/speech-cache.js';
import { TIMES_RULE, linkTimes, onTimeClick, jumpToTime } from '../lib/video-times.js';
import { newNonce, wrapUntrusted, guardRules, looksLikeInjection } from '../lib/guard.js';
import { onPanelRequest } from '../lib/selection.js';
import { YOUTUBE, shortcutButton, shortcutKeys } from '../lib/shortcuts.js';
import { $, today, downloadText } from '../ui/dom.js';


const PROVIDER_COLORS = {
  openrouter: '#34465f',
  openai: '#3f7f6c',
  anthropic: '#b9775a',
  ollama: '#5f6470',
  venice: '#a85550',
  routstr: '#7a5a2e',
  custom: '#6b7280',
};

const state = {
  settings: null,
  conv: null,
  spending: null, // what the answers cost, see spending.js
  modelInfo: {}, // "provider|id" -> model info from cache
  running: new Map(), // response id -> AbortController
  attachments: [], // pending attachments for the next message
  tabs: [], // open tabs picked for the next question: {id, title, url}
  readingTabs: false, // the picked tabs are being read, the question is sent right after
  quote: null, // text selected on a page that the next question is about
  selectionQueue: null, // selection menu request waiting for a running answer or for unlocking
  shortcutQueue: null, // keyboard shortcut waiting for unlocking
  shortcutBusy: false, // a shortcut is being carried out
  shortcutKeys: [], // keys of the shortcuts that run a button
  picker: { mode: 'select', msg: null, anchor: null },
  recognition: null, // browser dictation in progress
  lastDictation: null, // the latest browser dictation; its last words can arrive after it was stopped
  dictationSendTimer: 0, // sends the dictated text shortly after dictation stops
  transcribing: false, // AI dictation waiting for the text
  speaking: null, // id of the text being read aloud
  aiSpeechStop: null, // stops AI read-aloud playback
  followQuestion: null, // id of the question the panel scrolls towards while its answer is written
};

// ---------------------------------------------------------------- helpers

const modelName = (provider, id) => nameOf(state.modelInfo, provider, id);
const modelLabel = (provider, id) => labelOf(state.modelInfo, provider, id);
/** Label of an answer; always names the model that really answered. */
const answerLabel = (r, name) => labelOfAnswer(state.modelInfo, r, name);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function toast(text, ms = 3500) {
  const t = $('toast');
  t.textContent = text;
  t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), ms);
}

function newConversation() {
  return { id: newId('c'), title: t('New chat'), created: Date.now(), updated: Date.now(), messages: [] };
}

async function loadModelInfo() {
  state.modelInfo = await readModelInfo();
}

// ---------------------------------------------------------------- model pill + picker

function applyFontSize() {
  document.documentElement.style.setProperty('--chat-font', `${state.settings.fontSize || 14}px`);
}

function renderModelPill() {
  const m = state.settings.selectedModels[0];
  const avatar = $('model-avatar');
  avatar.textContent = (PROVIDERS[m.provider]?.name || '?')[0];
  avatar.style.background = PROVIDER_COLORS[m.provider] || 'var(--accent)';
  $('model-name').textContent = modelName(m.provider, m.model);
  $('btn-model').title = `${modelLabel(m.provider, m.model)}\n${formatPrice(state.modelInfo[modelKey(m.provider, m.model)])}`;
  renderToggles();
  renderModelHint();
}

/** The other model's answer the next question would continue from, or null. */
function otherModelAnswer() {
  const last = state.conv?.messages.at(-1);
  const r = last?.role === 'assistant' ? last.responses[last.active] : null;
  const m = state.settings.selectedModels[0];
  if (!r || r.status !== 'done' || (r.provider === m.provider && r.model === m.model)) return null;
  const key = `${last.id}|${r.id}`;
  return state.hintDismissed === key ? null : { r, key };
}

/**
 * Asked on Send when the active answer tab is another model's: the question goes to the
 * model the user picks here.
 */
function renderModelHint() {
  const box = $('model-hint');
  const other = state.pendingSend && otherModelAnswer();
  if (!other) state.pendingSend = null;
  box.classList.toggle('hidden', !other);
  box.textContent = '';
  if (!other) return;
  const { r, key } = other;
  const m = state.settings.selectedModels[0];
  const name = modelName(r.provider, r.model);
  const go = async (switchModel) => {
    const pending = state.pendingSend;
    state.pendingSend = null;
    state.hintDismissed = key;
    if (switchModel) await setChatModel({ provider: r.provider, model: r.model });
    renderModelHint();
    if (pending) send(...pending);
  };
  box.append(
    el('span', { class: 'hint-text' }, t('You are continuing from the answer of {model}. Which model should answer?', { model: name })),
    el('button', { class: 'hint-switch', onclick: () => go(true) }, t('Switch to {model}', { model: name })),
    el('button', { class: 'hint-keep', onclick: () => go(false) }, t('Keep {model}', { model: modelName(m.provider, m.model) })),
  );
  box.querySelector('.hint-switch').focus();
}

const openSpending = () => chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html#spending') });

/** Today's and this month's total at the bottom of the history, and the warning near or over a limit. */
function renderSpending() {
  if (!state.spending) return;
  const total = (period) => formatSum(sumSpending(state.spending, period).usd);
  $('history-spending').textContent = t('Spent today: {day} · this month: {month}', { day: total(dayKey()), month: total(monthKey()) });
  $('history-spending').title = t('Show spending');

  const box = $('spend-note');
  const w = spendingWarning(state.spending, state.settings);
  box.classList.toggle('hidden', !w);
  box.textContent = '';
  if (!w) return;
  const vars = { spent: formatSum(w.usd), limit: `$${w.limit}` };
  const text =
    w.period === 'day'
      ? w.over
        ? t('Daily limit reached. Spent today: {spent}, limit: {limit}.', vars)
        : t('Close to the daily limit. Spent today: {spent}, limit: {limit}.', vars)
      : w.over
        ? t('Monthly limit reached. Spent this month: {spent}, limit: {limit}.', vars)
        : t('Close to the monthly limit. Spent this month: {spent}, limit: {limit}.', vars);
  box.append(
    el('span', { class: 'hint-text' }, text),
    el('button', { class: 'hint-keep', onclick: openSpending }, t('Show spending')),
    el('button', { class: 'hint-keep', onclick: () => hideWarning(w.key) }, t('Hide')),
  );
}

/** The one button at the bottom of the menu. */
function showPickerFoot(id) {
  for (const b of ['picker-manage', 'picker-done', 'picker-folder']) $(b).classList.toggle('hidden', b !== id);
}

/** mode 'select' changes the chat model; mode 'compare' answers message `msg` again with another model. */
function openPicker(mode = 'select', msg = null, anchor = $('btn-model')) {
  state.picker.mode = mode;
  state.picker.msg = msg;
  state.picker.anchor = anchor;
  $('picker-title').textContent = mode === 'compare' ? t('Compare with:') : '';
  showPickerFoot('picker-manage');
  $('picker').classList.remove('hidden');
  renderPickerList();
  placePicker();
}

/** The same menu with checkboxes: which open tabs the next question is about. */
async function openTabPicker(anchor) {
  if (state.readingTabs) return;
  const { here, elsewhere } = await listTabs();
  state.picker = { mode: 'tabs', msg: null, anchor };
  $('picker-title').textContent = t('Tabs for the next question:');
  showPickerFoot('picker-done');
  const row = (tab) => {
    const box = el('input', {
      type: 'checkbox',
      onchange: () => {
        const others = state.tabs.filter((x) => x.id !== tab.id);
        setTabs(box.checked ? [...others, { id: tab.id, title: tab.title || tab.url, url: tab.url }] : others);
      },
    });
    box.checked = state.tabs.some((x) => x.id === tab.id);
    return el(
      'li',
      { class: 'tab' },
      el(
        'label',
        { title: tab.title },
        box,
        el(
          'div',
          { class: 'm-text' },
          el('div', { class: 'm-name' }, `${isYouTubeVideo(tab.url) ? '▶ ' : ''}${tab.title || tab.url}`),
          el('div', { class: 'm-meta' }, [new URL(tab.url).hostname.replace(/^www\./, ''), tab.active && here.includes(tab) ? t('This page') : ''].filter(Boolean).join(' · ')),
        ),
      ),
    );
  };
  const rows = here.map(row);
  if (elsewhere.length) rows.push(el('li', { class: 'caption' }, t('Tabs in other windows:')), ...elsewhere.map(row));
  if (!rows.length) rows.push(el('li', { class: 'empty' }, t('There are no tabs that can be read.')));
  $('picker-list').replaceChildren(...rows);
  $('picker').classList.remove('hidden');
  placePicker();
  $('picker-list').querySelector('input')?.focus();
}

/** Shows the picker as a small light menu next to the button that opened it. */
function placePicker() {
  const box = document.querySelector('#picker .picker-box');
  const a = (state.picker.anchor?.isConnected ? state.picker.anchor : $('btn-model')).getBoundingClientRect();
  const left = Math.max(8, Math.min(a.left, window.innerWidth - box.offsetWidth - 8));
  box.style.left = `${left}px`;
  box.style.maxHeight = '';
  box.style.top = box.style.bottom = '';
  const below = window.innerHeight - a.bottom;
  const openDown = below >= box.offsetHeight + 12 || below > a.top;
  // Never let the menu run off the panel: it gets the free space and scrolls inside.
  box.style.maxHeight = `${Math.max(120, (openDown ? below : a.top) - 12)}px`;
  if (openDown) {
    box.style.top = `${a.bottom + 4}px`;
    box.style.bottom = '';
  } else {
    box.style.bottom = `${window.innerHeight - a.top + 4}px`;
    box.style.top = '';
  }
}

function closePicker() {
  const picked = state.picker.mode === 'tabs' && !$('picker').classList.contains('hidden');
  $('picker').classList.add('hidden');
  if (picked) $('input').focus();
}

/** The tabs picked for the next question, shown above the input field. */
function setTabs(tabs) {
  state.tabs = tabs;
  $('tab-chips').replaceChildren(
    ...tabs.map((tab) =>
      el(
        'span',
        { class: 'att', title: `${tab.title}\n${tab.url}` },
        isYouTubeVideo(tab.url) ? '▶' : '📄',
        el('span', { class: 'att-name' }, tab.title),
        el(
          'button',
          { class: 'att-x', title: t('Remove'), onclick: () => !state.readingTabs && setTabs(state.tabs.filter((x) => x.id !== tab.id)) },
          '✕',
        ),
      ),
    ),
  );
  $('btn-tabs').classList.toggle('on', tabs.length > 0);
  renderPlaceholder();
  renderContextToggle();
}

// ---------------------------------------------------------------- saving an answer

/** The menu of the save button: a Markdown file, a PDF, or the audio (stored, or created by a provider's voice). */
async function openSaveMenu(msg, r, anchor) {
  const folder = await getAnswersFolder();
  const conv = state.conv;
  const text = plainText(withoutMarkers(r.content));
  const engine = readingEngine();
  // The audio it was read with is offered also when another voice, or that of the browser, is set by now.
  const own = r.audio && (await isAudioStored(r.audio, conv.id)) ? r.audio : null;
  const current = !own && engine && text ? await audioKeys(text, readingOptions(engine, conv, r.id)) : null;
  const stored = own || (current && (await isAudioStored(current, conv.id)) ? current : null);
  state.picker = { mode: 'save', msg, anchor };
  $('picker-title').textContent = t('Save the answer as:');
  showPickerFoot('picker-folder');
  const row = (name, note, onclick) =>
    el(
      'li',
      {
        onclick: () => {
          closePicker();
          onclick();
        },
      },
      el('div', { class: 'm-text' }, el('div', { class: 'm-name' }, name), el('div', { class: 'm-meta' }, note)),
    );
  $('picker-list').replaceChildren(
    row('Markdown', folder ? t('To the folder {name}', { name: folder.name }) : t('To the downloads'), () => saveMarkdown(msg, r)),
    row('PDF', t('Opens a preview for printing'), () => openPdf(r)),
    stored ? row('MP3', t('Already read aloud, saving costs nothing'), () => saveAudio(conv, msg, r, () => storedFile(stored, conv.id))) : '',
    !stored && current
      ? row('MP3', t('Paid: the audio is created by {model}', { model: readingLabel(engine, readingModel(engine, state.settings)) }), () =>
          saveAudio(conv, msg, r, async () => {
            const apiKey = ((await getKeys().catch(() => null)) || {})[engine];
            return speechFile(text, { ...readingOptions(engine, conv, r.id), apiKey });
          }),
        )
      : '',
  );
  $('picker').classList.remove('hidden');
  placePicker();
}

async function saveMarkdown(msg, r) {
  const answer = describeAnswer(state.conv, msg, r, state.modelInfo);
  const base = fileNameOf(answer);
  const text = answerToMarkdown(answer);
  const folder = await getAnswersFolder();
  let failed = '';
  if (folder) {
    try {
      const name = await saveToFolder(folder, base, text);
      toast(t('Saved to {folder}: {name}', { folder: folder.name, name }));
      return;
    } catch (err) {
      // The folder was moved or deleted, or the access was refused: the answer must not get lost.
      failed = t('Could not save to the folder {folder}: {error}', { folder: folder.name, error: err.name === 'NotFoundError' ? t('The folder was not found.') : err.message });
    }
  }
  downloadText(text, `${base}.md`, 'text/markdown;charset=utf-8');
  toast([failed, t('Saved to the downloads: {name}', { name: `${base}.md` })].filter(Boolean).join('\n'), failed ? 8000 : 3500);
}

async function saveAudio(conv, msg, r, getFile) {
  const name = `${fileNameOf(describeAnswer(conv, msg, r, state.modelInfo))}.mp3`;
  toast(t('Preparing the audio…'), 600000);
  try {
    const file = await getFile();
    downloadText(file, name, file.type);
    toast(t('Saved to the downloads: {name}', { name }));
  } catch (err) {
    toast(err.message, 6000);
  }
}

/** The PDF is made by the browser's own printing, from a page with the answer laid out for paper. */
function openPdf(r) {
  const query = new URLSearchParams({ chat: state.conv.id, answer: r.id });
  chrome.tabs.create({ url: chrome.runtime.getURL(`src/print/print.html?${query}`) });
}

/** Shown under an answer in which the model wrote a document. */
function documentCard(msg, r) {
  return el(
    'div',
    { class: 'doc-card' },
    el('span', { class: 'doc-title' }, `📄 ${describeAnswer(state.conv, msg, r, state.modelInfo).title}`),
    el('button', { class: 'primary small', onclick: () => openPdf(r) }, t('Open as PDF')),
    el('button', { class: 'small', onclick: () => saveMarkdown(msg, r) }, 'Markdown'),
  );
}

// ---------------------------------------------------------------- model list in the picker

function renderPickerList() {
  const list = $('picker-list');
  list.textContent = '';
  const compare = state.picker.mode === 'compare';
  const used = compare
    ? (state.picker.msg?.responses || []).map((r) => modelKey(r.provider, r.model))
    : [modelKey(state.settings.selectedModels[0].provider, state.settings.selectedModels[0].model)];
  const favs = state.settings.favoriteModels.filter((f) => !compare || !used.includes(modelKey(f.provider, f.model)));
  if (!favs.length) {
    list.append(
      el('li', { class: 'empty' }, compare ? t('All your models have already answered. Add more in the settings.') : t('No models.')),
    );
    return;
  }
  for (const f of favs) {
    const info = state.modelInfo[modelKey(f.provider, f.model)];
    const sel = !compare && used.includes(modelKey(f.provider, f.model));
    list.append(
      el(
        'li',
        { class: sel ? 'selected' : '', onclick: () => pickModel(f) },
        el(
          'span',
          { class: 'dot', title: PROVIDERS[f.provider].name, style: `background:${PROVIDER_COLORS[f.provider]}` },
        ),
        el(
          'div',
          { class: 'm-text' },
          el('div', { class: 'm-name' }, modelLabel(f.provider, f.model)),
          el('div', { class: 'm-meta' }, formatPrice(info)),
        ),
        sel ? el('span', { class: 'check' }, '✓') : null,
      ),
    );
  }
}

async function pickModel(f) {
  const entry = { provider: f.provider, model: f.model };
  closePicker();
  if (state.picker.mode === 'compare' && state.picker.msg) {
    await compareWith(state.picker.msg, entry);
    return;
  }
  await setChatModel(entry);
}

async function setChatModel(entry) {
  state.settings = await saveSettings({ selectedModels: [entry] });
  renderModelPill();
  await refreshLockState();
}

// ---------------------------------------------------------------- pills, context, reasoning

const runButton = (b) => send(b.prompt, { label: b.name, forceContext: b.useContext !== false, model: b.model });
const runYoutube = () => send(state.settings.youtubePrompt, { label: t('Summarize video'), forceContext: true, pageOnly: true, model: state.settings.youtubeModel });

/** The button's tooltip, with the keys that run it on the last line. */
function withKeys(text, id) {
  const keys = state.shortcutKeys.filter((key, slot) => key && shortcutButton(state.settings, slot) === id);
  return [text, keys.join(', ')].filter(Boolean).join('\n\n');
}

async function renderQuickButtons() {
  const box = $('quick-buttons');
  state.shortcutKeys = (await shortcutKeys()).buttons;
  let tab = null;
  if (state.settings.youtubeButton !== false) {
    try {
      tab = await getActiveTab();
    } catch {
      tab = null;
    }
  }
  box.textContent = '';
  if (tab && isYouTubeVideo(tab.url)) {
    const yt = el(
      'button',
      {
        class: 'yt',
        title: withKeys(t('Reads the video subtitles (turns them on for a moment and off again) and summarizes the content'), YOUTUBE),
        onclick: runYoutube,
      },
      t('Summarize video'),
    );
    // Small video badge: rounded screen with a play triangle and a subtitle line.
    yt.insertAdjacentHTML(
      'afterbegin',
      '<svg class="yt-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4" /><path class="fill" d="M10 9.2v5.6l4.6-2.8z" /></svg>',
    );
    box.append(yt);
  }
  for (const b of state.settings.buttons) {
    if (b.visible === false) continue;
    box.append(
      el(
        'button',
        {
          title: withKeys(b.prompt, b.id),
          onclick: () => runButton(b),
        },
        b.name,
      ),
    );
  }
}

async function renderContextToggle() {
  const btn = $('btn-context');
  const picked = state.tabs;
  btn.classList.toggle('picked', picked.length > 0);
  if (picked.length) {
    // Picked tabs replace the open page.
    btn.classList.add('on');
    btn.setAttribute('aria-checked', 'true');
    $('ctx-label').textContent = t('Tabs: {n}', { n: picked.length });
    btn.title = t('The answer will use the tabs you picked, not the open page:\n{tabs}\nClick to change them.', {
      tabs: picked.map((x) => `• ${x.title}`).join('\n'),
    });
    return;
  }
  const on = state.settings.pageContext;
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-checked', String(on));
  let page = '';
  let video = false;
  try {
    const tab = await getActiveTab();
    video = isYouTubeVideo(tab?.url || '');
    if (tab?.title) page = `${video ? '▶ ' : ''}${tab.title}`;
  } catch {
    /* ignore */
  }
  if (state.tabs.length) return; // picked in the meantime
  $('ctx-label').textContent = video ? t('This video') : t('This page');
  btn.title = on
    ? t('Page context: ON\nThe answer will use the content of the active tab:\n{page}', { page })
    : t('Page context: OFF\nClick so the answer uses the content of the open page.');
}

function renderToggles() {
  const provider = state.settings.selectedModels[0].provider;
  const reason = $('btn-reason');
  const on = !!state.settings.reasoning;
  reason.classList.toggle('on', on);
  reason.title =
    (on ? t('Think: ON') : t('Think: off')) +
    (REASONING_PROVIDERS.has(provider) ? '' : `\n${t('(with {name} the model decides itself)', { name: PROVIDERS[provider].name })}`);
  const speakOn = !!state.settings.autoSpeak;
  $('btn-autospeak').classList.toggle('on', speakOn);
  $('btn-autospeak').title = speakOn
    ? t('Read answers aloud: ON\nEach new answer is read aloud when it is written.')
    : t('Read answers aloud: off');
  renderContextToggle();
}

// ---------------------------------------------------------------- lock state

/** The model set for a button, or null when it uses the one selected in the panel. */
const ownModel = (m) => (m?.model && PROVIDERS[m.provider] ? { provider: m.provider, model: m.model } : null);

/** `model` = the button's own model, when it is not the one selected in the panel. */
async function refreshLockState(model = null) {
  const status = await vaultStatus();
  const needsKey = !!PROVIDERS[(model || state.settings.selectedModels[0]).provider]?.needsKey;
  const passwordLocked = status.exists && status.mode === 'password' && !status.unlocked;
  // After locking by hand the password prompt shows even when the current model needs no key.
  if (!passwordLocked) state.lockedByHand = false;
  const locked = passwordLocked && (needsKey || state.lockedByHand);
  $('unlock-bar').classList.toggle('hidden', !locked);
  $('lock-btn').classList.toggle('hidden', !(status.mode === 'password' && status.unlocked));
  $('unlock-passkey-btn').classList.toggle('hidden', !status.passkey);
  $('unlock-or').classList.toggle('hidden', !status.passkey);
  return !locked;
}

async function doPasskeyUnlock() {
  try {
    if (!(await unlockWithPasskey())) {
      toast(t('Unlocking failed. Use the password.'));
      return;
    }
  } catch (err) {
    if (err.name !== 'NotAllowedError') toast(err.message);
    return;
  }
  await refreshLockState();
  $('input').focus();
}

async function doUnlock() {
  const password = $('unlock-password').value;
  const ok = await unlock(password);
  if (!ok) {
    $('unlock-password').value = '';
    $('unlock-password').placeholder = t('Wrong password');
    return;
  }
  $('unlock-password').value = '';
  // The history folder may have been encrypted on another computer with the same password.
  folderEncryption(password)
    .then(syncHistoryFolder)
    .catch(() => {});
  await refreshLockState();
  $('input').focus();
}

// ---------------------------------------------------------------- attachments

async function addFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  const { attachments, errors } = await readFiles(files);
  state.attachments.push(...attachments);
  renderAttachments();
  updateSendButton();
  if (errors.length) toast(errors.join('\n'), 5000);
  $('input').focus();
}

function renderAttachments() {
  const box = $('attachments');
  box.textContent = '';
  state.attachments.forEach((a, i) => {
    const remove = el(
      'button',
      {
        class: 'att-x',
        title: t('Remove'),
        onclick: () => {
          state.attachments.splice(i, 1);
          renderAttachments();
          updateSendButton();
        },
      },
      '✕',
    );
    if (a.kind === 'image') {
      box.append(el('span', { class: 'att image', title: a.name }, el('img', { src: a.data, alt: a.name }), remove));
    } else {
      box.append(
        el(
          'span',
          { class: 'att', title: a.name },
          a.kind === 'pdf' ? '📕' : '📄',
          el('span', { class: 'att-name' }, a.name),
          remove,
        ),
      );
    }
  });
}

// ---------------------------------------------------------------- selected text

function renderPlaceholder() {
  $('input').placeholder = state.quote
    ? t('Ask about the selected text…')
    : state.tabs.length
      ? t('Ask about the picked tabs…')
      : t('Ask anything…');
}

/** The selected text the next question is about, shown above the input field. */
function setQuote(quote) {
  state.quote = quote;
  const box = $('quote');
  box.classList.toggle('hidden', !quote);
  box.textContent = '';
  renderPlaceholder();
  if (!quote) return;
  box.append(
    el('span', { class: 'quote-text', title: quote.title }, quote.text.slice(0, 500)),
    el('button', { class: 'att-x', title: t('Remove'), onclick: () => setQuote(null) }, '✕'),
  );
}

const sameUrl = (a, b) => !!a && !!b && a.split('#')[0] === b.split('#')[0];

/** Whether the current chat is about this page: it is among the last ones shared in it. */
const chatIsAbout = (url) => {
  const last = state.conv.messages.findLast((m) => pagesOf(m).length);
  return !!last && pagesOf(last).some((p) => sameUrl(p.url, url));
};

/** Tells the selection menu whether the user can type in the panel now, see background.js. */
async function reportFocus() {
  // A panel that has just opened gets the keyboard a moment later.
  const until = Date.now() + (performance.now() < 3000 ? 1200 : 80);
  while (!document.hasFocus() && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
  const { id: windowId } = await chrome.windows.getCurrent();
  chrome.runtime.sendMessage({ type: 'panel-focus', windowId, focused: document.hasFocus() }).catch(() => {});
}

/** An action from the selection menu. It waits while an answer is being written or the keys are locked. */
async function runSelection(request) {
  const { action, around, title, url } = request;
  const button = state.settings.selectionActions.find((b) => b.id === action);
  if (!button) return;
  const model = ownModel(button.model);
  if (state.running.size || state.readingTabs || !(await refreshLockState(model))) {
    state.selectionQueue = request;
    return;
  }
  state.selectionQueue = null;
  const quote = { text: request.text.slice(0, state.settings.maxContextChars), around, title, url };
  // One page, one chat: text from another page starts a new one.
  if (state.conv.messages.length && !chatIsAbout(url)) {
    state.conv = newConversation();
    renderConversation();
  }
  $('history').classList.add('hidden');
  const forceContext = button.useContext === true;
  if (button.ask) {
    setQuote({ ...quote, instruction: button.prompt.trim(), forceContext, model });
    if (request.question) {
      await send(request.question);
      return;
    }
    $('input').focus();
    reportFocus();
    return;
  }
  await send(button.prompt, { label: button.name, forceContext, quote, model });
}

function runQueuedSelection() {
  if (state.selectionQueue) runSelection(state.selectionQueue);
}

// ---------------------------------------------------------------- keyboard shortcuts

const SHORTCUT_WAIT = 60000; // unlocking later than this no longer runs the shortcut

/** Runs a button by its shortcut, the same as a click on it. Pressed while an answer is being written, it does nothing. */
async function runShortcut(request) {
  if (state.shortcutBusy) return;
  if (state.running.size || state.readingTabs) {
    toast(t('Wait until the answer is finished.'));
    return;
  }
  state.shortcutBusy = true; // a second press must not send (and bill) the same question again
  try {
    const id = shortcutButton(state.settings, request.shortcut);
    const button = state.settings.buttons.find((b) => b.id === id);
    if (id === YOUTUBE && !isYouTubeVideo((await getActiveTab())?.url)) {
      toast(t('This shortcut summarizes a video. Open one on YouTube first.'));
      return;
    }
    if (id !== YOUTUBE && !button?.prompt?.trim()) {
      toast(t('This shortcut has no button. Choose one in the settings.'));
      return;
    }
    $('history').classList.add('hidden');
    if (!(await refreshLockState(ownModel(button ? button.model : state.settings.youtubeModel)))) {
      state.shortcutQueue = request;
      $('unlock-password').focus();
      return;
    }
    await (button ? runButton(button) : runYoutube());
  } finally {
    state.shortcutBusy = false;
  }
}

function runQueuedShortcut() {
  const request = state.shortcutQueue;
  state.shortcutQueue = null;
  if (request && Date.now() - request.at < SHORTCUT_WAIT) runShortcut(request);
}

// ---------------------------------------------------------------- voice input

/** Calls onSilence after the set time without sound on the microphone. Returns a function that stops watching. */
function watchSilence(stream, onSilence) {
  const limit = silenceLimit();
  if (!limit) return () => {};
  const audio = new AudioContext();
  const analyser = audio.createAnalyser();
  analyser.fftSize = 1024;
  audio.createMediaStreamSource(stream).connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  let lastSound = Date.now();
  const timer = setInterval(() => {
    analyser.getByteTimeDomainData(data);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
    if (peak > 8) lastSound = Date.now(); // ~6 % of full scale: speech, not background hiss
    else if (Date.now() - lastSound > limit) onSilence();
  }, 200);
  return () => {
    clearInterval(timer);
    audio.close().catch(() => {});
  };
}

/** Dictation through an AI provider: record with the microphone, then send the audio for transcription. */
async function toggleAiDictation(engine) {
  if (state.recognition) {
    state.recognition.stop();
    return;
  }
  stopSpeaking();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
      askMicPermission();
    } else {
      toast(t('Dictation failed: {error}', { error: err.message }));
    }
    return;
  }
  const chunks = [];
  const rec = new MediaRecorder(stream);
  const stopSilenceWatch = watchSilence(stream, () => state.recognition === rec && endDictation());
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stopSilenceWatch();
    stream.getTracks().forEach((tr) => tr.stop());
    state.recognition = null;
    state.transcribing = true;
    updateSendButton();
    try {
      const keys = (await getKeys()) || {};
      const text = await transcribe(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), {
        engine,
        apiKey: keys[engine],
        settings: state.settings,
        language: state.settings.language,
      });
      if (text) {
        const input = $('input');
        input.value = (input.value ? input.value.replace(/\s*$/, ' ') : '') + text;
        autoGrow();
        input.focus();
        if (state.settings.dictationAutoSend) setTimeout(sendIfText, 0);
      }
    } catch (err) {
      toast(err.message, 6000);
    } finally {
      state.transcribing = false;
      updateSendButton();
    }
  };
  rec.start();
  state.recognition = rec;
  updateSendButton();
}

// Speech recognition needs a full locale ("sk-SK"), not just a language ("sk").
const SPEECH_REGION = { en: 'US', cs: 'CZ', da: 'DK', el: 'GR', ja: 'JP', ko: 'KR', sv: 'SE', uk: 'UA', zh: 'CN', he: 'IL', hi: 'IN', vi: 'VN', et: 'EE', sl: 'SI', nb: 'NO', ar: 'SA', fa: 'IR', ca: 'ES', sr: 'RS', ga: 'IE', ms: 'MY', sq: 'AL', ur: 'PK', bn: 'IN', ta: 'IN', te: 'IN', ka: 'GE', hy: 'AM', kk: 'KZ', af: 'ZA', sw: 'KE', fil: 'PH', eu: 'ES', gl: 'ES' };

function speechLocale(language) {
  if (!language || language === 'auto') return navigator.language;
  if (language.includes('-')) return language;
  const fromBrowser = navigator.languages.find((l) => l.toLowerCase().startsWith(`${language}-`));
  return fromBrowser || `${language}-${SPEECH_REGION[language] || language.toUpperCase()}`;
}

async function toggleDictation() {
  const engine = state.settings.sttEngine || 'browser';
  if (engine !== 'browser') {
    toggleAiDictation(engine);
    return;
  }
  if (state.recognition) {
    state.recognition.stop();
    return;
  }
  stopSpeaking();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast(t('This browser does not support dictation.'));
    return;
  }
  // Speech recognition can wait silently forever when the panel has no microphone access: check it first.
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((tr) => tr.stop());
  } catch (err) {
    if (err.name === 'NotFoundError') toast(t('Dictation failed: no microphone was found.'), 6000);
    else askMicPermission();
    return;
  }
  // Edge returns text reliably only per utterance, so each sentence is one short recognition
  // and a new one starts right after it, until the user stops dictation.
  const input = $('input');
  const before = input.value ? input.value.replace(/\s*$/, ' ') : '';
  let finalText = '';
  let rec = null;
  let stopped = false;
  let discarded = false;
  let gotText = false;
  let quickEnds = 0;
  let startedAt = 0;
  let noTextTimer = 0;
  let silenceTimer = 0;
  // Restarted by every piece of recognised speech; when it runs out, dictation ends.
  const heardSomething = () => {
    clearTimeout(silenceTimer);
    if (silenceLimit()) silenceTimer = setTimeout(() => state.recognition === session && endDictation(), silenceLimit());
  };
  const finish = () => {
    clearTimeout(noTextTimer);
    clearTimeout(silenceTimer);
    if (state.recognition === session) state.recognition = null;
    updateSendButton();
  };
  const session = {
    stop() {
      stopped = true;
      rec?.stop();
      finish(); // don't wait for the service to confirm: it may never answer
    },
    /** The text was sent: a late result must not write it into the field again. */
    discard() {
      discarded = true;
    },
  };
  const startOne = () => {
    rec = new SR();
    rec.lang = speechLocale(state.settings.language);
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      if (discarded) return;
      gotText = true;
      clearTimeout(noTextTimer);
      heardSomething();
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript.trim();
        if (e.results[i].isFinal) finalText = `${finalText} ${text}`.trim();
        else interim = `${interim} ${text}`.trim();
      }
      input.value = before + [finalText, interim].filter(Boolean).join(' ');
      autoGrow();
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      stopped = true;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        askMicPermission();
      } else if (e.error === 'network') {
        toast(t('Dictation failed: the browser’s speech service is not reachable right now. You can switch dictation to OpenAI in Settings → Voice.'), 8000);
      } else if (e.error === 'language-not-supported') {
        toast(t('Dictation failed: the browser cannot recognise speech in {lang}.', { lang: rec.lang }), 8000);
      } else if (e.error === 'audio-capture') {
        toast(t('Dictation failed: no microphone was found.'), 6000);
      } else {
        toast(t('Dictation failed: {error}', { error: e.error }));
      }
    };
    rec.onend = () => {
      // A recognition that ends at once again and again means it cannot run: stop instead of looping.
      quickEnds = Date.now() - startedAt < 700 ? quickEnds + 1 : 0;
      if (stopped || quickEnds >= 3) return finish();
      try {
        startOne();
      } catch {
        finish();
      }
    };
    startedAt = Date.now();
    rec.start();
  };
  try {
    startOne();
    state.recognition = session;
    state.lastDictation = session;
    updateSendButton();
    heardSomething(); // silence is counted from the start, too
    // If no text arrives at all, the speech service is not working: stop instead of listening forever.
    noTextTimer = setTimeout(() => {
      if (gotText || stopped) return;
      toast(t('The browser returned no text. Its speech service may be down; you can switch dictation to OpenAI in Settings → Voice.'), 9000);
      session.stop();
    }, 12000);
  } catch (err) {
    toast(t('Dictation failed: {error}', { error: err.message }));
  }
}

function askMicPermission() {
  toast(t('The microphone needs to be allowed. Opening the permission page…'), 5000);
  chrome.tabs.create({ url: chrome.runtime.getURL('src/permission/permission.html') });
}

// ---------------------------------------------------------------- rendering messages

function renderConversation(scroll = true) {
  renderModelHint();
  const box = $('messages');
  const keepTop = box.scrollTop;
  box.textContent = '';
  if (!state.conv.messages.length) {
    box.append(
      el(
        'div',
        { class: 'empty' },
        el('h2', { class: 'hello' }, t('Hi'), el('img', { src: '../../icons/icon128.png', alt: '', class: 'hello-logo' })),
        el(
          'p',
          {},
          t('Ask anything, add an image or a file, or use the buttons below to work with the open page.'),
        ),
      ),
    );
    return;
  }
  for (const msg of state.conv.messages) box.append(renderMessage(msg));
  if (scroll) $('messages').scrollTop = $('messages').scrollHeight;
  else box.scrollTop = keepTop;
}

function renderMessage(msg) {
  if (msg.role === 'user') {
    const quoted = msg.context?.quoted;
    const ctx = pagesOf(msg).map((p) =>
      el('span', { class: 'ctx-chip', title: p.url }, `${p.kind === 'youtube' ? '▶' : '📄'} ${p.title}`),
    );
    const atts = msg.attachments?.length
      ? el(
          'div',
          { class: 'msg-atts' },
          msg.attachments.map((a) =>
            a.kind === 'image'
              ? el('img', { src: a.data, alt: a.name, title: a.name })
              : el('span', { class: 'file' }, `${a.kind === 'pdf' ? '📕' : '📄'} ${a.name}`),
          ),
        )
      : null;
    const quote = quoted ? el('div', { class: 'msg-quote' }, msg.context.selection) : null;
    const text = msg.label ? `⚡ ${msg.label}` : msg.content;
    return el(
      'div',
      { class: 'msg user-wrap', id: `m-${msg.id}` },
      el('div', { class: 'msg user' }, ctx, quote, atts, text),
      el('div', { class: 'actions' }, copyButton(() => msg.content), speakButton(`u-${msg.id}`, () => msg.content)),
    );
  }
  const node = el('div', { class: 'msg assistant', id: `m-${msg.id}` });
  fillAssistant(node, msg);
  return node;
}

const ICONS = {
  brain:
    '<svg class="ico" viewBox="0 0 24 24"><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M12 5v13"/></svg>',
  copy: '<svg class="ico sm" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  check: '<svg class="ico sm" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  speak: '<svg class="ico sm" viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  stop: '<svg class="ico sm" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  retry: '<svg class="ico sm" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  download: '<svg class="ico sm" viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
  compare: '<svg class="ico sm" viewBox="0 0 24 24"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/></svg>',
};

function iconButton(icon, title, onclick, label = null) {
  const b = el('button', { class: 'act', title, onclick });
  b.innerHTML = ICONS[icon];
  if (label) b.append(label);
  return b;
}

function copyButton(getText) {
  const b = iconButton('copy', t('Copy'), () => {
    navigator.clipboard.writeText(getText());
    b.innerHTML = ICONS.check;
    setTimeout(() => (b.innerHTML = ICONS.copy), 1200);
  });
  return b;
}

function speakButton(id, getText) {
  const b = iconButton('speak', t('Read aloud'), () => speak(id, getText()));
  b.dataset.speak = id;
  if (state.speaking === id) setSpeakState(b, true);
  return b;
}

function setSpeakState(b, on) {
  b.innerHTML = ICONS[on ? 'stop' : 'speak'];
  b.title = on ? t('Stop reading') : t('Read aloud');
  b.classList.toggle('on', on);
  b.closest('.resp-foot')?.classList.toggle('keep', on);
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s)\]>]+/gi;
const PATH_RE = /(?:[a-z]:\\|\\\\|~?\/)?(?:[\w.-]+[\\/]){2,}[\w.-]*/gi; // C:\a\b, /a/b/c, a/b/c
const LONG_FILE_RE = /\b[\w.-]{16,}\.[a-z0-9]{1,5}\b/gi; // long-file-name_2026.pdf

/** Text for reading aloud: no markdown, links, paths or long file names. */
function plainText(md) {
  return md
    .replace(/```[\s\S]*?```/g, ` (${t('code sample')}) `)
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\d{1,3}:\d{2}[\d:\s,;–—-]*\]/g, ' ') // times in a video
    .replace(URL_RE, ' ')
    .replace(PATH_RE, ' ')
    .replace(LONG_FILE_RE, ' ')
    .replace(/[*_#>|~]+/g, ' ')
    .replace(/[(\[]\s*[)\]]/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Stops reading aloud at once, whichever engine is speaking (or still preparing the audio). */
function stopSpeaking() {
  window.speechSynthesis.cancel();
  state.aiSpeechStop?.();
  state.aiSpeechStop = null;
  state.speaking = null;
  refreshSpeakButtons();
}

/** The provider that reads aloud, or null for the voices of the browser (they are free and give no file). */
const readingEngine = () => (['', 'browser'].includes(state.settings.ttsEngine || '') ? null : state.settings.ttsEngine);

/** Options for speech.js. What is paid goes to the spending overview and, for an answer, under it. */
function readingOptions(engine, conv, id) {
  const settings = { ...state.settings };
  const model = readingModel(engine, settings);
  return {
    engine,
    settings,
    chat: conv.id,
    answer: id,
    onComplete: (keys) => changeAnswer(conv.id, id, (r) => String(r.audio) !== String(keys) && (r.audio = keys)),
    onPaid: async (price) => {
      await recordReading(engine, model, price);
      await changeAnswer(conv.id, id, (r) => addReadingPrice(r, readingLabel(engine, model), price));
    },
  };
}

function addReadingPrice(r, label, { usd, estimated }) {
  const sum = (r.reading ||= { usd: 0, n: 0, unknown: 0, estimated: 0 });
  sum.label = label;
  sum.n += 1;
  if (usd == null) sum.unknown += 1;
  else sum.usd += usd;
  if (estimated) sum.estimated += usd;
  return true;
}

/** Changes a saved answer, also when another chat is open by now. fn(r) returns false when nothing changed. */
let answerChanges = Promise.resolve();
function changeAnswer(chatId, answerId, fn) {
  const change = async () => {
    const conv = state.conv.id === chatId ? state.conv : await getConversation(chatId);
    const msg = conv?.messages.find((m) => m.responses?.some((r) => r.id === answerId));
    if (!msg) return; // a question was read, or the chat was deleted
    if (!fn(msg.responses.find((x) => x.id === answerId))) return;
    if (conv === state.conv) scheduleRender(msg);
    await saveConversation(conv);
  };
  answerChanges = answerChanges.then(change, change);
  return answerChanges;
}

/** Reads the text aloud; when this text is already being read, stops it. */
function speak(id, text) {
  const synth = window.speechSynthesis;
  const wasThis = state.speaking === id;
  stopSpeaking();
  const engine = readingEngine();
  if (!wasThis && text && engine) {
    state.speaking = id;
    const options = readingOptions(engine, state.conv, id);
    getKeys().catch(() => null).then((keys) => {
      if (state.speaking !== id) return;
      const apiKey = (keys || {})[engine];
      state.aiSpeechStop = playSpeech(
        plainText(text),
        { ...options, apiKey },
        () => {
          if (state.speaking === id) {
            state.speaking = null;
            state.aiSpeechStop = null;
            refreshSpeakButtons();
          }
        },
        (err) => toast(err.message, 6000),
      );
    });
    refreshSpeakButtons();
    return;
  }
  if (!wasThis && text) {
    const u = new SpeechSynthesisUtterance(plainText(text));
    const lang = state.settings.language !== 'auto' ? state.settings.language : navigator.language;
    u.lang = lang;
    const chosen = state.settings.ttsVoice && synth.getVoices().find((v) => v.name === state.settings.ttsVoice);
    if (chosen) {
      u.voice = chosen;
      u.lang = chosen.lang;
    } else {
      const all = synth.getVoices();
      const voices = all.filter((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
      if (!all.length) {
        toast(t('No voice for reading aloud is available. Add a voice in the system settings (Windows: Settings → Time & language → Speech).'), 6000);
        refreshSpeakButtons();
        return;
      }
      if (!voices.length) {
        toast(t('There is no voice for {lang}. Choose another voice in settings or add one in the system settings.', { lang: languageName(lang.slice(0, 2), locale()) || lang }), 6000);
      }
      // Prefer natural/online voices when available.
      u.voice = voices.find((v) => /natural|online/i.test(v.name)) || voices[0] || null;
    }
    u.rate = state.settings.ttsRate || 1;
    u.onend = u.onerror = () => {
      if (state.speaking === id) {
        state.speaking = null;
        refreshSpeakButtons();
      }
    };
    state.speaking = id;
    synth.speak(u);
  }
  refreshSpeakButtons();
}

/** Updates the read-aloud buttons in place (no re-render). */
function refreshSpeakButtons() {
  for (const b of document.querySelectorAll('[data-speak]')) setSpeakState(b, b.dataset.speak === state.speaking);
}

function fillAssistant(node, msg) {
  node.textContent = '';
  if (msg.responses.length > 1) {
    const tabs = el('div', { class: 'resp-tabs' });
    msg.responses.forEach((r, i) => {
      tabs.append(
        el(
          'button',
          {
            class: `resp-tab${i === msg.active ? ' active' : ''}`,
            onclick: () => {
              msg.active = i;
              fillAssistant(node, msg);
              renderModelHint();
              saveConversation(state.conv);
            },
          },
          answerLabel(r),
          r.status === 'streaming' ? spinner() : null,
        ),
      );
    });
    node.append(tabs);
  }
  const r = msg.responses[msg.active] || msg.responses[0];
  const body = el('div', { class: 'resp-body', id: `r-${r.id}` });
  fillResponseBody(body, msg, r);
  node.append(body);
  node.append(renderResponseFoot(msg, r));
}

function fillResponseBody(body, msg, r) {
  body.textContent = '';
  if (msg.note) body.append(el('div', { class: 'resp-note' }, msg.note));
  const thinkingNow = r.status === 'streaming' && !r.content;
  const brainShown = r.reasoning || (thinkingNow && msg.reasoning);
  if (brainShown) {
    // Reasoning stays folded; while the model thinks, a turning brain shows it is working.
    const secs = r.thinkMs ? Math.max(1, Math.round(r.thinkMs / 1000)) : 0;
    const label = thinkingNow ? t('Thinking…') : secs ? t('Reasoning ({n} s)', { n: secs }) : t('Reasoning');
    const brain = el('span', { class: `brain${thinkingNow ? ' spin' : ''}` });
    brain.innerHTML = ICONS.brain;
    // The body is redrawn on every chunk; a phase from the clock keeps the turn smooth.
    if (thinkingNow) brain.style.animationDelay = `-${(Date.now() % 1600) / 1000}s`;
    const summary = el('summary', {}, brain, el('span', {}, label), el('span', { class: 'chev' }));
    const details = el('details', { class: 'thinking' }, summary);
    details.append(el('div', { class: 'thinking-text' }, r.reasoning || t('The model has not sent any thinking text yet.')));
    details.open = !!r.thinkOpen;
    // The body is redrawn on every streamed chunk, so a normal click can land on a replaced
    // element. Toggle on pointer down instead and remember the choice on the response.
    const toggle = (e) => {
      e.preventDefault();
      r.thinkOpen = !r.thinkOpen;
      details.open = r.thinkOpen;
    };
    summary.addEventListener('pointerdown', toggle);
    summary.addEventListener('click', (e) => e.preventDefault());
    summary.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') toggle(e);
    });
    body.append(details);
  }
  const content = el('div');
  content.innerHTML = renderMarkdown(withoutMarkers(r.content));
  const video = videoFor(state.conv.messages, msg);
  if (video) linkTimes(content, video);
  body.append(...content.childNodes);
  if (r.status !== 'streaming' && documentIn(r.content)) body.append(documentCard(msg, r));
  if (r.sources?.length) {
    body.append(
      el(
        'details',
        { class: 'sources' },
        el('summary', {}, t('Sources ({n})', { n: r.sources.length })),
        el(
          'ol',
          {},
          r.sources.map((src) =>
            el(
              'li',
              {},
              el(
                'a',
                // The address comes from the provider: anything but a web address stays plain text.
                { href: /^https?:\/\//i.test(src.url) && src.url, target: '_blank', rel: 'noopener noreferrer', title: src.url },
                el('span', { class: 'src-title' }, src.title || src.url),
                el('span', { class: 'src-url' }, src.url),
              ),
            ),
          ),
        ),
      ),
    );
  }
  if (r.status === 'done' && CUT_NOTES[r.usage?.finish]) body.append(el('div', { class: 'resp-note' }, t(CUT_NOTES[r.usage.finish])));
  if (r.searchNote) body.append(el('div', { class: 'resp-note' }, r.searchNote));
  if (r.error) body.append(el('div', { class: 'resp-error' }, `⚠ ${r.error}`));
  if (thinkingNow && !brainShown) body.append(spinner());
  body.querySelectorAll('.code-block').forEach((block, i) => {
    const code = block.querySelector('code');
    const copy = copyButton(() => code.textContent);
    copy.title = t('Copy code');
    block
      .querySelector('.code-head')
      .append(copy, iconButton('download', t('Download as a file'), () => downloadCode(code.textContent, code.dataset.lang, i)));
  });
}

const CODE_EXT = {
  js: 'js', javascript: 'js', ts: 'ts', typescript: 'ts', tsx: 'tsx', jsx: 'jsx', py: 'py', python: 'py',
  sh: 'sh', bash: 'sh', shell: 'sh', zsh: 'sh', ps1: 'ps1', powershell: 'ps1', pwsh: 'ps1', bat: 'bat', cmd: 'cmd',
  html: 'html', css: 'css', scss: 'scss', json: 'json', yaml: 'yml', yml: 'yml', toml: 'toml', xml: 'xml',
  sql: 'sql', java: 'java', kotlin: 'kt', c: 'c', cpp: 'cpp', 'c++': 'cpp', cs: 'cs', csharp: 'cs', go: 'go',
  rust: 'rs', rs: 'rs', php: 'php', ruby: 'rb', rb: 'rb', swift: 'swift', md: 'md', markdown: 'md', csv: 'csv',
  ini: 'ini', dockerfile: 'Dockerfile', vba: 'bas', vb: 'vb', lua: 'lua', r: 'r', txt: 'txt', text: 'txt',
};

function downloadCode(text, lang, index) {
  const l = (lang || '').toLowerCase();
  const ext = CODE_EXT[l] || (l && /^[a-z0-9]{1,6}$/.test(l) ? l : 'txt');
  downloadText(text, ext === 'Dockerfile' ? 'Dockerfile' : `margo-${today()}-${index + 1}.${ext}`);
}

function renderResponseFoot(msg, r) {
  // The prices are those of the model that really answered (Auto has none of its own).
  const info = answeringModel(state.modelInfo, r);
  const full = [answerLabel(r), formatPrice(info)];
  const short = [answerLabel(r, nameOf)];
  let price = null;
  if (r.usage && (r.usage.input || r.usage.output)) {
    full.push(t('{input} + {output} tokens', { input: r.usage.input, output: r.usage.output }));
    const c = answerCost(state.modelInfo, r);
    if (c != null) {
      // Anything above the token price is web search (or other fees the provider billed).
      const tokens = tokenCostOf(info, r.usage);
      const extra = tokens != null ? c - tokens : 0;
      full.push(extra > 0.0001 ? t('{cost} (of which web search {search})', { cost: formatCost(c), search: formatCost(extra) }) : formatCost(c));
      price = formatCost(c);
    }
  }
  const busy = r.status === 'streaming';
  if (!busy && r.content) short.push(price || t('price unknown'));
  if (r.reading) {
    const cost = formatReading(r.reading);
    short.push(t('reading {cost}', { cost }));
    full.push(t('Read aloud by {model}: {cost}', { model: r.reading.label, cost }));
    if (r.reading.estimated) full.push(t('≈ is an estimate from the price list; the provider does not report the exact price.'));
  }
  const actions = el(
    'div',
    { class: `resp-foot actions${state.speaking === r.id ? ' keep' : ''}` },
    busy
      ? el('button', { class: 'act', onclick: () => state.running.get(r.id)?.abort() }, t('■ Stop'))
      : [
          copyButton(() => withoutMarkers(r.content)),
          speakButton(r.id, () => withoutMarkers(r.content)),
          r.content && iconButton('download', t('Save the answer'), (e) => openSaveMenu(msg, r, e.currentTarget)),
          iconButton('retry', t('Regenerate'), () => regenerate(msg, r)),
          iconButton('compare', t('Compare with another model'), (e) => openPicker('compare', msg, e.currentTarget), t('Compare')),
        ],
    el('span', { class: 'meta', title: full.join('\n') }, short.join(' · ')),
  );
  return actions;
}

/**
 * A spinner whose turn follows the clock: answers re-render on every chunk, and a new
 * element would restart the animation each time, which looks like stuttering.
 */
function spinner() {
  const s = el('span', { class: 'spinner' });
  s.style.animationDelay = `-${(Date.now() % 800) / 1000}s`;
  return s;
}

/** Why an answer ended early, by the finish reason the provider reported. */
const CUT_NOTES = {
  length: 'The answer is incomplete: the model reached its length limit.',
  cut: 'The answer is incomplete: the connection to the provider ended before the model finished.',
  error: 'The answer is incomplete: the provider reported an error while answering.',
  content_filter: "The answer is incomplete: the provider's content filter stopped it.",
};

const pendingRender = new Set();
function scheduleRender(msg) {
  if (pendingRender.has(msg.id)) return;
  pendingRender.add(msg.id);
  requestAnimationFrame(() => {
    pendingRender.delete(msg.id);
    const node = document.getElementById(`m-${msg.id}`);
    if (!node) return;
    const box = $('messages');
    const top = box.scrollTop;
    const openThinking = node.querySelector('details.thinking')?.open;
    fillAssistant(node, msg);
    if (openThinking) node.querySelector('details.thinking')?.setAttribute('open', '');
    box.scrollTop = top;
    followAnswer();
  });
}

// ---------------------------------------------------------------- building prompts

/** `messages` = the conversation the model is going to answer. */
function systemPrompt(nonce, messages) {
  const s = state.settings;
  const lines = [
    "You are Margo, a helpful AI assistant running in the side panel of the user's web browser.",
    'The user may share the web page or video they have open, several open tabs, text they selected, or attached files. Use them to answer.',
    ...guardRules(nonce),
    'Format answers with Markdown when it helps readability.',
  ];
  if (mayNeedDocument(messages)) lines.push(DOCUMENT_RULE);
  const lang = languageName(s.language, 'en');
  if (lang) {
    lines.push(
      `Always answer in ${lang}, even when the question, the button instruction, the page or the files are in another language, unless the user explicitly asks for another language.`,
    );
  }
  else lines.push('Answer in the language the user writes in.');
  if (s.systemPrompt?.trim()) lines.push('', 'Additional instructions from the user:', s.systemPrompt.trim());
  return lines.join('\n');
}

/** `full` holds the pages whose whole text goes into this request. */
function userText(msg, full, nonce) {
  const parts = [];
  const pageText = (p) =>
    full.has(p)
      ? wrapUntrusted(nonce, p.kind === 'youtube' ? 'video' : 'page', p.text, { title: p.title, url: p.url })
      : // The page chooses its title and address, so they stay inside the wrapper here, too.
        `(This page was also shared elsewhere in this conversation, its text is there.)\n${wrapUntrusted(nonce, 'page reference', '', { title: p.title, url: p.url })}`;
  const ctx = msg.context;
  for (const f of (msg.attachments || []).filter((a) => a.kind === 'text')) {
    parts.push(wrapUntrusted(nonce, 'file', f.data, { name: f.name }));
  }
  if (ctx) {
    if (ctx.kind === 'selection') {
      // Only the selected text was shared, with a little of the page around it.
      if (ctx.text) parts.push(wrapUntrusted(nonce, 'text around the selection', ctx.text, { title: ctx.title, url: ctx.url }));
    } else parts.push(pageText(ctx));
    if (ctx.selection) parts.push(wrapUntrusted(nonce, 'selected-text', ctx.selection));
  }
  if (msg.tabs?.length) {
    parts.push(`The user picked these open browser tabs for the question (${msg.tabs.length}). Refer to them by their titles.`);
    parts.push(...msg.tabs.map(pageText));
    if (msg.tabsFailed) parts.push(`(Picked tabs that could not be read: ${msg.tabsFailed}. Say that they are missing.)`);
  }
  const video = onlyVideo(pagesOf(msg));
  if (video?.timed && full.has(video)) parts.push(TIMES_RULE);
  if (msg.instruction) parts.push(msg.instruction);
  parts.push(msg.content);
  return parts.join('\n\n');
}

/** Builds neutral API messages for the conversation before message index `upto`, for one model. */
function apiMessages(upto, provider, model, nonce) {
  const msgs = state.conv.messages.slice(0, upto);
  // Send each page's full text only once (at its latest occurrence).
  const seen = new Set();
  const full = new Set();
  for (const page of msgs.flatMap(pagesOf).reverse()) {
    if (page.kind === 'selection' || seen.has(page.url)) continue;
    seen.add(page.url);
    full.add(page);
  }
  // Models tend to answer in the language of the question (e.g. an English button prompt),
  // so the answer language is repeated right after the latest question.
  const lang = languageName(state.settings.language, 'en');
  return msgs.map((m, i) => {
    if (m.role === 'user') {
      // Text files go inside the untrusted wrapper (userText); only images and PDFs stay attachments.
      const media = (m.attachments || []).filter((a) => a.kind !== 'text');
      let text = userText(m, full, nonce);
      if (lang && i === msgs.length - 1) text += `\n\n(Answer in ${lang}.)`;
      return { role: 'user', text, attachments: media };
    }
    const own = m.responses.find((r) => r.provider === provider && r.model === model && r.content);
    const r = own || m.responses[m.active] || m.responses.find((x) => x.content);
    return { role: 'assistant', text: r?.content || '(no answer)' };
  });
}

/** The cheapest OpenRouter model among the favourites reads the search results. */
function digestModel() {
  const favs = state.settings.favoriteModels.filter((f) => f.provider === 'openrouter');
  const price = (f) => state.modelInfo[modelKey(f.provider, f.model)]?.input ?? Infinity;
  return favs.sort((a, b) => price(a) - price(b))[0]?.model || 'openrouter/auto';
}

/** Searches through OpenRouter and appends the results to the last user message as data. */
async function addWebDigest(messages, question, keys, nonce, r, msg, signal) {
  if (!keys.openrouter) {
    r.searchNote = t('Web search for this model needs an OpenRouter API key.');
    return;
  }
  r.searchNote = t('Searching the web…');
  scheduleRender(msg);
  try {
    const { text, sources, cost } = await webDigest({
      question,
      engine: searchEngineOf(state.settings),
      model: digestModel(),
      apiKey: keys.openrouter,
      settings: state.settings,
      signal,
    });
    r.sources.push(...sources);
    r.searchCost = cost;
    const last = messages[messages.length - 1];
    last.text += `\n\n${wrapUntrusted(nonce, 'web search results', text)}`;
    r.searchNote = null;
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    r.searchNote = t('Web search failed: {error}', { error: err.message });
  }
  scheduleRender(msg);
}

// ---------------------------------------------------------------- sending

async function runResponse(msg, r, index) {
  const ctrl = new AbortController();
  state.running.set(r.id, ctrl);
  r.status = 'streaming';
  r.content = '';
  r.reasoning = '';
  r.sources = [];
  r.searchNote = null;
  r.searchCost = 0;
  r.thinkMs = 0;
  r.thinkOpen = false;
  r.error = null;
  r.usage = null;
  r.reading = null;
  if (r.audio) deleteAnswerAudio(state.conv.id, r.id, r.audio).catch((err) => console.warn('Margo: old audio was not deleted', err));
  r.audio = null;
  updateSendButton();
  scheduleRender(msg);
  const usage = { input: 0, output: 0 };
  const billed = () => (r.searchCost ? { ...usage, extraCost: r.searchCost } : usage);
  try {
    const keys = (await getKeys()) || {};
    const nonce = newNonce(); // new for every request, so page text cannot guess the closing tag
    const messages = apiMessages(index, r.provider, r.model, nonce);
    const question = state.conv.messages[index - 1]?.content;
    const searchNow = !!msg.webSearch && asksForSearch(question);
    // OpenRouter models search through OpenRouter itself. Other models use their own search, or,
    // when they have none (or the settings say "always"), Margo searches first and adds the results.
    const ownSearch = hasOwnSearch(r.provider, r.model) && state.settings.searchMode !== 'always';
    let webSearch = !!msg.webSearch && (r.provider === 'openrouter' || ownSearch);
    if (msg.webSearch && r.provider !== 'openrouter' && !ownSearch && searchNow) {
      webSearch = false;
      await addWebDigest(messages, question, keys, nonce, r, msg, ctrl.signal);
    }
    const started = Date.now();
    await streamChat({
      usage,
      provider: r.provider,
      model: r.model,
      system: systemPrompt(nonce, state.conv.messages.slice(0, index)),
      messages,
      apiKey: keys[r.provider],
      settings: state.settings,
      signal: ctrl.signal,
      reasoning: !!msg.reasoning,
      webSearch,
      searchNow,
      onSource: (src) => {
        if (!r.sources.some((x) => x.url === src.url)) {
          r.sources.push(src);
          scheduleRender(msg);
        }
      },
      onDelta: (t) => {
        if (!r.content && msg.reasoning) r.thinkMs = Date.now() - started;
        r.content += t;
        scheduleRender(msg);
      },
      onReasoning: (t) => {
        r.reasoning += t;
        scheduleRender(msg);
      },
    });
    r.usage = billed();
    if (usage.cost == null && !findModel(state.modelInfo, r.provider, usage.model || r.model)) {
      // No price list of this provider on this computer yet.
      await listModels(r.provider, keys[r.provider], state.settings).then(loadModelInfo).catch(() => {});
    }
    r.status = 'done';
    // Not while the user is dictating: the microphone would pick the voice up.
    const dictating = state.recognition || state.transcribing;
    if (state.settings.autoSpeak && !dictating && r.content && msg.responses[msg.active] === r) speak(r.id, withoutMarkers(r.content));
  } catch (err) {
    r.status = 'error';
    if (r.content || usage.cost != null) r.usage = billed();
    r.error = err.name === 'AbortError' ? t('Stopped.') : err.message;
  } finally {
    state.running.delete(r.id);
    scheduleRender(msg);
    updateSendButton();
    renderModelHint();
    await recordAnswer(state.modelInfo, r).catch((err) => console.warn('Margo: the price was not recorded', err));
    await saveConversation(state.conv);
    runQueuedSelection();
  }
}

/**
 * `quote` is the text selected on a page for a selection menu action. Such an action sends only that
 * text: the whole page only with `forceContext`, and never the files or the quote prepared for the next question.
 * `pageOnly` is a question about the open page even when other tabs are picked for the next one.
 * `model` is the button's own model; without it the one selected in the panel answers.
 */
async function send(text, { label = null, forceContext = false, quote = null, model = null, pageOnly = false } = {}) {
  text = text.trim();
  const quoteOnly = !!quote;
  if (!quoteOnly && !label && state.quote) {
    quote = state.quote;
    forceContext ||= quote.forceContext;
    model = quote.model;
  }
  model = ownModel(model);
  const attachments = quoteOnly ? [] : state.attachments;
  const picked = quoteOnly || pageOnly ? [] : state.tabs;
  if ((!text && !attachments.length) || state.running.size || state.readingTabs) return;
  if (!label && $('input').value.trim() === text) {
    // The question is what the field shows now; dictation must not change the field any more.
    clearTimeout(state.dictationSendTimer);
    state.lastDictation?.discard();
    if (state.recognition) state.recognition.stop();
  }
  if (!model && otherModelAnswer()) {
    // Ask first which model should answer; the question is sent after the choice.
    state.pendingSend = [text, { label, forceContext, quote: quoteOnly ? quote : null, pageOnly }];
    renderModelHint();
    return;
  }
  const answering = model || state.settings.selectedModels[0];
  if (!text) text = t('Look at the attached files.');
  if (state.recognition) state.recognition.stop();
  if (!(await refreshLockState(model))) {
    $('unlock-password').focus();
    return;
  }

  let context = null;
  const notes = [];
  const reading = {
    maxChars: state.settings.maxContextChars,
    language: state.settings.language === 'auto' ? 'en' : state.settings.language,
  };
  // Picked tabs replace the open page, unless the button of a selected text asks for its page.
  const wantsPage = picked.length ? quote?.forceContext : forceContext || (!quoteOnly && state.settings.pageContext);
  if (wantsPage) {
    try {
      const ctx = await getPageContext(reading);
      context = { kind: ctx.kind, title: ctx.title, url: ctx.url, text: ctx.text, selection: ctx.selection };
      if (ctx.kind === 'youtube') Object.assign(context, { duration: ctx.duration, timed: ctx.timed });
      if (ctx.note) notes.push(ctx.note);
    } catch (err) {
      notes.push(t('Could not read the page content: {error}', { error: err.message }));
    }
  }
  if (quote) {
    // The whole page stays in the question only when it is the page the text was selected on.
    if (!context || !sameUrl(context.url, quote.url)) {
      context = { kind: 'selection', title: quote.title, url: quote.url, text: quote.around };
      notes.length = 0;
    }
    context.selection = quote.text;
    context.quoted = true;
  }
  let tabs = null;
  if (picked.length) {
    const conv = state.conv;
    state.readingTabs = true;
    $('tab-chips').classList.add('tab-chips-reading');
    toast(t('Reading the tabs…'), 60000);
    try {
      tabs = await readTabs(picked, reading);
    } finally {
      state.readingTabs = false;
      $('tab-chips').classList.remove('tab-chips-reading');
      $('toast').classList.add('hidden');
    }
    const otherChat = state.conv !== conv; // opened in the meantime
    if (otherChat || !tabs.pages.length) {
      if (!otherChat) toast([t('None of the picked tabs could be read.'), ...tabs.notes].join('\n'), 8000);
      runQueuedSelection();
      return;
    }
    notes.push(...tabs.notes);
  }
  const shared = [context, ...(tabs?.pages || [])].filter(Boolean);
  const untrusted = [...shared.flatMap((p) => [p.title, p.text]), context?.selection, ...attachments.filter((a) => a.kind === 'text').map((a) => a.data)];
  if (untrusted.some(looksLikeInjection)) {
    notes.push(t('⚠ The page or file contains text that tries to give instructions to AI. Margo passes it to the model as data only, but check the answer carefully.'));
  }
    if (attachments.some((a) => a.kind === 'pdf')) {
    if (!PDF_PROVIDERS.has(answering.provider)) {
      notes.push(t('PDF files cannot be sent to {names}; they are skipped there.', { names: PROVIDERS[answering.provider].name }));
    }
  }

  const userMsg = { id: newId('m'), role: 'user', content: text, label, context, attachments };
  if (tabs) Object.assign(userMsg, { tabs: tabs.pages, tabsFailed: tabs.failed });
  if (quote?.instruction) userMsg.instruction = quote.instruction; // the button's own, sent with the user's question
  const asstMsg = {
    id: newId('m'),
    role: 'assistant',
    note: notes.join(' ') || null,
    reasoning: !!state.settings.reasoning,
    webSearch: state.settings.webSearch !== false,
    active: 0,
    responses: [{ id: newId('r'), provider: answering.provider, model: answering.model, content: '', status: 'streaming' }],
  };

  if (!state.conv.messages.length) {
    const about = quoteOnly ? quote.text : pagesOf(userMsg).map((p) => p.title).join(', ');
    const base = label ? `${label}${about ? `: ${about}` : ''}` : text;
    state.conv.title = base.replace(/\s+/g, ' ').slice(0, 80);
  }
  state.conv.messages.push(userMsg, asstMsg);
  if (!quoteOnly) {
    state.attachments = [];
    renderAttachments();
    if (picked.length) setTabs([]);
    if (!label) setQuote(null);
  }
  appendMessages(userMsg, asstMsg);
  startFollowing(userMsg);
  // A question written on the page leaves a text prepared in the panel alone.
  if (!label && $('input').value.trim() === text) $('input').value = '';
  autoGrow();
  await saveConversation(state.conv);

  const index = state.conv.messages.length - 1;
  await Promise.all(asstMsg.responses.map((r) => runResponse(asstMsg, r, index)));
}

/** Adds new messages without re-rendering the whole conversation. */
function appendMessages(...msgs) {
  const box = $('messages');
  box.querySelector('.empty')?.remove();
  box.append(...msgs.map(renderMessage));
}

/**
 * While a new answer is written, the panel follows the text until the question reaches the top;
 * from then on it stays put and the reader scrolls at their own pace.
 */
function startFollowing(userMsg) {
  state.followQuestion = userMsg.id;
  followAnswer();
}

function followAnswer() {
  if (!state.followQuestion) return;
  const box = $('messages');
  const q = document.getElementById(`m-${state.followQuestion}`);
  if (!q) {
    state.followQuestion = null;
    return;
  }
  const questionAtTop = q.offsetTop - box.offsetTop - 8;
  const bottom = box.scrollHeight - box.clientHeight;
  box.scrollTop = Math.min(bottom, questionAtTop);
  if (bottom >= questionAtTop) state.followQuestion = null;
}

async function compareWith(msg, entry) {
  if (state.running.size) return;
  const index = state.conv.messages.indexOf(msg);
  if (index < 0) return;
  let r = msg.responses.find((x) => x.provider === entry.provider && x.model === entry.model);
  if (!r) {
    r = { id: newId('r'), provider: entry.provider, model: entry.model, content: '', status: 'streaming' };
    msg.responses.push(r);
  }
  msg.active = msg.responses.indexOf(r);
  scheduleRender(msg);
  await runResponse(msg, r, index);
}

async function regenerate(msg, r) {
  if (state.running.size) return;
  const index = state.conv.messages.indexOf(msg);
  if (index < 0) return;
  await runResponse(msg, r, index);
}

function updateSendButton() {
  const btn = $('btn-send');
  const busy = state.running.size > 0;
  const hasInput = $('input').value.trim().length > 0 || state.attachments.length > 0;
  // "Keep the text" mode: the microphone stays a microphone and a separate send button slides in.
  const separate = !state.settings?.dictationAutoSend;
  const mode = busy
    ? 'stop'
    : state.transcribing
      ? 'transcribing'
      : state.recognition
        ? 'listening'
        : hasInput && !separate
          ? 'send'
          : 'mic';
  const extra = $('btn-send-text');
  const showExtra = separate && hasInput && !busy && !state.transcribing;
  extra.classList.toggle('show', showExtra);
  extra.tabIndex = showExtra ? 0 : -1;
  btn.className = `send-btn ${mode}`;
  $('ico-mic').classList.toggle('hidden', mode !== 'mic' && mode !== 'listening' && mode !== 'transcribing');
  $('ico-send').classList.toggle('hidden', mode !== 'send');
  $('ico-stop').classList.toggle('hidden', mode !== 'stop');
  btn.title = {
    stop: t('Stop'),
    send: t('Send (Enter)'),
    listening: t('Stop dictation'),
    mic: t('Dictate by voice'),
    transcribing: t('Transcribing…'),
  }[mode];
}

function onSendClick() {
  if (state.transcribing) return;
  if (state.running.size) {
    for (const c of state.running.values()) c.abort();
  } else if (state.recognition) {
    endDictation();
  } else if (!state.settings.dictationAutoSend || !($('input').value.trim() || state.attachments.length)) {
    toggleDictation();
  } else {
    send($('input').value);
  }
}

/** Stops dictation (button or silence) and, if set, sends the text. */
function endDictation() {
  if (!state.recognition) return;
  toggleDictation(); // stops it
  // Browser dictation: let the last words arrive. (AI dictation sends after its transcription.)
  const browser = (state.settings.sttEngine || 'browser') === 'browser';
  if (state.settings.dictationAutoSend && browser) state.dictationSendTimer = setTimeout(sendIfText, 300);
}

/** Milliseconds of silence after which dictation stops by itself (0 = never). */
const silenceLimit = () => Math.max(0, Number(state.settings.dictationSilence ?? 8)) * 1000;

function sendIfText() {
  if (!state.running.size && ($('input').value.trim() || state.attachments.length)) send($('input').value);
}

// ---------------------------------------------------------------- history

async function openHistory() {
  $('history').classList.remove('hidden');
  $('history-search').value = '';
  renderSpending(); // a new day may have begun
  await renderHistory();
  $('history-search').focus();
  await syncHistoryFolder();
}

/** Brings in chats from the history folder. After a browser restart the folder needs one click to allow it again. */
async function syncHistoryFolder() {
  const folder = await getFolder();
  const access = folder ? await folderAccess(folder) : 'denied';
  $('history-folder-allow').classList.toggle('hidden', access !== 'prompt');
  let result = null;
  if (access === 'granted') {
    result = await syncHistory().catch((err) => {
      console.warn('Margo: the history folder was not synced', err);
      return null;
    });
  }
  state.folderLocked = result?.locked || null;
  $('history-folder-unlock').classList.toggle('hidden', !state.folderLocked);
  if (!result?.synced) return;
  await refreshOpenConversation();
  if (!$('history').classList.contains('hidden')) await renderHistory();
}

/** The open chat may have been continued on another computer: show that version, so the next save keeps it. */
async function refreshOpenConversation() {
  if (state.running.size) return;
  const open = state.conv;
  const stored = await getConversation(open.id);
  if (stored && stored.updated > open.updated && state.conv === open && !state.running.size) {
    state.conv = stored;
    renderConversation();
  }
}

async function renderHistory() {
  const q = $('history-search').value.trim().toLowerCase();
  const list = $('history-list');
  list.textContent = '';
  const convs = (await listConversations()).filter((c) => {
    if (!q) return true;
    if (c.title.toLowerCase().includes(q)) return true;
    return c.messages.some((m) =>
      m.role === 'user'
        ? m.content.toLowerCase().includes(q)
        : m.responses.some((r) => r.content.toLowerCase().includes(q)),
    );
  });
  if (!convs.length) {
    list.append(el('li', { class: 'h-empty' }, q ? t('Nothing found.') : t('History is empty.')));
    return;
  }
  for (const c of convs) {
    list.append(
      el(
        'li',
        {
          class: c.id === state.conv.id ? 'current' : '',
          onclick: async () => {
            const conv = await getConversation(c.id);
            if (conv) {
              state.conv = conv;
              renderConversation();
            }
            $('history').classList.add('hidden');
          },
        },
        el(
          'div',
          { class: 'h-text' },
          el('div', { class: 'h-title' }, c.title),
          el('div', { class: 'h-date' }, new Date(c.updated).toLocaleString(locale())),
        ),
        el(
          'button',
          {
            class: 'icon',
            title: t('Delete'),
            onclick: async (e) => {
              e.stopPropagation();
              await deleteConversation(c.id);
              if (c.id === state.conv.id) {
                state.conv = newConversation();
                renderConversation();
              }
              renderHistory();
            },
          },
          '🗑',
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- input

function autoGrow() {
  const t = $('input');
  t.style.height = 'auto';
  t.style.height = `${Math.min(Math.max(t.scrollHeight, 66), 240)}px`;
  updateSendButton();
}

function initDragAndDrop() {
  let depth = 0;
  const overlay = $('drop-overlay');
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    depth++;
    overlay.classList.remove('hidden');
  });
  document.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) overlay.classList.add('hidden');
  });
  document.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  document.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    overlay.classList.add('hidden');
    addFiles(e.dataTransfer.files);
  });
}

// ---------------------------------------------------------------- init

async function init() {
  state.settings = await getSettings();
  setLang(state.settings.uiLanguage);
  configureProviders(state.settings);
  applyI18n();
  if (state.settings.selectedModels.length > 1) {
    state.settings = await saveSettings({ selectedModels: state.settings.selectedModels.slice(0, 1) });
  }
  await loadModelInfo();
  applyFontSize();
  state.conv = newConversation();

  renderModelPill(); // also renders the reasoning and context toggles
  renderQuickButtons();
  renderConversation();
  updateSendButton();

  $('btn-new').addEventListener('click', () => {
    if (state.running.size) return;
    state.conv = newConversation();
    setQuote(null);
    renderConversation();
    $('input').focus();
  });
  $('btn-settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('btn-history').addEventListener('click', openHistory);
  $('history-close').addEventListener('click', () => $('history').classList.add('hidden'));
  $('history-spending').addEventListener('click', openSpending);
  $('history-folder-allow').addEventListener('click', async () => {
    await folderAccess(await getFolder(), true);
    await syncHistoryFolder();
  });
  $('history-folder-unlock').addEventListener('click', async () => {
    // Only the vault can be unlocked here; the password of the folder is entered in the settings.
    if (state.folderLocked !== 'locked') {
      chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html#history') });
      return;
    }
    $('history').classList.add('hidden');
    state.lockedByHand = true;
    await refreshLockState();
    $('unlock-password').focus();
  });
  let searchTimer = 0;
  $('history-search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderHistory, 150);
  });
  $('btn-model').addEventListener('click', () => openPicker('select'));

  $('btn-tabs').addEventListener('click', () => openTabPicker($('btn-tabs')));
  $('picker-done').addEventListener('click', closePicker);
  $('picker-folder').addEventListener('click', () => {
    closePicker();
    chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html#saved-answers') });
  });
  $('btn-context').addEventListener('click', async () => {
    if (state.tabs.length) {
      openTabPicker($('btn-context'));
      return;
    }
    state.settings = await saveSettings({ pageContext: !state.settings.pageContext });
    renderContextToggle();
  });
  $('btn-reason').addEventListener('click', async () => {
    state.settings = await saveSettings({ reasoning: !state.settings.reasoning });
    renderToggles();
  });
  $('btn-autospeak').addEventListener('click', async () => {
    state.settings = await saveSettings({ autoSpeak: !state.settings.autoSpeak });
    if (!state.settings.autoSpeak) stopSpeaking();
    renderToggles();
  });

  onTimeClick($('messages'), (videoId, seconds) =>
    jumpToTime(videoId, seconds).catch((err) => toast(t('Could not jump in the video: {error}', { error: err.message }))),
  );

  $('btn-attach').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  });
  initDragAndDrop();

  $('unlock-btn').addEventListener('click', doUnlock);
  $('unlock-passkey-btn').addEventListener('click', doPasskeyUnlock);
  $('lock-btn').addEventListener('click', async () => {
    state.lockedByHand = true;
    await lock();
    await refreshLockState();
    $('unlock-password').focus();
  });
  $('unlock-password').addEventListener('keydown', (e) => e.key === 'Enter' && doUnlock());

  window.addEventListener('resize', () => !$('picker').classList.contains('hidden') && placePicker());
  $('picker').addEventListener('click', (e) => e.target === $('picker') && closePicker());
  $('picker-manage').addEventListener('click', () => {
    closePicker();
    chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html#models') });
  });

  const input = $('input');
  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send(input.value);
    }
  });
  input.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  });
  $('inputbox').addEventListener('click', (e) => {
    if (e.target === $('inputbox')) input.focus();
  });
  $('btn-send').addEventListener('click', onSendClick);
  $('btn-send-text').addEventListener('click', sendIfText);
  // Scrolling by hand stops following the answer.
  for (const ev of ['wheel', 'touchstart']) {
    $('messages').addEventListener(ev, () => (state.followQuestion = null), { passive: true });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePicker();
      $('history').classList.add('hidden');
    }
  });

  // Tabs fire many title/url updates; re-render at most once per frame.
  let tabFrame = 0;
  const onTabChange = () => {
    cancelAnimationFrame(tabFrame);
    tabFrame = requestAnimationFrame(() => {
      renderContextToggle();
      renderQuickButtons();
    });
  };
  chrome.tabs.onActivated.addListener(onTabChange);
  chrome.tabs.onRemoved.addListener((id) => {
    if (!state.readingTabs && state.tabs.some((x) => x.id === id)) setTabs(state.tabs.filter((x) => x.id !== id));
  });
  chrome.tabs.onUpdated.addListener((id, info, tab) => {
    if ((info.title || info.url) && state.tabs.some((x) => x.id === id)) {
      setTabs(state.tabs.map((x) => (x.id === id ? { id, title: tab.title || x.title, url: tab.url || x.url } : x)));
    }
    if (tab.active && (info.title || info.url)) onTabChange();
  });
  chrome.windows?.onFocusChanged?.addListener(onTabChange);

  onSettingsChanged(async () => {
    state.settings = await getSettings();
    configureProviders(state.settings);
    if (state.settings.uiLanguage !== getLang()) {
      setLang(state.settings.uiLanguage);
      applyI18n();
      setQuote(state.quote);
      setTabs(state.tabs);
      renderConversation(false);
      updateSendButton();
    }
    await loadModelInfo();
    applyFontSize();
    renderModelPill();
    renderQuickButtons();
    renderSpending();
    refreshLockState();
  });
  const showSpending = (data) => {
    state.spending = data;
    renderSpending();
  };
  onSpendingChanged(showSpending);
  loadSpending().then(showSpending);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.vault) refreshLockState();
    if (area === 'session' && changes.vaultKey) {
      refreshLockState().then((ok) => {
        if (!ok) return;
        runQueuedSelection();
        runQueuedShortcut();
      });
      if (changes.vaultKey.newValue && state.folderLocked) syncHistoryFolder();
    }
  });

  // Warm the model cache so the pill can show names and prices.
  if (!state.modelInfo[modelKey('openrouter', 'openrouter/auto')]) {
    listModels('openrouter', null, state.settings)
      .then(loadModelInfo)
      .then(renderModelPill)
      .catch(() => {});
  }

  dropShortTerm().catch(() => {});

  // Load Windows voices for read-aloud.
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();

  chrome.windows.getCurrent().then((win) => onPanelRequest(win.id, (request) => ('shortcut' in request ? runShortcut(request) : runSelection(request))));

  // Locked keys: start in the password field; after a successful unlock doUnlock() focuses the input.
  // With Windows Hello / Touch ID turned on, ask for it right away.
  if (await refreshLockState()) input.focus();
  else {
    $('unlock-password').focus();
    if (!$('unlock-passkey-btn').classList.contains('hidden')) doPasskeyUnlock();
  }
}

init();
