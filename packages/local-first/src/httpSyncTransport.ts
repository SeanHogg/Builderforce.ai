/**
 * HTTP adapter for `SyncTransport` (G15).
 *
 * Push POSTs the batch to `POST /api/sync/v1/push` and reads the per-event
 * receipt envelope `{ receipts: SyncReceipt[] }` — one receipt per event, keyed
 * by the store-minted UUID `eventId`. Pull POSTs `{ destination, cursor?, limit, boardIds? }`
 * to `POST /api/sync/v1/pull` and reads a `SyncPullResult`. Both routes are
 * `api/src/presentation/routes/syncRoutes.ts`; a refused request is a 400/403
 * `{ error: code }` and surfaces here as `HttpSyncTransportError` with that code
 * in `detail`.
 *
 * Fetch is injected. This module does not call the network on construction and
 * does not import the API package.
 */

import type { SyncReceipt } from './records.js';
import { parseSyncId, syncIdText } from './entityId.js';
import type { SyncPullResult, SyncPushBatch, SyncTransport, SyncTransportInit } from './sync.js';

/** Push route (`syncRoutes.ts` under `/api/sync/v1`). */
export const HTTP_SYNC_PUSH_PATH = '/api/sync/v1/push';

/** Pull route (`syncRoutes.ts` under `/api/sync/v1`). */
export const HTTP_SYNC_PULL_PATH = '/api/sync/v1/pull';

const RECEIPT_STATUSES = new Set<SyncReceipt['status']>([
  'accepted',
  'duplicate',
  'conflict',
  'rejected',
  'dependency_pending',
]);

export interface HttpSyncResponse {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
  /** Response headers (a fetch `Response` has them): the rate-limit state and `Retry-After`. */
  readonly headers?: { get(name: string): string | null };
}

/**
 * The tenant's request budget as the server's limiter reported it on the last response
 * (`X-RateLimit-Limit` / `-Remaining` / `-Reset`). Every sync request spends from the SAME bucket
 * the person's own tabs use, so a drain paces itself on this.
 */
export interface SyncRateLimit {
  readonly limit: number;
  readonly remaining: number;
  /** ISO instant the window resets, when the server said. */
  readonly resetAt?: string;
}

export interface HttpSyncRequest {
  readonly method: 'POST';
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  /** Aborts the request when the sync run loses its lease. */
  readonly signal?: AbortSignal;
}

/** Injected fetch. Tests pass a fake; a host passes its own fetch. */
export type HttpSyncFetch = (url: string, init: HttpSyncRequest) => Promise<HttpSyncResponse>;

export type HttpSyncHeaders =
  | Record<string, string>
  | (() => Record<string, string> | Promise<Record<string, string>>);

export interface HttpSyncTransportOptions {
  readonly fetch: HttpSyncFetch;
  /**
   * Absolute http(s) origin or prefix. A trailing slash is stripped and the
   * path is appended, so an origin base yields a request path of exactly
   * `/api/sync/v1/push` or `/api/sync/v1/pull`. A path-only or blank base is refused
   * before fetch is called.
   */
  readonly baseUrl: string;
  readonly headers?: HttpSyncHeaders;
  /** Every response that carries the limiter's headers reports them here (a drain's pacing). */
  readonly onRateLimit?: (limit: SyncRateLimit) => void;
}

export class HttpSyncTransportError extends Error {
  readonly code: string;
  readonly status: number;
  readonly url: string;
  /** The server's refusal code (`{ error }` body) when it sent one. */
  readonly detail?: string;
  /** A 429's `Retry-After`, in ms: do not send again before it. */
  readonly retryAfterMs?: number;

  constructor(code: string, status: number, url: string, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'HttpSyncTransportError';
    this.code = code;
    this.status = status;
    this.url = url;
    if (detail) this.detail = detail;
  }
}

/** The server's answer to a push the caller's role may not make (`mayBindSyncDestination`). */
export function isBindRefusal(error: unknown): boolean {
  return error instanceof HttpSyncTransportError && error.status === 403 && error.detail === 'destination_bind_forbidden';
}

/** The `{ error }` code of a refused request, when the body carries one. */
async function refusalCode(response: HttpSyncResponse): Promise<string | undefined> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // A non-JSON error body has no code to report; the status still does.
    return undefined;
  }
  const error = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
  return typeof error === 'string' && error !== '' ? error : undefined;
}

function resolveUrl(baseUrl: string, path: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) {
    throw new HttpSyncTransportError('sync_base_url_required', 0, baseUrl);
  }
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

async function resolveHeaders(headers: HttpSyncHeaders | undefined): Promise<Record<string, string>> {
  const provided = typeof headers === 'function' ? await headers() : headers;
  const merged: Record<string, string> = {};
  if (provided) {
    for (const [key, value] of Object.entries(provided)) {
      if (key.toLowerCase() === 'content-type') continue;
      if (typeof value !== 'string') continue;
      merged[key] = value;
    }
  }
  if (!Object.keys(merged).some((key) => key.toLowerCase() === 'accept')) {
    merged.accept = 'application/json';
  }
  merged['content-type'] = 'application/json';
  return merged;
}

/**
 * A `Retry-After` header in ms: delta-seconds (what our limiter sends, `rateLimitResponse.ts`) or
 * an HTTP-date (RFC 9110 §10.2.3 allows both; a proxy in front of the API may send one). A past
 * date is 0. Anything unreadable is undefined, and the drain then waits its own default.
 */
export function parseRetryAfter(header: string | null | undefined, now: number): number | undefined {
  if (header === null || header === undefined || header.trim() === '') return undefined;
  const text = header.trim();
  // Capped: a wrong or hostile header must not park sync for days (or overflow a timer).
  if (/^\d+(\.\d+)?$/.test(text)) return Math.min(MAX_RETRY_AFTER_MS, Math.ceil(Number(text) * 1000));
  const at = Date.parse(text);
  return Number.isFinite(at) ? Math.min(MAX_RETRY_AFTER_MS, Math.max(0, at - now)) : undefined;
}

/** The longest wait a `Retry-After` may impose: an hour. */
export const MAX_RETRY_AFTER_MS = 60 * 60 * 1000;

/** The tenant limiter's `X-RateLimit-*` headers (`rateLimitMiddleware.ts`), when the response carries them. */
function readRateLimit(response: HttpSyncResponse): SyncRateLimit | undefined {
  const limit = Number(response.headers?.get('x-ratelimit-limit'));
  const remaining = Number(response.headers?.get('x-ratelimit-remaining'));
  if (!response.headers || !Number.isFinite(limit) || !Number.isFinite(remaining) || limit <= 0) return undefined;
  const resetAt = response.headers.get('x-ratelimit-reset') ?? undefined;
  return { limit, remaining, ...(resetAt ? { resetAt } : {}) };
}

async function postJson(
  options: HttpSyncTransportOptions,
  path: string,
  body: unknown,
  init: SyncTransportInit | undefined,
): Promise<{ url: string; parsed: unknown }> {
  const url = resolveUrl(options.baseUrl, path);
  const response = await options.fetch(url, {
    method: 'POST',
    headers: await resolveHeaders(options.headers),
    body: JSON.stringify(body),
    ...(init?.signal ? { signal: init.signal } : {}),
  });
  const limit = readRateLimit(response);
  if (limit) options.onRateLimit?.(limit);
  if (!response.ok) {
    const error = new HttpSyncTransportError('sync_http_status', response.status, url, await refusalCode(response));
    const retryAfterMs = response.status === 429 ? parseRetryAfter(response.headers?.get('retry-after'), Date.now()) : undefined;
    if (retryAfterMs !== undefined) Object.assign(error, { retryAfterMs });
    throw error;
  }
  try {
    return { url, parsed: await response.json() };
  } catch {
    throw new HttpSyncTransportError('sync_response_not_json', response.status, url);
  }
}

function readReceipt(value: unknown, url: string): SyncReceipt {
  if (typeof value !== 'object' || value === null) {
    throw new HttpSyncTransportError('sync_receipts_invalid', 200, url);
  }
  const row = value as Record<string, unknown>;
  if (typeof row.eventId !== 'string' || row.eventId === '') {
    throw new HttpSyncTransportError('sync_receipts_invalid', 200, url);
  }
  if (typeof row.status !== 'string' || !RECEIPT_STATUSES.has(row.status as SyncReceipt['status'])) {
    throw new HttpSyncTransportError('sync_receipts_invalid', 200, url);
  }
  if (typeof row.receivedAt !== 'string') {
    throw new HttpSyncTransportError('sync_receipts_invalid', 200, url);
  }
  const receipt: SyncReceipt = {
    eventId: row.eventId,
    status: row.status as SyncReceipt['status'],
    receivedAt: row.receivedAt,
  };
  // The receipt keeps what the wire said: `syncId` (a number or decimal text) and `serverId` (text,
  // or a number — which used to be dropped silently, so the device never learned the entity was
  // imported). The coordinator reads `syncId ?? serverId` through `parseSyncId`.
  // An EXPLICIT null is kept: the server is saying `serverId` is not a SyncId (a run step).
  const syncId = parseSyncId(row.syncId);
  if (row.syncId === null) receipt.syncId = null;
  else if (syncId !== null) receipt.syncId = syncId;
  if (typeof row.serverId === 'string' && row.serverId !== '') receipt.serverId = row.serverId;
  else {
    const numeric = parseSyncId(row.serverId);
    if (numeric !== null) receipt.serverId = syncIdText(numeric);
  }
  if (typeof row.serverVersion === 'number' && Number.isFinite(row.serverVersion)) {
    receipt.serverVersion = row.serverVersion;
  } else if (row.serverVersion !== undefined) {
    throw new HttpSyncTransportError('sync_receipts_invalid', 200, url);
  }
  if (typeof row.detail === 'string') receipt.detail = row.detail;
  return receipt;
}

function readReceipts(body: unknown, url: string): SyncReceipt[] {
  const list = Array.isArray(body)
    ? body
    : typeof body === 'object' && body !== null && Array.isArray((body as { receipts?: unknown }).receipts)
      ? (body as { receipts: unknown[] }).receipts
      : null;
  if (!list) throw new HttpSyncTransportError('sync_receipts_invalid', 200, url);
  return list.map((row) => readReceipt(row, url));
}

function readPull(body: unknown, url: string): SyncPullResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpSyncTransportError('sync_pull_invalid', 200, url);
  }
  const row = body as Record<string, unknown>;
  const resnapshot = row.resnapshotRequired === true;
  if (row.records === undefined) {
    if (!resnapshot) throw new HttpSyncTransportError('sync_pull_invalid', 200, url);
    return { records: [], resnapshotRequired: true };
  }
  if (!Array.isArray(row.records)) throw new HttpSyncTransportError('sync_pull_invalid', 200, url);
  const result: SyncPullResult = { records: row.records.slice() };
  if (resnapshot) result.resnapshotRequired = true;
  if (typeof row.cursor === 'string') result.cursor = row.cursor;
  else if (row.cursor !== undefined && row.cursor !== null) {
    throw new HttpSyncTransportError('sync_pull_invalid', 200, url);
  }
  return result;
}

/**
 * A `SyncTransport` that posts push batches and pull inputs through the
 * injected fetch. Construction does not call fetch.
 */
export function createHttpSyncTransport(options: HttpSyncTransportOptions): SyncTransport {
  return {
    async push(batch: SyncPushBatch, init?: SyncTransportInit): Promise<SyncReceipt[]> {
      const { url, parsed } = await postJson(options, HTTP_SYNC_PUSH_PATH, batch, init);
      return readReceipts(parsed, url);
    },
    async pull(input, init): Promise<SyncPullResult> {
      const wire = {
        destination: input.destination,
        limit: input.limit,
        ...(input.cursor !== undefined ? { cursor: input.cursor } : {}),
        ...(input.boardIds !== undefined ? { boardIds: [...input.boardIds] } : {}),
      };
      const { url, parsed } = await postJson(options, HTTP_SYNC_PULL_PATH, wire, init);
      return readPull(parsed, url);
    },
  };
}
