// Dictation and reading aloud through an AI provider instead of the browser.
//   Dictation (speech to text): OpenAI or the custom OpenAI-compatible API (/audio/transcriptions).
//   Reading aloud (text to speech): Azure Speech, OpenAI (/audio/speech) or the custom API.
import { t } from './i18n.js';
import { PROVIDERS, baseUrlFor, bearer } from './providers.js';

export const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'];

/** Base URL and key check for the OpenAI-compatible engines ('openai' or 'custom'). */
function openAiBase(engine, settings, apiKey) {
  if (engine === 'openai' && !apiKey) throw new Error(t('Missing API key for {name}. Enter it in the settings.', { name: 'OpenAI' }));
  return engine === 'openai' ? PROVIDERS.openai.baseUrl : baseUrlFor('custom', settings);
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
  const models = engine === 'openai' ? ['gpt-transcribe', 'gpt-4o-mini-transcribe', 'whisper-1'] : [settings.sttModel || 'whisper-1'];
  let res;
  for (const model of models) {
    const form = new FormData();
    form.append('file', blob, `dictation.${blob.type.includes('ogg') ? 'ogg' : 'webm'}`);
    form.append('model', model);
    if (language && language !== 'auto') form.append('language', language.slice(0, 2));
    res = await fetch(`${base}/audio/transcriptions`, {
      method: 'POST',
      headers: bearer(apiKey),
      body: form,
    });
    if (res.ok) break;
    if (res.status !== 400 && res.status !== 404) break; // only an unknown model is worth another try
  }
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
    model: engine === 'openai' ? 'gpt-4o-mini-tts' : settings.ttsModel || 'tts-1',
    voice: settings.ttsAiVoice || 'alloy',
    input: text,
    response_format: 'mp3',
    speed: rate,
  };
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
