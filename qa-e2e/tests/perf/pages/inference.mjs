/**
 * Harness page: drives the REAL brain-embedded page engines (`createPageEngineSet`, the
 * set the web app builds in `frontend/src/lib/brain/localFirst.ts`) from a bare page.
 * Exposes `window.perfInference` (contract: tests/perf/lib/pageApi.ts).
 *
 * One engine configuration per variant. `bfi` runs in its Web Worker exactly as in the
 * app (`bfi.worker.mjs` is the same one-line `runBfiWorker()`), once restricted to the
 * WebGPU backend and once to the CPU backend.
 */
import { createPageEngineSet } from '@seanhogg/builderforce-brain-embedded';

const SYSTEM = 'You are a concise assistant.';
const SHORT_PROMPT = 'Name three uses of a hash map.';
/** A fixed ~700-token prompt, so a repeat shares a long prefix and the KV cache has something to reuse. */
const LONG_PROMPT = `${Array.from({ length: 60 }, (_, i) => `Fact ${i + 1}: the ${['river', 'market', 'engine', 'garden', 'library'][i % 5]} number ${i * 7 + 3} opens at ${(i % 12) + 1} and closes at ${(i % 12) + 9}.`).join(' ')} Summarise the facts above in one sentence.`;

const VARIANTS = {
  'bfi-webgpu': { runtime: 'bfi', backends: ['webgpu'] },
  'bfi-cpu': { runtime: 'bfi', backends: ['cpu'] },
  webllm: { runtime: 'webllm' },
  browser: { runtime: 'browser' },
};

const entries = new Map();

/**
 * ONE adapter for the engine's prefix-KV reuse signal (Rust `prefix.rs`, surfaced by bfi-web /
 * bfi-node as `reusedPrefixTokens` on the chat result; brain-embedded's `bfiChunks` carries it on
 * the closing chunk's `usage` as `reused_prefix_tokens`). If the engine's field is named
 * differently, change THIS line. null = the engine does not report reuse (webllm, browser).
 */
const reusedPrefixTokensOf = (usage) => (typeof usage?.reused_prefix_tokens === 'number' ? usage.reused_prefix_tokens : null);

function entryFor(variantId) {
  const existing = entries.get(variantId);
  if (existing) return existing;
  const variant = VARIANTS[variantId];
  if (!variant) throw new Error(`unknown variant ${variantId}`);
  const set = createPageEngineSet({
    ...(variant.runtime === 'bfi'
      ? {
          bfiWorker: {
            backends: variant.backends,
            create: () => new Worker('/pages/bfi.worker.mjs', { type: 'module', name: 'bfi' }),
            wasmUrl: async () => new URL((await import('@seanhogg/bfi-web/wasm-url')).bfiWasmUrl, location.href),
          },
        }
      : {}),
  });
  const entry = { variant, set };
  entries.set(variantId, entry);
  return entry;
}

const engineOf = (entry) => {
  const engine = entry.set.engines.find((candidate) => candidate.runtime === entry.variant.runtime);
  if (!engine) throw new Error(`no ${entry.variant.runtime} engine in this page's set`);
  return engine;
};

const requestBody = (model, prompt, maxTokens) => ({
  model,
  stream: true,
  max_tokens: maxTokens,
  temperature: 0,
  messages: [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: prompt === 'long' ? LONG_PROMPT : SHORT_PROMPT },
  ],
});

async function chat(variantId, model, { maxTokens, prompt = 'short' }) {
  const entry = entryFor(variantId);
  const engine = engineOf(entry);
  const body = requestBody(model, prompt, maxTokens);
  // Prompt size comes from the completion's own usage.
  let promptTokens = null;
  const start = performance.now();
  const stream = await engine.chatCompletions(body);
  let first = null;
  let last = start;
  let chunks = 0;
  let usage = null;
  for await (const chunk of stream) {
    if (chunk.usage) usage = chunk.usage;
    const text = chunk.choices?.[0]?.delta?.content;
    if (!text) continue;
    const now = performance.now();
    chunks += 1;
    first ??= now;
    last = now;
  }
  const end = performance.now();
  if (first === null) throw new Error('the engine streamed no content');
  if (promptTokens === null && typeof usage?.prompt_tokens === 'number') promptTokens = usage.prompt_tokens;
  const completion = typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : chunks;
  const decodeSeconds = (last - first) / 1000;
  const ttft = first - start;
  return {
    timeToFirstTokenMs: ttft,
    decodeTokensPerSecond: completion > 1 && decodeSeconds > 0 ? (completion - 1) / decodeSeconds : null,
    completionChunks: chunks,
    promptTokens,
    prefillTokensPerSecond: promptTokens !== null && ttft > 0 ? promptTokens / (ttft / 1000) : null,
    totalMs: end - start,
    reusedTokens: reusedPrefixTokensOf(usage),
  };
}

window.perfInference = {
  async models(variantId) {
    const entry = entryFor(variantId);
    const rows = await entry.set.store.listLocalModels();
    return rows
      .filter((row) => row.runtime === entry.variant.runtime)
      .map((row) => ({
        ref: row.ref, model: row.model, label: row.label, runtime: row.runtime, params: row.params, bytes: row.bytes,
        recommended: row.recommended, state: row.state, backend: row.backend, reason: row.reason,
      }));
  },
  async download(variantId, ref) {
    const start = performance.now();
    await entryFor(variantId).set.store.download(ref);
    return { ms: performance.now() - start };
  },
  async remove(variantId, ref) {
    await entryFor(variantId).set.store.remove(ref);
  },
  async load(variantId, model) {
    const start = performance.now();
    await chat(variantId, model, { maxTokens: 1 });
    return { ms: performance.now() - start };
  },
  // The engine's prefix cache lives in the engine (Rust), which is fresh per harness page; every
  // measured run opens its own page, so there is nothing to clear and no TS store to drop.
  async clearPrefixCache() {},
  chat,
};

window.perfReady = true;
