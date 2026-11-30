/**
 * The typed surface the harness pages (`tests/perf/pages/*.mjs`) expose on `window`.
 * The pages are plain modules (a browser cannot run TypeScript), so these interfaces ARE
 * their contract: the specs call them through `callPage`, and nothing else.
 */
import type { Page } from '@playwright/test';
import type { ModelRow } from './modelSelection';

/** The engine configurations measured. Each maps to one `createPageEngineSet` option set in `pages/inference.mjs`. */
export const INFERENCE_VARIANTS = ['bfi-webgpu', 'bfi-cpu', 'webllm', 'browser'] as const;
export type InferenceVariant = (typeof INFERENCE_VARIANTS)[number];

export interface ChatRunResult {
  /** Request start to the first content chunk, with the model already resident. */
  timeToFirstTokenMs: number;
  /** Content chunks after the first, per second of decode. */
  decodeTokensPerSecond: number | null;
  completionChunks: number;
  /** Prompt tokens, from the engine (`kv.tokenize` or the final usage chunk); null when it reports none. */
  promptTokens: number | null;
  /** Prompt tokens per second of time-to-first-token; null without `promptTokens`. */
  prefillTokensPerSecond: number | null;
  totalMs: number;
  /** Tokens the engine's prefix-KV cache reused instead of prefilling (bfi `reusedPrefixTokens`); null when the engine reports none. */
  reusedTokens: number | null;
}

export interface InferencePageApi {
  /** The variant's catalog rows (engine, state, why unsupported). */
  models(variant: InferenceVariant): Promise<ModelRow[]>;
  /** Download (cold) a model through the model store; ms. */
  download(variant: InferenceVariant, ref: string): Promise<{ ms: number }>;
  /** Delete it from the cache so the next download is cold. */
  remove(variant: InferenceVariant, ref: string): Promise<void>;
  /** Load the model into the engine (a one-token completion); ms. */
  load(variant: InferenceVariant, model: string): Promise<{ ms: number }>;
  /** Kept for the harness contract: the engine's prefix cache is per fresh page, so this is a no-op. */
  clearPrefixCache(variant: InferenceVariant): Promise<void>;
  /** One streamed completion over the shared prompt, measured. */
  chat(variant: InferenceVariant, model: string, options: { maxTokens: number; prompt?: 'long' | 'short' }): Promise<ChatRunResult>;
}

export interface WebContainerPageApi {
  /** Boot a runtime and load a static page; ms for the boot and for the preview to report ready. */
  coldStart(options: { relayUrl: string }): Promise<{ bootMs: number; readyMs: number; reloads: number }>;
  /** Boot, install and `next dev` a minimal Next.js app; ms to the first served page. */
  nextFirstPage(options: { relayUrl: string; warmWorker: boolean }): Promise<{ bootMs: number; installMs: number; firstPageMs: number; status: number }>;
}

export interface KnowledgeRunResult {
  index: 'exact' | 'hnsw';
  chunks: number;
  embedMs: number[];
  retrieveMs: number[];
  indexKind: string;
  /** What produced the vectors, so a reader does not mistake it for a neural model. */
  embedder: string;
}

export interface KnowledgePageApi {
  /** Build `chunks` chunks into a knowledge memory on `index`; time every embed and `queries` retrievals. */
  run(options: { index: 'exact' | 'hnsw'; chunks: number; queries: number }): Promise<KnowledgeRunResult>;
}

interface PageApis {
  perfInference: InferencePageApi;
  perfWebContainer: WebContainerPageApi;
  perfKnowledge: KnowledgePageApi;
}

/** Call `window[api][method](...args)` in the page and return its (JSON) result. */
export function callPage<K extends keyof PageApis, M extends keyof PageApis[K] & string>(
  page: Page,
  api: K,
  method: M,
  ...args: unknown[]
): Promise<PageApis[K][M] extends (...a: never[]) => Promise<infer R> ? R : never> {
  return page.evaluate(
    ([apiName, methodName, callArgs]) =>
      (window as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[apiName as string]![methodName as string]!(...(callArgs as unknown[])),
    [api, method, args] as const,
  ) as Promise<PageApis[K][M] extends (...a: never[]) => Promise<infer R> ? R : never>;
}
