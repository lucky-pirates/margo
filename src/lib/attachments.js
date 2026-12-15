// Turns dropped, pasted or picked files into message attachments.
// Attachment: {kind: 'image'|'pdf'|'text', name, mime, data}
//   image/pdf -> data: URL, text -> file contents
import { t } from './i18n.js';

const MAX_IMAGE_SIDE = 2000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_TEXT_CHARS = 300000;

const TEXT_EXT =
  /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|scss|js|mjs|cjs|ts|tsx|jsx|py|rb|php|java|kt|c|h|cpp|hpp|cs|go|rs|swift|sh|bat|ps1|sql|yaml|yml|toml|ini|cfg|conf|log|srt|vtt|tex|r|lua|pl|vue|svelte)$/i;

const readAs = (file, how) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    if (how === 'text') r.readAsText(file);
    else r.readAsDataURL(file);
  });

async function shrinkImage(file) {
  const dataUrl = await readAs(file, 'dataurl');
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error(t('the image cannot be loaded')));
    i.src = dataUrl;
  });
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
  const okType = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  if (scale === 1 && okType && file.size < 3 * 1024 * 1024) return { data: dataUrl, mime: file.type };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return { data: canvas.toDataURL(mime, 0.88), mime };
}

export async function readFiles(files) {
  const attachments = [];
  const errors = [];
  for (const file of files) {
    const name = file.name || (file.type.startsWith('image/') ? t('image.png') : t('file'));
    try {
      if (file.type.startsWith('image/')) {
        const { data, mime } = await shrinkImage(file);
        attachments.push({ kind: 'image', name, mime, data });
      } else if (file.type === 'application/pdf' || /\.pdf$/i.test(name)) {
        if (file.size > MAX_PDF_BYTES) throw new Error(t('the PDF is larger than 20 MB'));
        attachments.push({ kind: 'pdf', name, mime: 'application/pdf', data: await readAs(file, 'dataurl') });
      } else if (file.type.startsWith('text/') || /json|xml|javascript|yaml/.test(file.type) || TEXT_EXT.test(name)) {
        let text = await readAs(file, 'text');
        if (text.length > MAX_TEXT_CHARS) text = text.slice(0, MAX_TEXT_CHARS) + '\n…(truncated)';
        attachments.push({ kind: 'text', name, mime: file.type || 'text/plain', data: text });
      } else {
        throw new Error(t('this file type is not supported yet (supported: images, PDF, text files)'));
      }
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }
  return { attachments, errors };
}
