/**
 * Embeddings vendor types.
 *
 * Capability shape parallels the chat `VendorModule` (`../vendors/types.ts`)
 * and the image `ImageVendorModule` (`../imageVendors/types.ts`) but lives in
 * its own registry because the request/response shapes (single `/embeddings`
 * call returning `{ data: [{ embedding }] }`) differ enough that a single
 * interface would be all-optional. What IS shared is deliberately re-exported
 * from the chat side to avoid duplication:
 *
 *   - `VendorRetryableError` / `VendorFatalError` — same cascade classification
 *   - `fetchWithVendorTimeout` — same per-call timeout + abort semantics
 *   - `CASCADE_STATUSES` / `AUTH_STATUSES` — same HTTP-status → cascade-vs-fatal map
 *
 * Adding a new embeddings vendor:
 *   1. Add the literal id to `EmbeddingVendorId`.
 *   2. Add a `<NAME>_API_KEY` field to `EmbeddingVendorEnv` (and `api/src/env.ts`).
 *   3. Implement an `EmbeddingVendorModule` and register it in `./registry.ts`.
 */

import {
  AUTH_STATUSES,
  CASCADE_STATUSES,
  VendorFatalError,
  VendorRetryableError,
  executeVendorPost,
  fetchWithVendorTimeout,
  type VendorPostArgs,
} from '../vendors/types';

// Re-export the shared primitives so embedding vendor modules import them from
// this barrel instead of reaching across into `../vendors/types`. Keeps the
// embeddings surface's dependency on the chat module explicit and narrow.
export {
  AUTH_STATUSES,
  CASCADE_STATUSES,
  VendorFatalError,
  VendorRetryableError,
  fetchWithVendorTimeout,
};

export type EmbeddingVendorId = 'openrouter' | 'voyage' | 'cloudflare';

export interface EmbeddingVendorEnv {
  /** Resolved per-plan OpenRouter key — the proxy picks Free vs Pro before
   *  building this env (mirrors how the route already selects the key). */
  OPENROUTER_API_KEY?: string | null;
  /** Voyage AI key — embeddings failover. Optional; vendor is skipped when unset. */
  VOYAGE_API_KEY?: string | null;
  /** Cloudflare Workers AI token + account id — the BGE embedders on the account's own
   *  Workers AI quota. Both required; either missing → vendor skipped. */
  CLOUDFLARE_AI_API_TOKEN?: string | null;
  CLOUDFLARE_ACCOUNT_ID?: string | null;
}

export interface EmbeddingGenParams {
  apiKey: string;
  /** Model id in the vendor's own namespace. */
  model: string;
  /** Text to embed — single string or batch. Required. */
  input: string | string[];
  /** Vendor-specific passthrough (`dimensions`, `input_type`, etc.). */
  extraBody?: Record<string, unknown>;
  /** Per-vendor-call deadline. Overrides `DEFAULT_EMBEDDING_VENDOR_CALL_TIMEOUT_MS`. */
  timeoutMs?: number;
}

/**
 * Normalized embeddings result — OpenAI-compatible `{ data: [{ embedding }] }`
 * envelope. `model` echoes which model actually resolved; `usage` carries the
 * vendor's token accounting when present. `raw` keeps the untouched upstream
 * body so the route can forward provider-specific fields unchanged.
 */
export interface EmbeddingGenResult {
  object: 'list';
  data: Array<{ object: 'embedding'; embedding: number[]; index: number }>;
  model: string;
  usage?: { prompt_tokens?: number; total_tokens?: number };
  /** Untouched upstream JSON body — forwarded verbatim by the route. */
  raw: unknown;
}

export interface EmbeddingVendorModelEntry {
  id: string;
  label: string;
  brand: string;
  /** Output vector width. Vectors of different widths (or from different models) are
   *  never comparable — a store that persists vectors must pin ONE model. */
  dimensions?: number;
  /**
   * List price in USD per million INPUT tokens (embeddings have no output). 0 = a free tier
   * (costs nothing, so debits nothing); omitted = priced by the price book like any model.
   * The recorded row cost is derived from this by `embeddingCost.ts`, and the credit debit
   * follows from the row (`chargeFor`).
   */
  inputUsdPerMillionTokens?: number;
}

export interface EmbeddingVendorModule {
  id: EmbeddingVendorId;
  apiKeyFrom(env: EmbeddingVendorEnv): string | null;
  catalog: ReadonlyArray<EmbeddingVendorModelEntry>;
  /** The vendor's default model — used when the candidate chain reaches this
   *  vendor without a caller-pinned model that belongs to it. */
  defaultModel: string;
  embed(params: EmbeddingGenParams): Promise<EmbeddingGenResult>;
}

/**
 * Per-vendor-call timeout default for embeddings. Embeddings are fast (sub-2s
 * typical, batch up to ~10s) so the chat-side 25s default is generous — we keep
 * it tighter at 20s so a hung primary fails over to the alternate well within a
 * caller's request budget. Per-call override via `EmbeddingGenParams.timeoutMs`.
 */
export const DEFAULT_EMBEDDING_VENDOR_CALL_TIMEOUT_MS = 20_000;

export function embeddingVendorTimeoutMs(callerSupplied?: number): number {
  return callerSupplied && callerSupplied > 0
    ? callerSupplied
    : DEFAULT_EMBEDDING_VENDOR_CALL_TIMEOUT_MS;
}

/**
 * Shared HTTP transport for OpenAI-shaped `/embeddings` vendors. Lifts the
 * fetch-with-timeout + cascade-vs-auth-vs-fatal classification that every
 * embeddings vendor needs into one place, so adding a vendor is just "implement
 * `buildBody` + `parseResponse`". Mirrors `executeImageGeneration`.
 *
 * Throws:
 *   - `VendorRetryableError` for CASCADE_STATUSES (404/408/429/5xx) and
 *     AUTH_STATUSES (401/403 — surfaced via console.error so config bugs are
 *     visible) so the dispatcher fails over to the next vendor.
 *   - `VendorFatalError` for everything else (400 etc.) — caller surfaces.
 */
export async function executeEmbeddings(
  args: Pick<VendorPostArgs<EmbeddingGenResult>, 'endpoint' | 'apiKey' | 'model' | 'body' | 'headers' | 'timeoutMs' | 'parseResponse'> & { vendorId: EmbeddingVendorId },
): Promise<EmbeddingGenResult> {
  return executeVendorPost<EmbeddingGenResult>({
    ...args,
    timeoutMs: embeddingVendorTimeoutMs(args.timeoutMs),
    logPrefix: 'embeddingVendors',
    authFailoverNoun: 'vendor',
    // Some providers (notably OpenRouter) return 200 with { error: ... } embedded.
    onEmbeddedError: (vId, m, msg): never => {
      throw new VendorRetryableError(vId, m, 0, `embedded: ${msg}`);
    },
    onFatal: (vId, _m, status, errText): never => {
      throw new VendorFatalError(vId, status, errText);
    },
  });
}

/**
 * Normalize an OpenAI-shaped `/embeddings` response into `EmbeddingGenResult`.
 * Both OpenRouter and Voyage return this exact envelope, so the parser is
 * shared. Throws `VendorRetryableError` for a 200-with-no-data (some upstreams
 * accept the request then return an empty `data: []`) so the cascade advances.
 */
export function parseOpenAIEmbeddings(vendorId: EmbeddingVendorId, model: string, raw: unknown): EmbeddingGenResult {
  const r = raw as {
    data?: Array<{ embedding?: number[]; index?: number }>;
    model?: string;
    usage?: { prompt_tokens?: number; total_tokens?: number };
  };
  const data = Array.isArray(r.data) ? r.data : [];
  if (data.length === 0 || !data.some((d) => Array.isArray(d.embedding) && d.embedding.length > 0)) {
    throw new VendorRetryableError(vendorId, model, 502, `embedded:empty: ${vendorId} returned 200 with no embedding data`);
  }
  return {
    object: 'list',
    data: data.map((d, i) => ({
      object: 'embedding' as const,
      embedding: Array.isArray(d.embedding) ? d.embedding : [],
      index: typeof d.index === 'number' ? d.index : i,
    })),
    model: typeof r.model === 'string' ? r.model : model,
    ...(r.usage ? { usage: r.usage } : {}),
    raw,
  };
}

/** A vendor speaking the OpenAI `/embeddings` wire verbatim (OpenRouter, Voyage). */
export function openAIEmbeddingVendor(
  { endpoint, headers, ...module }: Omit<EmbeddingVendorModule, 'embed'> & { endpoint: string; headers?: Record<string, string> },
): EmbeddingVendorModule {
  return {
    ...module,
    async embed({ apiKey, model, input, extraBody, timeoutMs }) {
      return executeEmbeddings({
        vendorId: module.id,
        endpoint,
        apiKey,
        model,
        body: { model, input, ...(extraBody ?? {}) },
        headers,
        timeoutMs,
        parseResponse: (raw) => parseOpenAIEmbeddings(module.id, model, raw),
      });
    },
  };
}
