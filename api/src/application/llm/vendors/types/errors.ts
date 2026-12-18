/**
 * Vendor error classes — they DRIVE the cascade: the dispatcher switches on the class,
 * not on the message, so every transport throws exactly these.
 */

import type { UpstreamDiagnostic } from './diagnostics';

/**
 * What every upstream-status vendor error carries: who failed, with which status, and the
 * redacted evidence. Never thrown itself — the dispatcher switches on the subclasses below.
 */
abstract class VendorStatusError extends Error {
  /** Redacted evidence about the upstream response — see {@link UpstreamDiagnostic}.
   *  Set by the transport on its way out, absent for errors thrown before a
   *  response existed (timeout, network). */
  public diagnostic?: UpstreamDiagnostic;
  /** `vendorId` is a string label so these classes can be shared between the chat surface
   *  (`VendorId`) and the image surface (`ImageVendorId`) without the union pulling image
   *  ids into the chat registry's `Record<VendorId, VendorModule>` lookup. */
  constructor(name: string, public readonly vendorId: string, public readonly status: number, message: string) {
    super(message);
    this.name = name;
  }
}

/**
 * Recoverable error: caller should try the next model/vendor in the chain.
 * Status semantics:
 *   0           — network / fetch threw (DNS, TLS, connection reset, etc.)
 *   401, 403    — auth issue (logged to console.error and cascaded — config bug, not "bad payload")
 *   404, 408    — model removed / request timeout
 *   429         — rate limit
 *   5xx         — provider outage
 *   200 + error — provider returned a 200 with `{error: ...}` in the body or first SSE chunk
 */
export class VendorRetryableError extends VendorStatusError {
  constructor(vendorId: string, public readonly model: string, status: number, message: string) {
    super('VendorRetryableError', vendorId, status, `[${vendorId}/${model}] ${status}: ${message}`);
  }
}

/**
 * Non-recoverable error: bubbles up to the caller. Cascading won't help — the
 * payload itself is bad. Currently only HTTP 400.
 */
export class VendorFatalError extends VendorStatusError {
  constructor(vendorId: string, status: number, message: string) {
    super('VendorFatalError', vendorId, status, `[${vendorId}] ${status}: ${message}`);
  }
}

/**
 * Schema-shape rejection: the upstream refused the request because the supplied
 * `response_format.json_schema` is too complex for ITS constrained-decoding
 * engine — Gemini's "too many states for serving" / "schema is too complex" is
 * the canonical case, but OpenAI-shaped vendors emit analogous
 * `response_format.json_schema` / "schema is invalid" 400s. This is NOT a
 * malformed request (the JSON-Schema is valid) and NOT a model-health problem
 * (a different vendor with a higher/absent ceiling can serve the SAME schema),
 * so the dispatcher CASCADES on it like a retryable error — but tags the attempt
 * as `kind: 'schema'` and carries the upstream status, so that when EVERY
 * candidate rejects the same schema the proxy can surface a deterministic,
 * TERMINAL 4xx (`schema_too_complex`) instead of a misleading 429 that invites a
 * doomed retry loop. Distinct from {@link VendorFatalError} (genuine 400 bad
 * payload) and {@link VendorRetryableError} (transient/rate-limit) so the
 * dispatcher can classify it without sniffing the message a second time.
 */
export class VendorSchemaError extends VendorStatusError {
  /** `status` is the real upstream HTTP status (usually 400) before the gateway normalized
   *  it to the 422 request-error class. Surfaced as `FailoverEvent.upstreamStatus`. */
  constructor(vendorId: string, public readonly model: string, status: number, message: string) {
    super('VendorSchemaError', vendorId, status, `[${vendorId}/${model}] schema_too_complex (upstream ${status}): ${message}`);
  }
}

/**
 * Worker-runtime exhaustion: the Cloudflare Worker that's running the gateway
 * has hit its per-invocation subrequest cap (50 on free, 1000 on paid). Every
 * subsequent `fetch()` from the same isolate will throw the same error, so
 * advancing the cascade is *guaranteed* to waste 4–6 more attempts on
 * identical 0ms-failures. The dispatcher must short-circuit on this error,
 * surface a distinct envelope to the caller, and SKIP cooldown writes
 * (which are themselves subrequests that would compound the problem).
 *
 * Detected by substring match in `fetchWithVendorTimeout` because the
 * runtime's exception is a plain `Error` whose message is the only
 * machine-readable signal. The substring `Too many subrequests by single
 * Worker invocation` is the canonical phrasing as of the 2026-05-26
 * production trace `llm-2cc6ba1b-...`.
 */
export class WorkerSubrequestExhaustedError extends Error {
  constructor(public readonly vendorId: string, public readonly model: string, message: string) {
    super(`[${vendorId}/${model}] worker subrequest cap exhausted: ${message}`);
    this.name = 'WorkerSubrequestExhaustedError';
  }
}

/**
 * Thrown when an EXTERNAL AbortSignal (caller cancellation, e.g. an execution
 * cancelled mid-run) aborts the in-flight vendor fetch — distinct from the
 * per-vendor *timeout* (which is a 408 VendorRetryableError that cascades). A
 * caller cancel must STOP the cascade, not fail over to the next model and keep
 * spending — so the dispatcher treats this like WorkerSubrequestExhaustedError:
 * record the attempt and bubble up immediately.
 */
export class RequestAbortedError extends Error {
  constructor(public readonly vendorId: string, public readonly model: string) {
    super(`[${vendorId}/${model}] request aborted by caller`);
    this.name = 'RequestAbortedError';
  }
}

/** Detect Cloudflare's per-invocation subrequest cap exhaustion message.
 *  Single source of truth — the substring is also matched in tests. */
const SUBREQUEST_CAP_MARKER = 'Too many subrequests by single Worker invocation';
export function isSubrequestCapMessage(msg: string): boolean {
  return msg.includes(SUBREQUEST_CAP_MARKER);
}

/** Statuses that trigger cascade to the next model.
 *  410 (model retired) is here so a stale upstream catalog entry cannot abort
 *  the whole chain; the failed model is recorded and routing advances to a live
 *  candidate. 413 (payload/context too large) is here so a model whose context window the
 *  request exceeds (e.g. a 97K coding context hitting a 32K Cloudflare model →
 *  "exceeded this model context window limit") FAILS OVER to a bigger-window model
 *  instead of hard-failing the run. The pool is ordered big-window-first, so the
 *  cascade lands on a model that fits. */
export const CASCADE_STATUSES: ReadonlySet<number> = new Set<number>([
  404, 408, 410, 413, 429, 500, 502, 503, 504,
]);

export const AUTH_STATUSES: ReadonlySet<number> = new Set<number>([401, 403]);
