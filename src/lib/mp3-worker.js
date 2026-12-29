// Encodes 16-bit mono samples to MP3 outside the page, so that the panel stays responsive.
import { Mp3Encoder } from '../vendor/lamejs/lamejs.js';

const BLOCK = 1152 * 20;

onmessage = ({ data: { samples, rate, kbps } }) => {
  const encoder = new Mp3Encoder(1, rate, kbps);
  const parts = [];
  for (let i = 0; i < samples.length; i += BLOCK) parts.push(encoder.encodeBuffer(samples.subarray(i, i + BLOCK)));
  parts.push(encoder.flush());
  postMessage(new Blob(parts, { type: 'audio/mpeg' }));
};
