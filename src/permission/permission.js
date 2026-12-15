import { getSettings } from '../lib/storage.js';
import { t, setLang, applyI18n } from '../lib/i18n.js';

const settings = await getSettings();
setLang(settings.uiLanguage);
applyI18n();

document.getElementById('ask').addEventListener('click', async () => {
  const result = document.getElementById('result');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    result.textContent = t('✓ The microphone is allowed. You can close this tab and click the microphone in the panel again.');
    setTimeout(() => window.close(), 2500);
  } catch (err) {
    result.textContent = t('Access denied ({error}). You can allow it in the site settings (lock icon in the address bar).', {
      error: err.name,
    });
  }
});
