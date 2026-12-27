// Reads the content of the active tab: page text, selected text, YouTube subtitles.
import { t } from './i18n.js';

// Runs inside the page (isolated world). Must be self-contained.
function extractPage(maxChars) {
  const selection = String(window.getSelection() || '').trim();
  const candidates = [
    document.querySelector('article'),
    document.querySelector('main'),
    document.querySelector('[role="main"]'),
  ].filter(Boolean);
  let text = '';
  for (const el of candidates) {
    const t = el.innerText || '';
    if (t.trim().length > 500) {
      text = t;
      break;
    }
  }
  if (!text) text = document.body ? document.body.innerText : '';
  text = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const description =
    document.querySelector('meta[name="description"]')?.content ||
    document.querySelector('meta[property="og:description"]')?.content ||
    '';
  return {
    title: document.title,
    url: location.href,
    description,
    selection,
    text: text.slice(0, maxChars),
    truncated: text.length > maxChars,
  };
}

// Runs in the page's MAIN world on youtube.com/watch. Must be self-contained.
async function extractYouTube(preferredLang) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const videoId = new URL(location.href).searchParams.get('v');
  const player = document.querySelector('#movie_player');
  let pr = null;
  try {
    pr = player && player.getPlayerResponse ? player.getPlayerResponse() : null;
  } catch {
    pr = null;
  }
  if (!pr || pr.videoDetails?.videoId !== videoId) {
    const init = window.ytInitialPlayerResponse;
    pr = init && init.videoDetails?.videoId === videoId ? init : pr;
  }
  const details = pr?.videoDetails || {};
  const result = {
    videoId,
    title: details.title || document.title,
    channel: details.author || '',
    description: (details.shortDescription || '').slice(0, 3000),
    duration: Number(details.lengthSeconds) || 0,
    transcript: '',
    timed: false, // the transcript has times
    language: '',
    source: '',
  };

  // Subtitles come in pieces of a few seconds. They are joined into lines of about 15 seconds,
  // each with its start time, so the times take little space: "[12:34] text".
  const formatTime = (seconds) => {
    const two = (n) => String(n).padStart(2, '0');
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h ? `${h}:${two(m)}:${two(seconds % 60)}` : `${m}:${two(seconds % 60)}`;
  };
  const joinPieces = (pieces) => {
    const lines = [];
    let start = null;
    for (const p of pieces) {
      const text = p.text.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (!lines.length || (p.seconds !== null && (start === null || p.seconds - start >= 15))) {
        start = p.seconds;
        lines.push(start === null ? text : `[${formatTime(start)}] ${text}`);
      } else {
        lines[lines.length - 1] += ` ${text}`;
      }
    }
    return lines.join('\n');
  };

  const parseJson3 = (raw) => {
    try {
      const j = JSON.parse(raw);
      return joinPieces(
        (j.events || []).map((e) => ({
          seconds: Math.floor((e.tStartMs || 0) / 1000),
          text: (e.segs || []).map((s) => s.utf8 || '').join(''),
        })),
      );
    } catch {
      return '';
    }
  };
  const ownRequests = new Set();
  const fetchJson3 = async (url) => {
    const u = new URL(url, location.href);
    u.searchParams.set('fmt', 'json3');
    ownRequests.add(u.toString());
    ownRequests.add(url);
    const res = await fetch(u.toString(), { credentials: 'include' });
    return parseJson3(await res.text());
  };

  // 1) Caption track via the timedtext API.
  const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  if (tracks.length) {
    const pick =
      tracks.find((t) => t.languageCode === preferredLang && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode === preferredLang) ||
      tracks.find((t) => t.kind !== 'asr') ||
      tracks[0];
    try {
      const text = await fetchJson3(pick.baseUrl);
      if (text) {
        result.transcript = text;
        result.language = pick.languageCode;
        result.source = 'timedtext';
        result.timed = true;
        return result;
      }
    } catch {
      /* try the next way */
    }
  }

  // 1b) Turn subtitles on for a moment, take the request the player makes, turn them off again.
  //     The player's own request carries the tokens YouTube now requires.
  const timedtextUrls = () =>
    performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((n) => n.includes('/api/timedtext') && n.includes(`v=${videoId}`) && !ownRequests.has(n));
  if (tracks.length) {
    let urls = timedtextUrls();
    const ccButton = document.querySelector('.ytp-subtitles-button');
    const wasOn = ccButton?.getAttribute('aria-pressed') === 'true';
    if (!urls.length && ccButton) {
      if (!wasOn) ccButton.click();
      for (let i = 0; i < 30 && !urls.length; i++) {
        await sleep(150);
        urls = timedtextUrls();
      }
      if (!wasOn && ccButton.getAttribute('aria-pressed') === 'true') ccButton.click();
    }
    for (const url of urls.reverse()) {
      try {
        const text = await fetchJson3(url);
        if (text) {
          result.transcript = text;
          result.language = new URL(url).searchParams.get('lang') || '';
          result.source = 'player';
          result.timed = true;
          return result;
        }
      } catch {
        /* next */
      }
    }
  }

  // 2) Open YouTube's "Show transcript" panel and read it.
  const segSelector = 'ytd-transcript-segment-renderer, transcript-segment-view-model';
  const readSegments = () =>
    Array.from(document.querySelectorAll(segSelector))
      .map((el) => {
        const t = el.querySelector('.segment-text, yt-formatted-string, span[role="text"]') || el;
        const time = (el.innerText || '').match(/^\s*(\d{1,3}(?::\d{2}){1,2})(?!\d)/)?.[1];
        return {
          seconds: time ? time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : null,
          text: (t.innerText || '').replace(/^\s*\d{1,3}:\d{2}(:\d{2})?\s*/, '').trim(),
        };
      })
      .filter((s) => s.text);

  let openedPanel = false;
  if (!readSegments().length) {
    openedPanel = true;
    const expand = document.querySelector('#description-inline-expander #expand, tp-yt-paper-button#expand');
    if (expand) {
      expand.click();
      await sleep(300);
    }
    const btn =
      document.querySelector('ytd-video-description-transcript-section-renderer button') ||
      Array.from(document.querySelectorAll('button')).find((b) =>
        /transcript|prepis|titulk/i.test(b.getAttribute('aria-label') || b.innerText || ''),
      );
    if (btn) btn.click();
    for (let i = 0; i < 25 && !readSegments().length; i++) await sleep(200);
  }
  const segs = readSegments();
  if (openedPanel) {
    const close = document.querySelector(
      'ytd-engagement-panel-section-list-renderer[target-id*="transcript"] #visibility-button button, ytd-engagement-panel-section-list-renderer[target-id*="transcript"] button[aria-label]',
    );
    if (close) close.click();
  }
  if (segs.length) {
    result.transcript = joinPieces(segs);
    result.timed = segs.some((s) => s.seconds !== null);
    result.source = 'panel';
  }
  return result;
}

export async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

export function isYouTubeVideo(url) {
  try {
    const u = new URL(url);
    return /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/watch' && u.searchParams.get('v');
  } catch {
    return false;
  }
}

/**
 * Reads `tab`, or the active one.
 * Returns {title, url, text, selection, kind: 'page'|'youtube', note?} (a video also {duration, timed}) or throws with a readable message.
 */
export async function getPageContext({ maxChars = 100000, language = 'sk', tab = null } = {}) {
  tab ||= await getActiveTab();
  if (!tab || !tab.id) throw new Error(t('Could not find the active tab.'));
  if (!/^(https?|file):/.test(tab.url || '')) {
    throw new Error(t('This page (an internal browser page) cannot be read.'));
  }

  const [{ result: page }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: extractPage,
    args: [maxChars],
  });

  if (isYouTubeVideo(tab.url)) {
    const [{ result: yt }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractYouTube,
      args: [language],
      world: 'MAIN',
    });
    const parts = [`Video: ${yt.title}`];
    if (yt.channel) parts.push(`Channel: ${yt.channel}`);
    if (yt.description) parts.push(`Video description:\n${yt.description}`);
    if (yt.transcript) parts.push(`Video subtitles / transcript:\n${yt.transcript.slice(0, maxChars)}`);
    return {
      kind: 'youtube',
      title: yt.title,
      url: tab.url,
      selection: page.selection,
      text: parts.join('\n\n'),
      duration: yt.duration,
      timed: yt.timed,
      note: yt.transcript ? null : t('Could not load the video subtitles, using only the video description.'),
    };
  }

  return {
    kind: 'page',
    title: page.title,
    url: page.url,
    selection: page.selection,
    text: (page.description ? `Popis: ${page.description}\n\n` : '') + page.text,
    note: page.truncated ? t('The page is long, I used its beginning.') : null,
  };
}
