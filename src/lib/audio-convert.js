// Some voices cannot send MP3, only WAV or PCM (samples without any header). PCM gets a WAV header, so that
// the browser can play it, and everything that is kept or saved becomes MP3, which is about six times smaller.
import { isMp3 } from './mp3.js';

const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

const ascii = (view, at) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
const isWav = (view) => view.byteLength >= 44 && ascii(view, 0) === 'RIFF' && ascii(view, 8) === 'WAVE';

/** 16-bit little-endian samples as a WAV Blob. */
function wavFromPcm(bytes, rate, channels) {
  const frame = channels * 2;
  const size = bytes.byteLength - (bytes.byteLength % frame);
  const head = new DataView(new ArrayBuffer(44));
  const text = (at, s) => [...s].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  head.setUint32(4, 36 + size, true);
  text(8, 'WAVEfmt ');
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true); // PCM
  head.setUint16(22, channels, true);
  head.setUint32(24, rate, true);
  head.setUint32(28, rate * frame, true);
  head.setUint16(32, frame, true);
  head.setUint16(34, 16, true);
  text(36, 'data');
  head.setUint32(40, size, true);
  return new Blob([head, bytes.slice(0, size)], { type: 'audio/wav' });
}

/**
 * The received audio in a form the browser plays. `type` is the Content-Type, for PCM with its parameters:
 * "audio/pcm;rate=24000;channels=1"; `format` is what was asked for. Servers do not always send that.
 */
export async function playable(blob, type, format) {
  const bytes = await blob.arrayBuffer();
  if (isWav(new DataView(bytes))) return new Blob([bytes], { type: 'audio/wav' });
  const declared = /\b(pcm|l16)\b/i.test(type || '');
  if (!declared && (format !== 'pcm' || isMp3(new Uint8Array(bytes)))) return blob;
  const param = (name, otherwise) => Number(type?.match(new RegExp(`${name}\\s*=\\s*"?(\\d+)`, 'i'))?.[1]) || otherwise;
  return wavFromPcm(bytes, param('rate', 24000), param('channels', 1));
}

function encode(samples, rate) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mp3-worker.js', import.meta.url), { type: 'module' });
    const done = (fn) => (e) => {
      worker.terminate();
      fn(e);
    };
    worker.onmessage = done((e) => resolve(e.data));
    worker.onerror = done((e) => reject(new Error(e.message || 'The MP3 encoder failed.')));
    worker.postMessage({ samples, rate, kbps: rate > 24000 ? 96 : 64 }, [samples.buffer]);
  });
}

/** Any audio the browser can decode as a mono MP3 Blob; MP3 is returned as it is. */
export async function toMp3(blob) {
  const bytes = await blob.arrayBuffer();
  if (isMp3(new Uint8Array(bytes))) return blob;
  const view = new DataView(bytes);
  const own = isWav(view) ? view.getUint32(24, true) : 48000;
  const rate = MP3_RATES.find((r) => r >= own) || 48000;
  const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const samples = new Int16Array(audio.length);
  for (let i = 0; i < samples.length; i++) {
    let sum = 0;
    for (const c of channels) sum += c[i];
    samples[i] = Math.max(-1, Math.min(1, sum / channels.length)) * 32767;
  }
  return encode(samples, rate);
}
