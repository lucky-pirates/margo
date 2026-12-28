// What an answer is about and which model really gave it; used by the panel and by the exports.
import { findModel, modelLabel, modelName, sameModel } from './providers.js';
import { videoIdOf } from './video-times.js';

/** Pages a question was sent with: the open one, or the picked tabs. */
export const pagesOf = (m) => [m.context, ...(m.tabs || [])].filter(Boolean);

export const onlyVideo = (pages) => {
  const videos = pages.filter((p) => p.kind === 'youtube');
  return videos.length === 1 ? videos[0] : null;
};

/**
 * The video an answer is about: from the question before it, or from the last one that shared a page.
 * With several videos in one question a time could belong to any of them, so there is none.
 */
export function videoFor(messages, msg) {
  for (let i = messages.indexOf(msg) - 1; i >= 0; i--) {
    const pages = pagesOf(messages[i]).filter((p) => p.kind !== 'selection');
    if (!pages.length) continue;
    const video = onlyVideo(pages);
    const id = video && videoIdOf(video.url);
    return id ? { id, duration: video.duration } : null;
  }
  return null;
}

/** The model that really answered, when it is not the one asked for: Auto's pick, an alias or a fallback. */
export const realModel = (r) => (r.usage?.model && !sameModel(r.provider, r.model, r.usage.model) ? r.usage.model : null);

/** Catalog entry of the model that really answered (Auto has no price of its own). */
export const answeringModel = (info, r) => findModel(info, r.provider, realModel(r) || r.model);

/** Label of an answer; always names the model that really answered: "Auto → picked model". */
export function answerLabel(info, r, name = modelLabel) {
  const real = realModel(r);
  if (!real) return name(info, r.provider, r.model);
  const asked = r.model === 'openrouter/auto' ? 'Auto' : modelName(info, r.provider, r.model);
  return `${asked} → ${name(info, r.provider, real)}`;
}
