/**
 * Dispatch contract — attempt records, params/result shapes and the exhaustion
 * error the cascade walk ({@link ./dispatch}) produces.
 */

import type { AccountScopeParams } from '../accountFailure';
import type {
  VendorCallParams,
  VendorCallResult,
  VendorEnv,
  VendorId,
  VendorStreamResult,
  UpstreamDiagnostic,
} from '../types';

export type DispatchBody = Omit<VendorCallParams, 'apiKey' | 'model'>;

export interface DispatchAttempt {
  model: string;
  vendor: VendorId;
  status: number;
  error: string;
  /** Wall-clock time spent on this attempt, ms (diagnostic tracing). */
  durationMs?: number;
  /** Coarse failure class — rate_limit | timeout | auth | server_error |
   *  client_error | schema | network (diagnostic tracing). Derived from status +
   *  error, except `schema` which is set explicitly for a {@link VendorSchemaError}. */
  kind?: string;
  /** Stable machine-readable cause slug when one applies (e.g. `schema_too_complex`).
   *  Lets consumers branch on structured data instead of regex-sniffing the message. */
  reason?: string;
  /** The REAL upstream HTTP status before the gateway normalized it into its own
   *  class (e.g. a Gemini schema 400 normalized to the 422 request-error class is
   *  recorded here as `400`). Absent when `status` already IS the upstream status. */
  upstreamStatus?: number;
  /** Redacted upstream evidence (endpoint, correlation headers, edge-block flag).
   *  Absent when the attempt failed before a response existed. */
  diagnostic?: UpstreamDiagnostic;
}

/** The redacted diagnostic a thrown vendor error carries, when it carries one. */
export function diagnosticOf(err: unknown): { diagnostic?: UpstreamDiagnostic } {
  const d = (err as { diagnostic?: UpstreamDiagnostic }).diagnostic;
  return d ? { diagnostic: d } : {};
}

/**
 * Coarse failure class for one attempt — populates `DispatchAttempt.kind` and,
 * rolled up, the trace's `classification`. Mirrors the buckets a consumer sees
 * in the failover breakdown. Derived from HTTP status, with an error-text
 * fallback for the status-0 (network / thrown-before-response) case so timeouts
 * stay distinguishable from generic network failures.
 */
export function kindForStatus(status: number, error?: string): string {
  if (status === 429) return 'rate_limit';
  if (status === 408) return 'timeout';
  if (status === 401 || status === 403) return 'auth';
  if (status >= 500) return 'server_error';
  if (status >= 400) return 'client_error';
  if (error && /timed?\s*out|timeout|aborted/i.test(error)) return 'timeout';
  return 'network';
}

/**
 * Thrown when every candidate in the cascade fails. Carries the structured
 * `attempts[]` so the orchestrator can record per-vendor cooldowns *before*
 * surfacing the 429 to the caller — without this the dispatcher's failure
 * record is lost in `Error.message`.
 */
export class CascadeExhaustedError extends Error {
  constructor(
    kind: 'json' | 'stream',
    public readonly attempts: ReadonlyArray<DispatchAttempt>,
    public readonly skippedNoKey: ReadonlyArray<string>,
    public readonly skippedNoStream: ReadonlyArray<string> = [],
    /** Candidates skipped by the mid-cascade cooldown re-check. Named in the message
     *  because "0 attempts" with nothing else said reads as a bug in the composer. */
    public readonly skippedCooled: ReadonlyArray<string> = [],
    /** Candidates whose vendor declares `requiresLocalEgress` while this tenant has no
     *  runtime online. Named separately because the remedy is "connect a runtime", not
     *  "reconnect the account" — the credential was never even presented. */
    public readonly skippedNoEgress: ReadonlyArray<string> = [],
    /** Candidates the catalog declares text-only, skipped because the request carries
     *  image input (see `capabilityGate.ts`). */
    public readonly skippedNoVision: ReadonlyArray<string> = [],
    /** Candidates on a connected account that already failed at the account level earlier
     *  in this cascade (`accountFailure.ts`) — the earlier attempt carries the reason. */
    public readonly skippedAccountFailed: ReadonlyArray<string> = [],
  ) {
    const summary = attempts.map((a) => `${a.vendor}/${a.model}=${a.status}`).join(', ');
    const noKey = skippedNoKey.length    > 0 ? ` (skipped no-key: ${skippedNoKey.join(', ')})` : '';
    const noStr = skippedNoStream.length > 0 ? ` (skipped no-stream: ${skippedNoStream.join(', ')})` : '';
    const cooled = skippedCooled.length  > 0 ? ` (skipped cooled: ${skippedCooled.join(', ')})` : '';
    const noEgr = skippedNoEgress.length > 0 ? ` (skipped no-local-egress: ${skippedNoEgress.join(', ')})` : '';
    const noVis = skippedNoVision.length > 0 ? ` (skipped no-vision: ${skippedNoVision.join(', ')})` : '';
    const acct  = skippedAccountFailed.length > 0 ? ` (skipped account-failed: ${skippedAccountFailed.join(', ')})` : '';
    const head  = kind === 'stream' ? 'AI streaming vendor cascade exhausted' : 'AI vendor cascade exhausted';
    super(`${head} (${attempts.length} attempts: ${summary})${noKey}${noStr}${cooled}${noEgr}${noVis}${acct}`);
    this.name = 'CascadeExhaustedError';
  }
}

/** `AccountScopeParams`: which vendors are ONE connected account, and whose quota is
 *  shared — so an account-level failure skips its remaining models (`accountFailure.ts`). */
export interface DispatchParams extends DispatchBody, AccountScopeParams {
  env: VendorEnv;
  modelChain: string[];
  /**
   * Defence-in-depth re-check: is this (vendor, model) cooled RIGHT NOW?
   *
   * The chain is filtered against cooldowns once, when it is composed. A cascade
   * then takes seconds — a slow vendor timeout is 15s on its own — during which a
   * concurrent request can cool a candidate this one is still about to try. Without
   * a re-check the cascade walks knowingly into it, spends the timeout, and cools it
   * a second time.
   *
   * Supplied by the CALLER (the proxy) rather than read here, because the cooldown
   * store imports this module and the reverse import would be a cycle. Absent = no
   * re-check, which is the pre-existing behaviour. Consulted only from the SECOND
   * candidate onward: the first has just been filtered, so a re-read there is pure
   * cost.
   */
  isCooled?: (vendor: VendorId, model: string) => Promise<boolean>;
  /**
   * Handed each attempt's upstream response headers, named by the candidate that drew
   * them — the account-quota read (`providerHeadroom.ts`). `dispatchInternal` turns it
   * into the per-attempt {@link VendorCallParams.observeHeaders}. Absent = unread.
   */
  onUpstreamHeaders?: (model: string, vendor: VendorId, headers: Headers) => void;
}

export interface DispatchResult extends VendorCallResult {
  modelUsed: string;
  vendorUsed: VendorId;
  attempts: DispatchAttempt[];
}

export interface StreamDispatchResult extends VendorStreamResult {
  modelUsed: string;
  vendorUsed: VendorId;
  attempts: DispatchAttempt[];
}
