// Times in answers about a YouTube video: turns them into links that jump to that place in the video.
import { t } from './i18n.js';

const TIME = '(?:\\d{1,2}:[0-5]\\d:[0-5]\\d|\\d{1,3}:[0-5]\\d)';
const TIME_LIST = `${TIME}(?:\\s*[-–—,;]\\s*${TIME})*`;
// [12:34], [12:34–13:10], (1:02:03, 1:05:00)
const BRACKETED = `\\[\\s*${TIME_LIST}\\s*\\]|\\(\\s*${TIME_LIST}\\s*\\)`;
// Without brackets only at the start of a line, such as "12:34 – Topic"; elsewhere it can be a time of day.
const LINE_START = `^\\s*${TIME_LIST}(?![\\w:])`;

/** Added to the question when the subtitles carry times. It works with an edited video prompt, too. */
export const TIMES_RULE =
  '(The subtitles above contain times in square brackets, such as [12:34]. When you mention a particular part of the video, add the time where it starts, copied from the subtitles in exactly this form: [12:34]. Never guess a time. If I ask for an answer without times, leave them out.)';

export function videoIdOf(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1);
    return /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/watch' ? u.searchParams.get('v') || '' : '';
  } catch {
    return '';
  }
}

const toSeconds = (time) => time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

const videoUrl = (id, seconds) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}&t=${seconds}s`;

/** `duration` in seconds; 0 or missing = not known. */
function setTimeLink(a, video, seconds, time) {
  a.className = 'time';
  a.href = videoUrl(video.id, seconds);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.title = t('Jump to {time} in the video', { time });
  a.textContent = time;
  a.dataset.seconds = seconds;
  a.dataset.video = video.id;
  return a;
}

/** The text of one match as nodes: times become links, square brackets go away. */
function linkedNodes(text, video) {
  const times = text.match(new RegExp(TIME, 'g'));
  // A time after the end of the video is an invented one, or not a time of the video at all.
  if (video.duration && times.some((time) => toSeconds(time) > video.duration)) return [text];
  return text
    .replace(/^\[\s*|\s*\]$/g, '')
    .split(new RegExp(`(${TIME})`))
    .filter(Boolean)
    .map((part) =>
      new RegExp(`^${TIME}$`).test(part) ? setTimeLink(document.createElement('a'), video, toSeconds(part), part) : part,
    );
}

/** Markdown with the times in square brackets as links to the video, for a file outside Margo. */
export function timesToMarkdown(text, video) {
  return text.replace(new RegExp(`\\[\\s*(${TIME_LIST})\\s*\\](?!\\()`, 'g'), (whole, list) => {
    const times = list.match(new RegExp(TIME, 'g'));
    if (video.duration && times.some((time) => toSeconds(time) > video.duration)) return whole;
    return list.replace(new RegExp(TIME, 'g'), (time) => `[${time}](${videoUrl(video.id, toSeconds(time))})`);
  });
}

function startsLine(node) {
  let n = node;
  while (!n.previousSibling && /^(STRONG|EM)$/.test(n.parentNode?.nodeName)) n = n.parentNode;
  return !n.previousSibling || n.previousSibling.nodeName === 'BR';
}

/** Makes the times in a rendered answer clickable. `video` = {id, duration}. */
export function linkTimes(root, video) {
  // Some models write the times as links to the video.
  for (const a of root.querySelectorAll('a[href]')) {
    const time = a.textContent.trim().replace(/^\[|\]$/g, '');
    if (new RegExp(`^${TIME}$`).test(time) && videoIdOf(a.href) === video.id) setTimeLink(a, video, toSeconds(time), time);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, (node) =>
    node.parentElement.closest('a, code, pre') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  );
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.data;
    const re = new RegExp(startsLine(node) ? `${BRACKETED}|${LINE_START}` : BRACKETED, 'g');
    const out = [];
    let last = 0;
    for (const m of text.matchAll(re)) {
      out.push(text.slice(last, m.index), ...linkedNodes(m[0], video));
      last = m.index + m[0].length;
    }
    if (last) node.replaceWith(...out, text.slice(last));
  }
}

/** Calls `onJump(videoId, seconds)` for a click on a time inside `box`. */
export function onTimeClick(box, onJump) {
  const linkOf = (e) => (e.target instanceof Element ? e.target.closest('a.time') : null);
  const plain = (e) => e.button === 0 && !e.ctrlKey && !e.shiftKey && !e.metaKey;
  const jump = (a) => onJump(a.dataset.video, Number(a.dataset.seconds));
  // An answer that is still being written is redrawn on every chunk, so the link can be replaced between
  // press and release and no click would come. The press and the release are compared by their target time.
  let pressed = null;
  box.addEventListener('pointerdown', (e) => {
    pressed = plain(e) ? linkOf(e)?.href : null;
  });
  box.addEventListener('pointerup', (e) => {
    const a = linkOf(e);
    if (a && pressed === a.href) jump(a);
    pressed = null;
  });
  box.addEventListener('click', (e) => {
    const a = linkOf(e);
    if (!a || !plain(e)) return; // with Ctrl or the middle button it opens in a new tab like any link
    e.preventDefault();
    if (e.detail === 0) jump(a); // keyboard
  });
}

// Runs in the page's MAIN world on youtube.com/watch. Must be self-contained.
function seekInPage(videoId, seconds) {
  const player = document.querySelector('#movie_player');
  if (new URL(location.href).searchParams.get('v') !== videoId || !player?.seekTo) return false;
  player.seekTo(seconds, true);
  player.playVideo?.();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  return true;
}

/** Jumps in the tab where the video is open (the active one first); opens the video when no tab has it. */
export async function jumpToTime(videoId, seconds) {
  const url = videoUrl(videoId, seconds);
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  const open = (await chrome.tabs.query({})).filter((tab) => videoIdOf(tab.url) === videoId);
  const tab =
    open.find((x) => x.id === active?.id) || open.find((x) => x.windowId === active?.windowId) || open[0];
  if (!tab) {
    await chrome.tabs.create({ url });
    return;
  }
  if (tab.id !== active?.id) {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId !== active?.windowId) await chrome.windows.update(tab.windowId, { focused: true });
  }
  let done = false;
  if (!tab.discarded) {
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: seekInPage,
        args: [videoId, seconds],
        world: 'MAIN',
      });
      done = result;
    } catch {
      done = false;
    }
  }
  if (!done) await chrome.tabs.update(tab.id, { url });
}
