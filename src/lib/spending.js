// What the answers cost: a small ledger in chrome.storage.local with a total per day and model.
// It is separate from the chats, so deleting a chat or regenerating an answer does not lower the sum.
import { answerCost, findModel, formatCost, loadModelInfo, modelKey } from './providers.js';

const KEY = 'spending';
const KEEP_DAYS = 400;
/** Share of a limit at which the panel starts to warn. */
const NEAR = 0.8;

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar day, "2026-12-27". The first 7 characters are its month. */
export const dayKey = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const monthKey = (date = new Date()) => dayKey(date).slice(0, 7);
export const previousMonth = (date = new Date()) => new Date(date.getFullYear(), date.getMonth() - 1, 1);

/** What one answer adds to the ledger, or null when nothing was asked of the provider. */
function entryOf(info, r) {
  const cost = answerCost(info, r);
  if (cost == null && r.status !== 'done' && !r.content && !r.reasoning && !r.searchCost) return null;
  const id = r.usage?.model || r.model;
  return {
    // One row per model, also when the provider reports it under a dated id.
    key: modelKey(r.provider, findModel(info, r.provider, id)?.id || id),
    usd: cost ?? (r.searchCost || 0),
    unknown: cost == null,
  };
}

function add(data, day, entry) {
  const models = (data.days[day] ||= {});
  const row = (models[entry.key] ||= { usd: 0, n: 0, unknown: 0 });
  row.usd += entry.usd;
  row.n += 1;
  if (entry.unknown) row.unknown += 1;
}

/** Answers from before the ledger existed, from the saved chats. The id of an answer holds the time it was asked. */
async function fromHistory() {
  const data = { days: {}, hidden: [] };
  const info = await loadModelInfo();
  const { conversations = [] } = await chrome.storage.local.get('conversations');
  for (const r of conversations.flatMap((c) => c.messages || []).flatMap((m) => m.responses || [])) {
    const time = parseInt(String(r.id).split('-')[1], 36);
    const entry = time > 0 && time <= Date.now() && entryOf(info, r);
    if (entry) add(data, dayKey(new Date(time)), entry);
  }
  return data;
}

/** Reads and changes the ledger; several panels and answers can write at the same time. */
function update(change) {
  return navigator.locks.request('margo-spending', async () => {
    const stored = (await chrome.storage.local.get(KEY))[KEY];
    const data = stored || (await fromHistory());
    if (change) change(data);
    if (change || !stored) {
      const oldest = dayKey(new Date(Date.now() - KEEP_DAYS * 864e5));
      for (const day of Object.keys(data.days)) if (day < oldest) delete data.days[day];
      await chrome.storage.local.set({ [KEY]: data });
    }
    return data;
  });
}

export const loadSpending = () => update();

export async function recordAnswer(info, r) {
  const entry = entryOf(info, r);
  if (entry) await update((data) => add(data, dayKey(), entry));
}

export function onSpendingChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]?.newValue) callback(changes[KEY].newValue);
  });
}

/** Totals of a day ("2026-12-27") or a month ("2026-12"): { usd, n, unknown, models: { key: {usd, n, unknown} } }. */
export function sumSpending(data, period) {
  const sum = { usd: 0, n: 0, unknown: 0, models: {} };
  for (const [day, models] of Object.entries(data.days)) {
    if (!day.startsWith(period)) continue;
    for (const [key, row] of Object.entries(models)) {
      const m = (sum.models[key] ||= { usd: 0, n: 0, unknown: 0 });
      for (const f of ['usd', 'n', 'unknown']) {
        m[f] += row[f];
        sum[f] += row[f];
      }
    }
  }
  return sum;
}

/** A sum of prices; unlike a single answer it is never "free", and cents are enough from one dollar up. */
export function formatSum(usd) {
  if (!usd) return '$0';
  return usd < 1 ? formatCost(usd) : `$${usd.toFixed(2)}`;
}

/** The warning to show now, or null: { period: 'day' | 'month', over, usd, limit, key }. */
export function spendingWarning(data, settings) {
  const warnings = [
    ['month', monthKey(), Number(settings.monthlyLimit)],
    ['day', dayKey(), Number(settings.dailyLimit)],
  ]
    .filter(([, , limit]) => limit > 0)
    .map(([period, key, limit]) => {
      const { usd } = sumSpending(data, key);
      const over = usd >= limit;
      return { period, over, usd, limit, near: usd >= limit * NEAR, key: `${key}|${limit}|${over ? 'over' : 'near'}` };
    })
    .filter((w) => w.near && !data.hidden.includes(w.key));
  return warnings.find((w) => w.over) || warnings[0] || null;
}

/** Hides a warning until the next level (near -> over), the next day or month, or another limit. */
export function hideWarning(key) {
  return update((data) => {
    data.hidden = [...data.hidden.filter((k) => k.startsWith(monthKey())), key];
  });
}
