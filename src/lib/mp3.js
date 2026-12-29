// Joins MP3 files of the same voice into one. MP3 is a row of independent frames, so they can simply follow
// each other; only the tags and the info frame of each file (it holds the length of that file) must go.

const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], // MPEG 1, layer III
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], // MPEG 2 and 2.5, layer III
};
const RATES = [44100, 48000, 32000];

const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));

/** Where the audio starts, after an ID3v2 tag. */
function audioStart(b) {
  if (ascii(b, 0, 3) !== 'ID3') return 0;
  const size = (b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9];
  return 10 + size + (b[5] & 0x10 ? 10 : 0);
}

/** { size, info } of the layer III frame at this place, or null when there is none. */
function frameAt(b, at) {
  if (b[at] !== 0xff || (b[at + 1] & 0xe6) !== 0xe2) return null;
  const version = (b[at + 1] >> 3) & 3; // 3 = MPEG 1, 2 = MPEG 2, 0 = MPEG 2.5
  const bitrate = BITRATES[version === 3 ? 1 : 2][b[at + 2] >> 4];
  const rate = RATES[(b[at + 2] >> 2) & 3] / { 3: 1, 2: 2, 0: 4 }[version];
  if (!bitrate || !rate) return null;
  const size = Math.floor(((version === 3 ? 144 : 72) * bitrate * 1000) / rate) + ((b[at + 2] >> 1) & 1);
  const mono = b[at + 3] >> 6 === 3;
  const side = version === 3 ? (mono ? 17 : 32) : mono ? 9 : 17;
  const info = ['Xing', 'Info'].includes(ascii(b, at + 4 + side, 4)) || ascii(b, at + 36, 4) === 'VBRI';
  return { size, info };
}

export const isMp3 = (b) => !!frameAt(b, audioStart(b));

/** One MP3 Blob from several, or null when some of them is not MP3. */
export async function joinMp3(blobs) {
  const files = await Promise.all(blobs.map(async (x) => new Uint8Array(await x.arrayBuffer())));
  if (!files.every(isMp3)) return null;
  if (files.length === 1) return new Blob(files, { type: 'audio/mpeg' });
  const parts = files.map((b) => {
    let start = audioStart(b);
    const first = frameAt(b, start);
    if (first.info) start += first.size;
    const end = ascii(b, b.length - 128, 3) === 'TAG' ? b.length - 128 : b.length;
    return b.subarray(start, end);
  });
  return new Blob(parts, { type: 'audio/mpeg' });
}
