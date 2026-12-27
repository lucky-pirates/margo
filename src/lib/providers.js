// AI providers: model lists (with price per 1M tokens) and streaming chat.
import { t } from './i18n.js';

export const PROVIDERS = {
  openrouter: {
    name: 'OpenRouter',
    kind: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    needsKey: true,
    keyUrl: 'https://openrouter.ai/keys',
    headers: { 'X-Title': 'Margo' },
    usageInStream: true,
  },
  openai: {
    name: 'OpenAI',
    kind: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    needsKey: true,
    keyUrl: 'https://platform.openai.com/api-keys',
    usageInStream: true,
  },
  anthropic: {
    name: 'Anthropic',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    needsKey: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
  ollama: {
    name: 'Ollama',
    kind: 'openai',
    baseUrl: 'http://localhost:11434',
    editableUrl: true,
    needsKey: false,
  },
  venice: {
    name: 'Venice.ai',
    kind: 'openai',
    baseUrl: 'https://api.venice.ai/api/v1',
    needsKey: true,
    keyUrl: 'https://venice.ai/settings/api',
  },
  routstr: {
    // Decentralised marketplace of AI nodes, paid per request in bitcoin (Lightning / Cashu), no account.
    name: 'Routstr',
    kind: 'openai',
    baseUrl: 'https://api.routstr.com/v1',
    editableUrl: true, // any node from routstr.com/providers
    needsKey: true,
    keyUrl: 'https://routstr.com/topup',
    usageInStream: true,
  },
  custom: {
    // Any OpenAI-compatible API at an address the user enters (LM Studio, LiteLLM, Groq, Mistral…).
    name: 'Custom API',
    kind: 'openai',
    baseUrl: '',
    editableUrl: true,
    needsKey: false,
    usageInStream: true,
  },
};

export const PROVIDER_ORDER = ['openrouter', 'openai', 'anthropic', 'venice', 'routstr', 'ollama', 'custom'];

/** Applies user settings to providers (the custom API's display name). */
export function configureProviders(settings) {
  const c = settings?.providers?.custom || {};
  PROVIDERS.custom.name = c.name?.trim() || t('Custom API');
}

const MODEL_CACHE_MS = 6 * 60 * 60 * 1000;

export const bearer = (apiKey) => (apiKey ? { Authorization: `Bearer ${apiKey}` } : {});

/** The API address: fixed, or the one the user entered (Ollama, Routstr node, custom API). */
export function baseUrlFor(provider, settings) {
  const info = PROVIDERS[provider];
  const url = (info.editableUrl && settings?.providers?.[provider]?.baseUrl?.trim()) || info.baseUrl;
  if (!url) throw new Error(t('Enter the address of your custom API in the settings.'));
  return url.replace(/\/+$/, '');
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${res.status} ${res.statusText}: ${body.slice(0, 300)}`);
  }
  return res.json();
}

const perMillion = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n * 1e6 : null;
};

// Prices for OpenAI and Anthropic models are taken from OpenRouter's public catalog.
let catalogPromise = null;
async function openRouterCatalog() {
  if (!catalogPromise) {
    catalogPromise = fetchJson('https://openrouter.ai/api/v1/models')
      .then((j) => j.data || [])
      .catch(() => {
        catalogPromise = null;
        return [];
      });
  }
  return catalogPromise;
}

const normId = (id) =>
  String(id)
    .toLowerCase()
    .replace(/^[a-z0-9-]+\//, '')
    .replace(/-\d{8}$/, '')
    .replace(/-latest$/, '')
    .replace(/[^a-z0-9]/g, '');

async function priceLookup(prefix) {
  const catalog = await openRouterCatalog();
  const map = new Map();
  for (const m of catalog) {
    if (!m.id.startsWith(prefix + '/')) continue;
    map.set(normId(m.id), {
      input: perMillion(m.pricing?.prompt),
      output: perMillion(m.pricing?.completion),
    });
  }
  return (id) => map.get(normId(id)) || { input: null, output: null };
}

async function fetchModels(provider, apiKey, settings) {
  const base = baseUrlFor(provider, settings);
  switch (provider) {
    case 'openrouter': {
      const j = await fetchJson(`${base}/models`);
      const list = (j.data || []).map((m) => ({
        id: m.id,
        name: m.name || m.id,
        input: perMillion(m.pricing?.prompt),
        output: perMillion(m.pricing?.completion),
        context: m.context_length || null,
      }));
      if (!list.some((m) => m.id === 'openrouter/auto')) {
        list.unshift({ id: 'openrouter/auto', name: t('Auto (OpenRouter picks the model)'), input: null, output: null });
      }
      return list;
    }
    case 'openai': {
      const j = await fetchJson(`${base}/models`, { headers: bearer(apiKey) });
      const price = await priceLookup('openai');
      return (j.data || [])
        .map((m) => m.id)
        .filter((id) => /^(gpt|o\d|chatgpt)/.test(id))
        .filter((id) => !/(audio|realtime|tts|transcribe|image|search|embedding|instruct|moderation)/.test(id))
        .map((id) => ({ id, name: id, ...price(id) }));
    }
    case 'anthropic': {
      const j = await fetchJson(`${base}/models?limit=1000`, { headers: anthropicHeaders(apiKey) });
      const price = await priceLookup('anthropic');
      return (j.data || []).map((m) => ({
        id: m.id,
        name: m.display_name || m.id,
        context: m.max_input_tokens || null,
        ...price(m.id),
      }));
    }
    case 'ollama': {
      const j = await fetchJson(`${base}/api/tags`);
      return (j.models || []).map((m) => ({ id: m.name, name: m.name, input: 0, output: 0 }));
    }
    case 'venice': {
      const j = await fetchJson(`${base}/models?type=text`, {
        headers: bearer(apiKey),
      });
      return (j.data || []).map((m) => {
        const p = m.model_spec?.pricing || {};
        return {
          id: m.id,
          name: m.model_spec?.name || m.id,
          input: p.input?.usd ?? null,
          output: p.output?.usd ?? null,
          context: m.model_spec?.availableContextTokens || null,
        };
      });
    }
    case 'routstr': {
      // Nodes list models with prices either per token (like OpenRouter) or per `pricing.unit` (e.g. "1k tokens").
      const j = await fetchJson(`${base}/models`, { headers: bearer(apiKey) });
      const scale = (p) => {
        const unit = String(p?.unit || '').toLowerCase();
        const per = /1\s*m/.test(unit) ? 1e6 : /1\s*k/.test(unit) ? 1e3 : 1;
        const conv = (v) => (perMillion(v) == null ? null : perMillion(v) / per);
        return { input: conv(p?.prompt), output: conv(p?.completion) };
      };
      return (j.data || []).map((m) => ({
        id: m.id,
        name: m.name || m.id,
        context: m.context_length || null,
        ...scale(m.pricing),
      }));
    }
    case 'custom': {
      const manual = (settings?.providers?.custom?.models || '')
        .split(/[\n,]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      let ids = [];
      try {
        const j = await fetchJson(`${base}/models`, { headers: bearer(apiKey) });
        ids = (j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean);
      } catch (err) {
        if (!manual.length) throw err;
      }
      return [...new Set([...manual, ...ids])].map((id) => ({ id, name: id, input: null, output: null }));
    }
    default:
      throw new Error(t('Unknown provider: {provider}', { provider }));
  }
}

/** Returns cached model list (refreshes after 6 h or when force = true). */
export async function listModels(provider, apiKey, settings, force = false) {
  const { modelCache = {} } = await chrome.storage.local.get('modelCache');
  const cached = modelCache[provider];
  if (!force && cached && Date.now() - cached.time < MODEL_CACHE_MS && cached.models.length) {
    return cached.models;
  }
  const models = await fetchModels(provider, apiKey, settings);
  models.sort((a, b) => a.name.localeCompare(b.name));
  modelCache[provider] = { time: Date.now(), models };
  await chrome.storage.local.set({ modelCache });
  return models;
}

export const modelKey = (provider, id) => `${provider}|${id}`;

/**
 * Suggested favourites after a key is added: the newest model of each family the provider
 * offers. Families are patterns (matched on id or name), so the list does not go stale.
 */
const STARTER_FAMILIES = {
  openrouter: [/^openrouter\/auto$/, /qwen[\d.]*[- ]flash/i, /deepseek[- ]v[\d.]+[- ]flash/i, /gpt-[\d.]+[- ]luna/i, /gpt-[\d.]+[- ]terra/i, /^google\/gemini-(?!.*(lite|image|tts|audio|live))[\w.-]*flash$/, /claude[- ]sonnet[- ][\d.-]+$/i],
  openai: [/^gpt-[\d.]+-luna$/, /^gpt-[\d.]+-terra$/],
  anthropic: [/^claude-haiku-\d+(-\d+)?$/, /^claude-sonnet-\d+(-\d+)?$/],
};

export function starterModels(provider, models) {
  const usable = models.filter((m) => !/[:~]|preview|batch|-pro\b/i.test(m.id));
  const newest = (a, b) => b.id.localeCompare(a.id, 'en', { numeric: true });
  return (STARTER_FAMILIES[provider] || [])
    .map((re) => usable.filter((m) => re.test(m.id) || re.test(m.name || '')).sort(newest)[0]?.id)
    .filter(Boolean);
}

/** All cached models as a map "provider|id" -> model info (no network). */
export async function loadModelInfo() {
  const { modelCache = {} } = await chrome.storage.local.get('modelCache');
  const info = {};
  for (const [provider, entry] of Object.entries(modelCache)) {
    for (const m of entry.models || []) info[modelKey(provider, m.id)] = m;
  }
  return info;
}

/** Parts of a model id without vendor, date and variant, so "x/claude-4.5-opus-20251101" equals "claude-opus-4-5". */
const idParts = (id) =>
  String(id)
    .toLowerCase()
    .replace(/^.*\//, '')
    .replace(/:.*$/, '')
    .replace(/[-@]\d{4}-?\d{2}-?\d{2}$/, '')
    .split(/[^a-z0-9]+/)
    .sort()
    .join(' ');

/** True when two ids name the same model, only written differently (Ollama's ":tag" does tell models apart). */
export function sameModel(provider, a, b) {
  if (a === b) return true;
  if (provider === 'ollama') return `${a}:latest` === b || a === `${b}:latest`;
  return idParts(a) === idParts(b);
}

/** Catalog entry of a model, also when the provider reports it under a dated or differently written id. */
export function findModel(info, provider, id) {
  const exact = info[modelKey(provider, id)];
  if (exact || provider === 'ollama') return exact;
  return Object.entries(info).find(([key, m]) => key.startsWith(`${provider}|`) && sameModel(provider, m.id, id))?.[1];
}

/** Short model name; OpenRouter's "Vendor: Model" prefix is noise in small spaces. */
export function modelName(info, provider, id) {
  const name = findModel(info, provider, id)?.name || id;
  return provider === 'openrouter' ? name.replace(/^[^:]{1,30}:\s*/, '') : name;
}

/** Model name with the provider, except for OpenRouter (the default). */
export function modelLabel(info, provider, id) {
  const name = modelName(info, provider, id);
  return provider === 'openrouter' ? name : `${name} · ${PROVIDERS[provider]?.name || provider}`;
}

export function formatPrice(model) {
  if (model?.id === 'openrouter/auto') return t('price depends on the chosen model');
  if (!model || (model.input == null && model.output == null)) return t('price unknown');
  if (model.input === 0 && model.output === 0) return t('free');
  const f = (v) => (v == null ? '?' : `$${v < 1 ? v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : v.toFixed(2)}`);
  return t('{input} / {output} per 1M', { input: f(model.input), output: f(model.output) });
}

/** Price of the tokens alone, from the catalog prices. */
export function tokenCostOf(model, usage) {
  if (!model || !usage || model.input == null || model.output == null) return null;
  return ((usage.input || 0) * model.input + (usage.output || 0) * model.output) / 1e6;
}

/** Full price: what the provider billed (OpenRouter reports it, web search included), else the token price. */
export function costOf(model, usage) {
  const base = usage?.cost != null ? usage.cost : tokenCostOf(model, usage);
  if (base == null) return null;
  return base + (usage.extraCost || 0);
}

/**
 * Price of one answer {provider, model, status, usage}, or null when it is not known. The prices are those
 * of the model that really answered. A stopped answer has no final token count, so its price is known only
 * when the provider billed it.
 */
export function answerCost(info, r) {
  if (!r.usage || !(r.usage.input || r.usage.output)) return null;
  if (r.status !== 'done' && r.usage.cost == null) return null;
  return costOf(findModel(info, r.provider, r.usage.model || r.model), r.usage);
}

export function formatCost(usd) {
  if (usd == null) return '';
  if (usd === 0) return t('free');
  if (usd < 0.0001) return '<$0.0001';
  if (usd < 0.01) return `$${usd.toPrecision(2)}`;
  return `$${usd.toFixed(3)}`;
}

function anthropicHeaders(apiKey) {
  return {
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

// ---------- Streaming ----------

async function* sseEvents(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        yield JSON.parse(data);
      } catch {
        /* ignore partial or non-JSON lines */
      }
    }
  }
}

async function ensureOk(res, provider) {
  if (res.ok) return;
  let msg = await res.text().catch(() => '');
  try {
    const j = JSON.parse(msg);
    msg = j.error?.message || j.message || msg;
  } catch {
    /* keep text */
  }
  if (provider === 'ollama' && res.status === 403) {
    msg += t(' (Ollama blocks requests from extensions. Set the environment variable OLLAMA_ORIGINS=chrome-extension://* and restart Ollama.)');
  }
  const err = new Error(`${PROVIDERS[provider].name}: ${res.status} ${msg}`.slice(0, 600));
  err.status = res.status;
  err.raw = msg;
  throw err;
}

// ---------- Message conversion ----------
// Neutral message: {role: 'user'|'assistant', text: string, attachments?: [{kind, name, mime, data}]}
//   kind 'image' -> data is a data: URL
//   kind 'pdf'   -> data is a data: URL
//   kind 'text'  -> data is the file's text

const base64Of = (dataUrl) => dataUrl.slice(dataUrl.indexOf(',') + 1);

export const PDF_PROVIDERS = new Set(['openrouter', 'openai', 'anthropic']);

// Text files are already in m.text (wrapped as untrusted data by the caller); attachments are media only.
function toOpenAI(m, provider) {
  const media = m.attachments || [];
  const text = m.text;
  if (m.role !== 'user' || !media.length) return { role: m.role, content: text };
  const content = [{ type: 'text', text }];
  for (const a of media) {
    if (a.kind === 'image') content.push({ type: 'image_url', image_url: { url: a.data } });
    else if (PDF_PROVIDERS.has(provider)) content.push({ type: 'file', file: { filename: a.name, file_data: a.data } });
  }
  return { role: 'user', content };
}

function toAnthropic(m) {
  const media = m.attachments || [];
  const text = m.text || ' ';
  if (m.role !== 'user' || !media.length) return { role: m.role, content: text };
  const content = media.map((a) =>
    a.kind === 'image'
      ? { type: 'image', source: { type: 'base64', media_type: a.mime, data: base64Of(a.data) } }
      : { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Of(a.data) } },
  );
  content.push({ type: 'text', text });
  return { role: 'user', content };
}

/** Which providers can do "thinking" through this extension. */
export const REASONING_PROVIDERS = new Set(['openrouter', 'openai', 'anthropic']);

/** Search engines Margo can use through OpenRouter when a model has no search of its own. */
export const SEARCH_ENGINES = ['exa', 'parallel', 'firecrawl'];
export const searchEngineOf = (settings) =>
  SEARCH_ENGINES.includes(settings?.searchEngine) ? settings.searchEngine : 'exa';

/** OpenRouter model families whose own (native) search works. Alibaba's (Qwen) finds nothing. */
const NATIVE_SEARCH = /^(openai|anthropic|x-ai|perplexity)\//;

/** Does this model search the web by itself? */
export function hasOwnSearch(provider, model) {
  if (provider === 'anthropic' || provider === 'venice') return true;
  return provider === 'openrouter' && NATIVE_SEARCH.test(model);
}

const DIGEST_PROMPT =
  'You prepare web search results for another AI assistant. Using only the search results you were given, write a compact digest in the language of the question: for each useful result give its title, its URL and the facts relevant to the question. Do not add knowledge of your own and do not answer beyond those facts.';

/**
 * Searches the web through OpenRouter for models without search of their own.
 * A small model reads the results and writes a digest; returns { text, sources }.
 */
export async function webDigest({ question, engine, model, apiKey, settings, signal }) {
  const res = await fetch(`${baseUrlFor('openrouter', settings)}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(PROVIDERS.openrouter.headers || {}), ...bearer(apiKey) },
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      reasoning: { enabled: false },
      plugins: [{ id: 'web', engine, max_results: 5 }],
      messages: [
        { role: 'system', content: DIGEST_PROMPT },
        { role: 'user', content: String(question).slice(0, 2000) },
      ],
    }),
    signal,
  });
  await ensureOk(res, 'openrouter');
  const json = await res.json();
  const msg = json.choices?.[0]?.message || {};
  const sources = [];
  emitAnnotations(msg.annotations, (src) => sources.push(src));
  return { text: msg.content || '', sources, cost: typeof json.usage?.cost === 'number' ? json.usage.cost : 0 };
}

/** True unless OpenRouter's catalog says the model cannot call tools. */
async function supportsTools(model) {
  const m = (await openRouterCatalog()).find((x) => x.id === model);
  return !m?.supported_parameters || m.supported_parameters.includes('tools');
}

/** Does the question ask outright for a web search? (English, Slovak, Czech) */
export function asksForSearch(text) {
  return /search|look\s?up|google|internet|online|on the web|na webe|na sieti|h[lľ]ada|h[lľ]e[dď]|vyh[lľ]ad|n[aá]jdi|aktu[aá]ln/i.test(String(text || ''));
}

function emitAnnotations(list, onSource) {
  for (const a of list || []) {
    const c = a.url_citation || a;
    if (c?.url) onSource({ url: c.url, title: c.title || c.url });
  }
}

/**
 * Streams a chat completion.
 * messages: neutral messages (see above).
 * reasoning: true to ask the model to think first (where supported).
 * onDelta(textChunk), onReasoning(textChunk).
 * Fills and returns {usage: {input, output, model, cost, finish}}. The caller may pass its own `usage`
 * object to know the model that answered even when the answer is stopped.
 */
/** Added to the system prompt when OpenRouter's web search tool is sent. */
const WEB_SEARCH_NOTE =
  'You have live web search. Use it whenever the question needs current, recent or online information (news, prices, links, social media, anything after your training data) or when the user asks you to search. When web search results are given to you, base the answer on them and cite the sources. Never say you cannot browse the internet.';

export async function streamChat({
  provider,
  model,
  system,
  messages,
  apiKey,
  settings,
  signal,
  reasoning = false,
  webSearch = false,
  searchNow = false,
  onDelta,
  onReasoning = () => {},
  onSource = () => {},
  usage = { input: 0, output: 0 },
}) {
  const info = PROVIDERS[provider];
  if (!info) throw new Error(t('Unknown provider: {provider}', { provider }));
  if (info.needsKey && !apiKey) {
    throw new Error(t('Missing API key for {name}. Enter it in the settings.', { name: info.name }));
  }
  const base = baseUrlFor(provider, settings);

  if (info.kind === 'anthropic') {
    const body = { model, max_tokens: 16000, stream: true, messages: messages.map(toAnthropic) };
    if (system) body.system = system;
    // Thinking variants to try, newest API first. Older models reject "adaptive".
    const variants = reasoning
      ? [{ type: 'adaptive', display: 'summarized' }, { type: 'enabled', budget_tokens: 8000 }, null]
      : [null];
    const webTools = webSearch
      ? [
          { type: 'web_search_20260318', name: 'web_search', max_uses: 5 },
          { type: 'web_search_20250305', name: 'web_search', max_uses: 5 },
        ]
      : [];
    if (webTools.length) body.tools = [webTools[0]];
    let res;
    for (const thinking of variants) {
      if (thinking) body.thinking = thinking;
      else delete body.thinking;
      for (const maxTokens of [16000, 4096]) {
        body.max_tokens = maxTokens;
        if (thinking?.budget_tokens && maxTokens <= thinking.budget_tokens) continue;
        res = await fetch(`${base}/messages`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...anthropicHeaders(apiKey) },
          body: JSON.stringify(body),
          signal,
        });
        if (res.status !== 400) break;
        const text = await res.clone().text();
        if (!/max_tokens/.test(text) || /thinking/.test(text)) break;
      }
      if (res.status !== 400) break;
      const text = await res.clone().text();
      if (body.tools && /web_search/.test(text) && body.tools[0] !== webTools[1]) {
        // Older models know only the basic web search tool.
        body.tools = [webTools[1]];
        res = await fetch(`${base}/messages`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...anthropicHeaders(apiKey) },
          body: JSON.stringify(body),
          signal,
        });
        if (res.status !== 400) break;
      }
      if (!/thinking|budget/.test(text)) break;
    }
    await ensureOk(res, provider);
    for await (const ev of sseEvents(res)) {
      if (ev.type === 'message_start') {
        usage.input = ev.message?.usage?.input_tokens || 0;
        usage.model = ev.message?.model;
      }
      else if (ev.type === 'content_block_delta') {
        if (ev.delta?.type === 'text_delta') onDelta(ev.delta.text);
        else if (ev.delta?.type === 'thinking_delta' && ev.delta.thinking && reasoning) onReasoning(ev.delta.thinking);
        else if (ev.delta?.type === 'citations_delta') emitAnnotations([ev.delta.citation], onSource);
      } else if (ev.type === 'content_block_start' && ev.content_block?.type === 'server_tool_use') {
        onReasoning('');
      } else if (ev.type === 'message_delta' && ev.usage) usage.output = ev.usage.output_tokens || usage.output;
      else if (ev.type === 'error') throw new Error(`Anthropic: ${ev.error?.message || t('error')}`);
    }
    return { usage };
  }

  // OpenAI-compatible (OpenRouter, OpenAI, Ollama, Venice)
  const url = provider === 'ollama' ? `${base}/v1/chat/completions` : `${base}/chat/completions`;
  const converted = messages.map((m) => toOpenAI(m, provider));
  // Many models assume they are offline; tell them the search tool is really there.
  const sys = webSearch && provider === 'openrouter' ? [system, WEB_SEARCH_NOTE].filter(Boolean).join('\n\n') : system;
  const allMessages = sys ? [{ role: 'system', content: sys }, ...converted] : converted;
  const body = { model, messages: allMessages, stream: true };
  if (info.usageInStream) body.stream_options = { include_usage: true };
  if (provider === 'openrouter') body.reasoning = reasoning ? { effort: 'medium' } : { enabled: false };
  if (reasoning && provider === 'openai' && /^(o\d|gpt-5)/.test(model)) body.reasoning_effort = 'medium';
  if (webSearch && provider === 'openrouter') {
    // The search tool needs a model that calls tools by itself. When the user asks for a search
    // outright, or the model has no tool calling, OpenRouter's web plugin searches before it answers.
    // The model's own search when it has a working one (and the user did not ask for the chosen
    // engine every time), otherwise the engine picked in the settings.
    const own = settings?.searchMode !== 'always' && hasOwnSearch(provider, model);
    const opts = { engine: own ? 'native' : searchEngineOf(settings), max_results: 5 };
    if (searchNow || !(await supportsTools(model))) body.plugins = [{ id: 'web', ...opts }];
    else body.tools = [{ type: 'openrouter:web_search', parameters: opts }];
  }
  if (webSearch && provider === 'venice') body.venice_parameters = { enable_web_search: 'auto', enable_web_citations: true };
  const headers = { 'content-type': 'application/json', ...(info.headers || {}), ...bearer(apiKey) };
  const post = () => fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
  let res = await post();
  if ((res.status === 400 || res.status === 404) && body.tools) {
    // Model without tool support: OpenRouter's web plugin searches once before the answer.
    delete body.tools;
    body.plugins = [{ id: 'web' }];
    res = await post();
    if (res.status === 400 || res.status === 404) {
      delete body.plugins;
      res = await post();
    }
  }
  if (res.status === 400 && (body.reasoning || body.reasoning_effort)) {
    // The model does not accept this reasoning setting (e.g. it always reasons): use its default.
    delete body.reasoning;
    delete body.reasoning_effort;
    res = await post();
  }
  await ensureOk(res, provider);
  for await (const ev of sseEvents(res)) {
    if (ev.error) throw new Error(`${info.name}: ${ev.error.message || JSON.stringify(ev.error)}`);
    const d = ev.choices?.[0]?.delta;
    let thought = d?.reasoning || d?.reasoning_content || '';
    if (!thought && Array.isArray(d?.reasoning_details)) {
      thought = d.reasoning_details.map((r) => r.text || r.summary || '').join('');
    }
    if (thought && reasoning) onReasoning(thought);
    if (d?.content) onDelta(d.content);
    if (d?.annotations) emitAnnotations(d.annotations, onSource);
    const msgAnn = ev.choices?.[0]?.message?.annotations;
    if (msgAnn) emitAnnotations(msgAnn, onSource);
    if (ev.venice_parameters?.web_search_citations) emitAnnotations(ev.venice_parameters.web_search_citations, onSource);
    // OpenRouter names the model that answered (Auto picks one per request).
    if (ev.model && !usage.model) usage.model = ev.model;
    const finish = ev.choices?.[0]?.finish_reason;
    if (finish) usage.finish = finish;
    if (ev.usage) {
      usage.input = ev.usage.prompt_tokens || usage.input;
      usage.output = ev.usage.completion_tokens || usage.output;
      if (typeof ev.usage.cost === 'number') usage.cost = ev.usage.cost;
    }
  }
  // A stream that ends with neither a finish reason nor usage was cut off on the way.
  if (!usage.finish && !usage.input && !usage.output) usage.finish = 'cut';
  return { usage };
}
