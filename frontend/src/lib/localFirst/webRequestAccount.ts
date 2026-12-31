// No `'use client'`: a plain module, guarded on `window` by `./webRequestGate`.
/**
 * THE web gate ENFORCED for one API request, and the account of what it decided. Light (no store, no boot), so
 * `apiClient` calls it synchronously on every request: a refusal is a `PlatformAccessDenied` even on a page whose
 * policy chunk was never downloaded. `./platformPolicy` records its own guarded fetch in the same account.
 */
import { PlatformAccessDenied, type PlatformRequestRecord } from '@builderforce/local-first';
import { webApiRequestRefusal } from './webRequestGate';

/** Bounded ring of recent decisions — the runtime request account (G27). */
const requests: PlatformRequestRecord[] = [];
const totals = { attempted: 0, blocked: 0 };
const REQUEST_RING = 1_000;

export function recordPlatformRequest(record: PlatformRequestRecord): void {
  totals[record.outcome] += 1;
  requests.push(record);
  if (requests.length > REQUEST_RING) requests.splice(0, requests.length - REQUEST_RING);
}

/** Attempted/blocked counts plus the recent decisions, for diagnostics and tests. */
export function webPlatformRequestAccount(): { attempted: number; blocked: number; recent: readonly PlatformRequestRecord[] } {
  return { ...totals, recent: [...requests] };
}

/** Test hook: reset the accounting without touching the policy itself. */
export function resetWebPlatformRequestAccount(): void {
  totals.attempted = 0;
  totals.blocked = 0;
  requests.length = 0;
}

/**
 * {@link webApiRequestRefusal}, enforced: throws {@link PlatformAccessDenied} — before
 * the request exists — and records the block. `apiClient`'s transport calls this for
 * every request; a caller that treats its feature as best-effort (memory recall, the
 * personality block) already turns the throw into "nothing", so Local only shows no
 * error for them.
 */
export function assertWebApiRequest(input: string, method: string, credentialed: boolean): void {
  const refused = webApiRequestRefusal(input, method, credentialed);
  if (!refused) return;
  recordPlatformRequest({ capability: refused, url: input, outcome: 'blocked', at: new Date().toISOString() });
  throw new PlatformAccessDenied(refused);
}
