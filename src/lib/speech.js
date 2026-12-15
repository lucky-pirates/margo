// Dictation and reading aloud through an AI provider instead of the browser.
//   Dictation (speech to text): OpenRouter, OpenAI or the custom OpenAI-compatible API (/audio/transcriptions).
//   Reading aloud (text to speech): Azure Speech, OpenRouter, OpenAI (/audio/speech) or the custom API.
import { t } from './i18n.js';
import { PROVIDERS, baseUrlFor, bearer } from './providers.js';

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

/** Text to speech for one piece of text. Returns an audio Blob (mp3). */
export async function synthesize(text, { engine, apiKey, settings, signal }) {
  const rate = settings.ttsRate || 1;
  if (engine === 'azure') {
    const region = (settings.azureRegion || '').trim();
    if (!region || !apiKey) throw new Error(t('Enter the Azure Speech key and region in the settings.'));
    const voice = settings.azureVoice || 'sk-SK-ViktoriaNeural';
    const lang = voice.split('-').slice(0, 2).join('-');
    const pct = Math.round((rate - 1) * 100);
    const ssml = `<speak version="1.0" xml:lang="${lang}"><voice name="${escXml(voice)}"><prosody rate="${pct >= 0 ? '+' : ''}${pct}%">${escXml(text)}</prosody></voice></speak>`;
    const res = await fetch(`https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': apiKey,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      },
      body: ssml,
      signal,
    });
    if (!res.ok) throw await failure(res, 'Azure Speech');
    return res.blob();
  }
  const base = openAiBase(engine, settings, apiKey);
  const body = {
    model: settings.ttsModel || defaultSpeechModel('tts', engine),
    input: text,
    response_format: 'mp3',
    speed: rate,
  };
  if (settings.ttsAiVoice) body.voice = settings.ttsAiVoice;
  const res = await fetch(`${base}/audio/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...bearer(apiKey) },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await failure(res, t('Reading aloud'));
  return res.blob();
}

/** Plays text piece by piece. Returns a stop() function; onEnd runs when done, stopped or failed. */
export function playSpeech(text, opts, onEnd, onError) {
  const ctrl = new AbortController();
  const audio = new Audio();
  let stopped = false;
  let url = null;
  const cleanup = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
  };
  (async () => {
    try {
      const parts = splitForSpeech(text, opts.engine === 'openai' ? 3800 : 3000);
      let next = synthesize(parts[0], { ...opts, signal: ctrl.signal });
      for (let i = 0; i < parts.length && !stopped; i++) {
        const blob = await next;
        // Fetch the following piece while this one plays.
        if (i + 1 < parts.length) next = synthesize(parts[i + 1], { ...opts, signal: ctrl.signal });
        if (stopped) break;
        cleanup();
        url = URL.createObjectURL(blob);
        audio.src = url;
        await audio.play();
        await new Promise((resolve, reject) => {
          audio.onended = resolve;
          audio.onerror = () => reject(new Error(t('The audio could not be played.')));
          audio.onpause = () => stopped && resolve();
        });
      }
    } catch (err) {
      if (!stopped && err.name !== 'AbortError') onError?.(err);
    } finally {
      cleanup();
      onEnd?.();
    }
  })();
  return () => {
    stopped = true;
    ctrl.abort();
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
