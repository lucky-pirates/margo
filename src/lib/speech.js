// Dictation and reading aloud through an AI provider instead of the browser.
//   Dictation (speech to text): OpenRouter, OpenAI or the custom OpenAI-compatible API (/audio/transcriptions).
//   Reading aloud (text to speech): Azure Speech, OpenRouter, OpenAI (/audio/speech) or the custom API.
import { t } from './i18n.js';
import { playable, toMp3 } from './audio-convert.js';
import { joinMp3 } from './mp3.js';
import { PROVIDERS, baseUrlFor, bearer } from './providers.js';
import { readAudioFromFolder, removeAudioFromFolder, writeAudioToFolder } from './history-folder.js';
import { deleteClips, findClip, storeClip } from './speech-cache.js';
import { getConversation } from './storage.js';

export const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'];

/** AI providers that offer speech through the OpenAI-compatible /audio endpoints. */
export const SPEECH_PROVIDERS = ['openrouter', 'openai', 'custom'];

/** Models used when the user has not picked one. */
const DEFAULT_MODELS = {
  stt: { openrouter: 'openai/whisper-1', openai: 'gpt-4o-mini-transcribe', custom: 'whisper-1' },
  tts: { openrouter: 'openai/gpt-4o-mini-tts', openai: 'gpt-4o-mini-tts', custom: 'tts-1' },
};

export const defaultSpeechModel = (kind, engine) => DEFAULT_MODELS[kind][engine] || '';

/** Base URL and key check for the OpenAI-compatible engines. */
function openAiBase(engine, settings, apiKey) {
  if (engine !== 'custom' && !apiKey) {
    throw new Error(t('Missing API key for {name}. Enter it in the settings.', { name: PROVIDERS[engine]?.name || engine }));
  }
  return engine === 'custom' ? baseUrlFor('custom', settings) : PROVIDERS[engine].baseUrl;
}

/**
 * Speech models of a provider: [{ id, name, voices }]. kind = 'stt' (dictation) or 'tts' (reading aloud).
 * OpenRouter lists them in its own speech catalogs, other APIs only by model name.
 */
export async function listSpeechModels(kind, engine, apiKey, settings) {
  const base = openAiBase(engine, settings, apiKey);
  if (engine === 'openrouter') {
    const res = await fetch(`${base}/audio/${kind === 'stt' ? 'transcriptions' : 'speech'}/models`, { headers: bearer(apiKey) });
    if (!res.ok) throw await failure(res, 'OpenRouter');
    const { data = [] } = await res.json();
    return data
      .filter((m) => m?.id)
      .map((m) => {
        const modalities = [m, ...(m.endpoints || [])].flatMap((x) => [...(x?.input_modalities || []), ...(x?.output_modalities || [])]);
        return {
          id: m.id,
          name: m.name || m.id,
          voices: (m.output_modalities || []).flatMap((o) => o?.supported_parameters?.voice?.values || []),
          // BCP 47 tags the provider documents; empty when not described.
          languages: [...new Set(modalities.flatMap((o) => (Array.isArray(o?.languages) ? o.languages : [])))],
        };
      });
  }
  const res = await fetch(`${base}/models`, { headers: bearer(apiKey) });
  if (!res.ok) throw await failure(res, PROVIDERS[engine]?.name || engine);
  const { data = [] } = await res.json();
  const match = kind === 'stt' ? /transcri|whisper|stt/i : /tts|speech/i;
  return data
    .map((m) => m?.id)
    .filter((id) => id && match.test(id) && !(kind === 'tts' && /transcri/i.test(id)))
    .sort()
    .map((id) => ({ id, name: id, voices: engine === 'openai' ? OPENAI_VOICES : [], multilingual: engine === 'openai' }));
}

async function failure(res, label) {
  let msg = '';
  try {
    const j = await res.json();
    msg = j.error?.message || j.message || JSON.stringify(j);
  } catch {
    msg = res.statusText;
  }
  return new Error(`${label}: ${res.status} ${msg}`.slice(0, 400));
}

/** Speech to text. Returns the recognised text. */
export async function transcribe(blob, { engine, apiKey, settings, language }) {
  const base = openAiBase(engine, settings, apiKey);
  const form = new FormData();
  form.append('file', blob, `dictation.${blob.type.includes('ogg') ? 'ogg' : 'webm'}`);
  form.append('model', settings.sttModel || defaultSpeechModel('stt', engine));
  if (language && language !== 'auto') form.append('language', language.slice(0, 2));
  const res = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers: bearer(apiKey), body: form });
  if (!res.ok) throw await failure(res, t('Dictation'));
  const j = await res.json();
  return (j.text || '').trim();
}

/** Splits long text into pieces the speech APIs accept, at sentence ends where possible. */
export function splitForSpeech(text, max = 3000) {
  const parts = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf('. ', max);
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut < max / 2) cut = max;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

const escXml = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);

/** The Azure voice and its SSML around the text; `billed` is the part Azure charges for. */
function azureRequest(text, settings) {
  const voice = settings.azureVoice || 'sk-SK-ViktoriaNeural';
  const pct = Math.round(((settings.ttsRate || 1) - 1) * 100);
  const billed = `<prosody rate="${pct >= 0 ? '+' : ''}${pct}%">${escXml(text)}</prosody>`;
  const lang = voice.split('-').slice(0, 2).join('-');
  return { billed, ssml: `<speak version="1.0" xml:lang="${lang}"><voice name="${escXml(voice)}">${billed}</voice></speak>` };
}

/** The model that reads aloud, as it is named in the spending overview. */
export function readingModel(engine, settings) {
  if (engine === 'azure') {
    const kind = (settings.azureVoice || '').split(':')[1] || ''; // "en-US-Ava:DragonHDLatestNeural"
    return /hdflash/i.test(kind) ? 'Neural HD Flash' : /hd/i.test(kind) ? 'Neural HD' : 'Neural';
  }
  return settings.ttsModel || defaultSpeechModel('tts', engine);
}

/** "Azure Speech Neural", "gpt-4o-mini-tts · OpenAI", or only the model for OpenRouter. */
export function readingLabel(engine, model) {
  if (engine === 'azure') return `Azure Speech ${model}`;
  return engine === 'openrouter' ? model : `${model} · ${PROVIDERS[engine]?.name || engine}`;
}

// MP3 is wanted, but some voices refuse it with an error (for example Gemini at OpenRouter) and send only WAV or PCM.
const FORMATS = ['mp3', 'wav', 'pcm'];
const REFUSED = [400, 415, 422];
const ABOUT_FORMAT = /format|mp3|mpeg|wav|pcm/i;
const acceptedFormat = new Map(); // address and model -> the format that worked

/** Asks for speech in the first format the voice accepts: { res, format }. A refused request costs nothing. */
async function requestSpeech(base, body, { engine, apiKey }) {
  const voice = `${base} ${body.model}`;
  const known = acceptedFormat.get(voice);
  const formats = engine === 'openai' ? ['mp3'] : [...new Set([known || 'mp3', ...FORMATS])];
  const refusals = [];
  for (const format of formats) {
    const res = await fetch(`${base}/audio/speech`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...bearer(apiKey) },
      body: JSON.stringify({ ...body, response_format: format }),
    });
    if (res.ok) {
      acceptedFormat.set(voice, format);
      return { res, format };
    }
    const err = await failure(res, t('Reading aloud'));
    if (!REFUSED.includes(res.status)) throw err;
    refusals.push(err);
  }
  // Every format was refused, so the reason is another one: a wrong voice, a text that is too long…
  throw refusals.find((err) => !ABOUT_FORMAT.test(err.message)) || refusals[0];
}

/** Text to speech for one piece of text. Returns audio the browser plays and OpenRouter's id of the request: { blob, id }. */
async function synthesize(text, { engine, apiKey, settings }) {
  if (engine === 'azure') {
    const region = (settings.azureRegion || '').trim();
    if (!region || !apiKey) throw new Error(t('Enter the Azure Speech key and region in the settings.'));
    const res = await fetch(`https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': apiKey,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      },
      body: azureRequest(text, settings).ssml,
    });
    if (!res.ok) throw await failure(res, 'Azure Speech');
    return { blob: await res.blob() };
  }
  const base = openAiBase(engine, settings, apiKey);
  const body = {
    model: readingModel(engine, settings),
    input: text,
  };
  // Some voices refuse the parameter, so it is sent only when it changes something.
  if (settings.ttsRate && settings.ttsRate !== 1) body.speed = settings.ttsRate;
  if (settings.ttsAiVoice) body.voice = settings.ttsAiVoice;
  const { res, format } = await requestSpeech(base, body, { engine, apiKey });
  const blob = await playable(await res.blob(), res.headers.get('content-type'), format);
  return { blob, id: res.headers.get('x-generation-id') };
}

// ---------------------------------------------------------------- price of reading aloud

// List prices in $, checked on 2026-12-28. OpenAI and Azure do not say what a request cost.
const AZURE_PER_CHAR = { Neural: 15 / 1e6, 'Neural HD': 22 / 1e6 };
const OPENAI_PER_CHAR = { 'tts-1': 15 / 1e6, 'tts-1-hd': 30 / 1e6 };
const OPENAI_PER_MINUTE = { 'gpt-4o-mini-tts': 0.015 }; // OpenAI's own estimate; it bills audio tokens

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** What OpenRouter billed for a request, or null. The record appears a moment after the audio. */
async function openRouterBill(id, apiKey) {
  for (const ms of [500, 1500, 3000, 6000, 12000]) {
    await wait(ms);
    try {
      const res = await fetch(`${PROVIDERS.openrouter.baseUrl}/generation?id=${encodeURIComponent(id)}`, { headers: bearer(apiKey) });
      const { data } = res.ok ? await res.json() : {};
      // With the user's own provider key, that provider bills the rest.
      if (typeof data?.total_cost === 'number') return data.total_cost + ((data.is_byok && data.upstream_inference_cost) || 0);
    } catch {
      /* try again */
    }
  }
  return null;
}

/** OpenRouter's list price for a text, only for the models priced purely by its length. */
async function openRouterListPrice(text, model) {
  const res = await fetch(`${PROVIDERS.openrouter.baseUrl}/models?output_modalities=speech`);
  if (!res.ok) return null;
  const { pricing } = (await res.json()).data?.find((m) => m.id === model) || {};
  return pricing?.prompt != null && !Number(pricing.completion) ? Number(pricing.prompt) * [...text].length : null;
}

async function minutesOf(blob) {
  const audio = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await blob.arrayBuffer());
  return audio.duration / 60;
}

/** Price of one piece just read: { usd, estimated }; usd is null when it is not known. */
async function priceOf(text, blob, id, { engine, apiKey, settings }) {
  const model = readingModel(engine, settings);
  let usd = null;
  if (engine === 'openrouter') {
    const billed = id ? await openRouterBill(id, apiKey) : null;
    if (billed != null) return { usd: billed, estimated: false };
    usd = await openRouterListPrice(text, model);
  } else if (engine === 'azure') {
    // Azure counts Chinese characters twice.
    const { billed } = azureRequest(text, settings);
    const chars = [...billed].length + (billed.match(/\p{Script=Han}/gu) || []).length;
    if (AZURE_PER_CHAR[model]) usd = chars * AZURE_PER_CHAR[model];
  } else if (engine === 'openai') {
    const name = model.replace(/-\d{4}-\d{2}-\d{2}$/, '');
    if (OPENAI_PER_CHAR[name]) usd = [...text].length * OPENAI_PER_CHAR[name];
    else if (OPENAI_PER_MINUTE[name]) usd = (await minutesOf(blob)) * OPENAI_PER_MINUTE[name];
  }
  return { usd, estimated: usd != null };
}

// ---------------------------------------------------------------- audio, paid for once

const piecesOf = (text, engine) => splitForSpeech(text, engine === 'openai' ? 3800 : 3000);

/** The same text in the same voice has the same key. */
async function clipKey(text, { engine, settings }) {
  const voice = engine === 'azure' ? settings.azureVoice : settings.ttsAiVoice;
  const address = engine === 'custom' ? baseUrlFor('custom', settings) : '';
  const id = JSON.stringify([engine, address, readingModel(engine, settings), voice || '', settings.ttsRate || 1, text]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Keys of all pieces of a text; an answer remembers them, so its audio is found also after the voice was changed. */
export const audioKeys = (text, opts) => Promise.all(piecesOf(text, opts.engine).map((part) => clipKey(part, opts)));

/** Audio of one piece from this computer or from the history folder, or null. */
async function storedClip(key, chat) {
  const clip = await findClip(key).catch(() => null);
  if (clip || !chat) return clip;
  const blob = await readAudioFromFolder(chat, key).catch((err) => console.warn('Margo: the audio in the folder was not read', err));
  if (!blob) return null;
  await storeClip({ key, blob, chat }, true, true).catch(() => {});
  return { key, blob, chat, session: null };
}

/** Permanent audio needs a chat that still exists; everything else lasts until the browser is closed. */
async function keepClip(clip, settings) {
  const permanent = settings.audioKeep !== 'session' && !!clip.chat && !!(await getConversation(clip.chat));
  if (clip.session && !permanent) return;
  await storeClip(clip, permanent);
  if (permanent) await writeAudioToFolder(clip);
}

const running = new Map();

/**
 * Audio of one piece: the stored one, else a new one from the provider. A request is never cancelled, because
 * the provider bills it anyway. opts.onPaid({ usd, estimated }) is called for every new piece once its price is known.
 * Returns { blob, file }: the audio to play now, and a promise of the MP3 that is resolved when it is stored.
 */
async function clipOf(text, opts) {
  const key = await clipKey(text, opts);
  if (!running.has(key)) {
    const keep = (clip) => keepClip(clip, opts.settings).catch((err) => console.warn('Margo: the audio was not stored', err));
    const job = async () => {
      const stored = await storedClip(key, opts.chat);
      if (stored) {
        if (stored.session) keep(stored); // the setting may be "permanently" by now
        return { blob: stored.blob, file: Promise.resolve(stored.blob) };
      }
      const { blob, id } = await synthesize(text, opts);
      priceOf(text, blob, id, opts)
        .catch(() => ({ usd: null, estimated: false }))
        .then((price) => opts.onPaid?.(price))
        .catch((err) => console.warn('Margo: the price of reading was not recorded', err));
      if (!blob.size) throw new Error(t('The audio could not be played.'));
      const store = async () => {
        const mp3 = await toMp3(blob).catch((err) => {
          console.warn('Margo: the audio was not converted to MP3', err);
          return blob;
        });
        await keep({ key, blob: mp3, chat: opts.chat, answer: opts.answer });
        return mp3;
      };
      return { blob, file: store() };
    };
    const clip = job();
    running.set(key, clip);
    // Until it is stored, the same text must not be paid again.
    const forget = () => running.delete(key);
    clip.then(({ file }) => file).then(forget, forget);
  }
  return running.get(key);
}

/** True when all pieces are stored, so that nothing has to be paid. */
export async function isAudioStored(keys, chat) {
  for (const key of keys) if (!(await storedClip(key, chat))) return false;
  return true;
}

async function joined(clips) {
  // Version 1.2.0 stored audio as it came, so an older piece may still be WAV.
  const file = await Promise.all(clips.map(toMp3)).then(joinMp3).catch(() => null);
  if (!file) throw new Error(t('The audio could not be converted to MP3.'));
  return file;
}

/** Stored pieces as one MP3 Blob. */
export async function storedFile(keys, chat) {
  const clips = [];
  for (const key of keys) clips.push(await storedClip(key, chat));
  if (clips.includes(null)) throw new Error(t('The audio is no longer stored.'));
  return joined(clips.map((c) => c.blob));
}

/** The whole text as one MP3 Blob; what is not stored is created (and paid). */
export async function speechFile(text, opts) {
  const clips = [];
  for (const part of piecesOf(text, opts.engine)) clips.push(await (await clipOf(part, opts)).file);
  await opts.onComplete?.(await audioKeys(text, opts));
  return joined(clips);
}

/**
 * Plays text piece by piece. Returns a stop() function; onEnd runs when done, stopped or failed.
 * opts.onComplete(keys) is called when the audio of the whole text is stored.
 */
export function playSpeech(text, opts, onEnd, onError) {
  const audio = new Audio();
  let stopped = false;
  let stopWaiting = null;
  let url = null;
  const cleanup = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
  };
  (async () => {
    try {
      const parts = piecesOf(text, opts.engine);
      const files = [];
      let next = clipOf(parts[0], opts);
      for (let i = 0; i < parts.length && !stopped; i++) {
        const clip = await Promise.race([next, new Promise((resolve) => (stopWaiting = resolve))]);
        if (stopped) break;
        files.push(clip.file);
        if (i === parts.length - 1) {
          Promise.all(files)
            .then(() => audioKeys(text, opts))
            .then(opts.onComplete)
            .catch(() => {});
        }
        // Fetch the following piece while this one plays.
        if (i + 1 < parts.length) {
          next = clipOf(parts[i + 1], opts);
          next.catch(() => {}); // reported when its turn comes
        }
        cleanup();
        url = URL.createObjectURL(clip.blob);
        audio.src = url;
        try {
          await audio.play();
          await new Promise((resolve, reject) => {
            audio.onended = resolve;
            audio.onerror = () => reject(new Error(t('The audio could not be played.')));
            audio.onpause = () => stopped && resolve();
          });
        } catch (err) {
          // Broken audio must not come back from the store the next time.
          if (!stopped && audio.error) {
            const key = await clipKey(parts[i], opts);
            await clip.file; // it is stored only after the conversion
            await deleteClips([key]).catch(() => {});
            if (opts.chat) await removeAudioFromFolder([{ chat: opts.chat, key }]).catch(() => {});
          }
          throw err;
        }
      }
    } catch (err) {
      if (!stopped) onError?.(err);
    } finally {
      cleanup();
      onEnd?.();
    }
  })();
  return () => {
    stopped = true;
    stopWaiting?.();
    audio.pause();
  };
}

/**
 * Short language note for a model list: "(SK, EN, DE +12)" with the wanted language first,
 * "(many languages)" for OpenAI models, or nothing when the provider does not say.
 */
export function languageNote(model, wanted) {
  if (model.multilingual) return t('many languages');
  const codes = [...new Set((model.languages || []).map((l) => String(l).split('-')[0].toLowerCase()))];
  if (!codes.length) return '';
  const w = (wanted || '').slice(0, 2).toLowerCase();
  codes.sort((a, b) => (b === w) - (a === w));
  const shown = codes.slice(0, 4).map((c) => c.toUpperCase()).join(', ');
  return codes.length > 4 ? `${shown} +${codes.length - 4}` : shown;
}
