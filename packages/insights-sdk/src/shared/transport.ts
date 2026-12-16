/**
 * Delivery, ONCE. Replay chunks, error batches and feedback submissions all leave
 * through here: a JSON POST (keepalive, optional gzip), retried with backoff on
 * 5xx / network failure, waiting out a 429's `Retry-After`.
 *
 * Queueing is NOT here — callers queue through `@builderforce/write-outbox`
 * (`createOutbox`: ordered lanes, size/time batching, one send in flight) and call
 * {@link postWithRetry} from the outbox's `send`. This module owns only the wire.
 */

import { setUnrefTimeout } from './timers';

export interface PostOptions {
  keepalive: boolean;
  gzip: boolean;
}

export interface PostResult {
  /** HTTP status; 0 when the request never got an answer. */
  status: number;
  retryAfterMs?: number;
}

export interface BatchSink {
  post(url: string, body: string | ArrayBuffer, opts: PostOptions): Promise<PostResult>;
  sleep(ms: number): Promise<void>;
}

/** gzip a JSON string; null when the browser cannot. */
export type Compressor = (json: string) => Promise<ArrayBuffer | null>;

type GzipStreamCtor = new (format: 'gzip') => TransformStream<BufferSource, Uint8Array>;

export const gzipJson: Compressor = async (json) => {
  const Gzip = (globalThis as { CompressionStream?: GzipStreamCtor }).CompressionStream;
  if (typeof Gzip !== 'function' || typeof ReadableStream === 'undefined') return null;
  const input = new TextEncoder().encode(json);
  const stream = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(input);
      controller.close();
    },
  }).pipeThrough(new Gzip('gzip'));
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      parts.push(value);
      total += value.length;
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out.buffer;
};

/** Browsers cap the bodies of in-flight keepalive requests at 64 KiB. */
export const KEEPALIVE_MAX_BYTES = 60_000;

/** Attempts after the first before a send gives up. */
export const MAX_ATTEMPTS = 5;

/** Delay before retry `attempt` (0-based): 200 ms doubling, capped at 30 s. */
export function backoffMs(attempt: number): number {
  return Math.min(30_000, 200 * 2 ** attempt);
}

export interface JsonPostOptions {
  headers?: Record<string, string>;
  keepalive?: boolean;
  gzip?: boolean;
  credentials?: RequestCredentials;
}

/** One JSON POST through `fetchFn`. The one-shot helper for callers that need the Response (feedback). */
export function postJson(
  fetchFn: typeof fetch,
  url: string,
  body: string | ArrayBuffer,
  opts: JsonPostOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...opts.headers };
  if (opts.gzip) headers['Content-Encoding'] = 'gzip';
  const init: RequestInit = { method: 'POST', headers, body };
  if (opts.keepalive !== undefined) init.keepalive = opts.keepalive;
  if (opts.credentials) init.credentials = opts.credentials;
  return fetchFn(url, init);
}

/** `Retry-After` (seconds or an HTTP date) as milliseconds; undefined when absent or unreadable. */
export function parseRetryAfter(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}

export interface FetchSinkOptions {
  /** Injected fetch (tests / Node < 18). Defaults to the global at call time. */
  fetchFn?: typeof fetch;
  /** Sent on every request, e.g. `Authorization`. */
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
}

/** A {@link BatchSink} over `fetch`. */
export function createFetchSink(opts: FetchSinkOptions = {}): BatchSink {
  return {
    async post(url, body, { keepalive, gzip }) {
      const fetchFn = opts.fetchFn ?? globalThis.fetch;
      if (typeof fetchFn !== 'function') return { status: 0 };
      const res = await postJson(fetchFn, url, body, {
        headers: opts.headers,
        keepalive,
        gzip,
        credentials: opts.credentials,
      });
      // A minimal fetch stand-in may carry only `ok`; read it tolerantly.
      const status = typeof res.status === 'number' ? res.status : res.ok ? 200 : 500;
      return { status, retryAfterMs: parseRetryAfter(res.headers?.get?.('retry-after')) };
    },
    sleep: (ms) => new Promise((resolve) => setUnrefTimeout(resolve, ms)),
  };
}

/**
 * POST, retrying 5xx and network failure with {@link backoffMs} and a 429 after its
 * `Retry-After` (1 s when it names none), up to {@link MAX_ATTEMPTS} retries. Returns the
 * last result: the caller decides what a 413 or an exhausted 5xx means. Never throws.
 */
export async function postWithRetry(
  sink: BatchSink,
  url: string,
  body: string | ArrayBuffer,
  opts: PostOptions,
): Promise<PostResult> {
  for (let attempt = 0; ; attempt += 1) {
    let result: PostResult;
    try {
      result = await sink.post(url, body, opts);
    } catch {
      result = { status: 0 };
    }
    const throttled = result.status === 429;
    const retryable = throttled || result.status >= 500 || result.status === 0;
    if (!retryable || attempt >= MAX_ATTEMPTS) return result;
    await sink.sleep(throttled ? Math.max(0, result.retryAfterMs ?? 1000) : backoffMs(attempt));
  }
}

/** A delivery the server did not accept — carries `status`, which the outbox reads to decide retry vs refusal. */
export class DeliveryError extends Error {
  constructor(readonly status: number) {
    super(`builderforce-insights: delivery failed (HTTP ${status})`);
    this.name = 'DeliveryError';
  }
}

/** Throw a {@link DeliveryError} unless `result` is a 2xx. */
export function assertDelivered(result: PostResult): void {
  if (result.status < 200 || result.status >= 300) throw new DeliveryError(result.status);
}

/** Queue `json` with the browser's beacon; false when the page cannot (no `sendBeacon`, or it refused). */
export function sendBeaconJson(url: string, json: string): boolean {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (!nav || typeof nav.sendBeacon !== 'function') return false;
  return nav.sendBeacon(url, new Blob([json], { type: 'application/json' }));
}
