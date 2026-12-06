/**
 * THE API'S MONTHLY COUNTERS — two cheap running totals, never a `COUNT(*)` per call.
 *
 *  - the tenant's request count this calendar month: it decides which VOLUME TIER a call's request
 *    fee comes from (`apiPriceCard.apiRequestFeeMillicents`);
 *  - an API key's spend this calendar month, in `api_usd` cents: it is what `monthly_budget_cents`
 *    is checked against.
 *
 * Both are KV counters (`kernel/kvCounter.ts`) that expire after the month turns. KV is eventually
 * consistent: a concurrent burst can lose an increment, so a tier boundary or a budget can be
 * crossed a few calls late. That is the right trade for a pricing tier and a soft budget; the
 * money itself is the ledger, which is exact.
 */
import type { Env } from '../../env';
import { bumpKvCounter, readKvCounter, secondsUntilNextUtcMonth, utcMonthKey } from '../kernel/kvCounter';

export const apiRequestCountKey = (tenantId: number, now?: Date): string => `api-requests:${utcMonthKey(now)}:${tenantId}`;
export const apiKeySpendKey = (keyId: string, now?: Date): string => `api-key-spend:${utcMonthKey(now)}:${keyId}`;

/** The 1-based ordinal the NEXT request of this tenant would have this month (read only). */
export async function peekNextRequestNumber(env: Env | undefined, tenantId: number): Promise<number> {
  return (await readKvCounter(env, apiRequestCountKey(tenantId))) + 1;
}

/** Count one request for the tenant this month; returns the request's 1-based ordinal. */
export async function countApiRequest(env: Env | undefined, tenantId: number): Promise<number> {
  const next = await bumpKvCounter(env, apiRequestCountKey(tenantId), 1, secondsUntilNextUtcMonth(), 'countApiRequest');
  // With no KV bound the counter is inert (returns 0): the call is the first of its tier.
  return Math.max(1, next);
}

/** Cents this API key has been charged this calendar month. */
export const readKeySpentCents = (env: Env | undefined, keyId: string): Promise<number> =>
  readKvCounter(env, apiKeySpendKey(keyId));

/** Add a settled call's cents to its key's month total. */
export async function addKeySpentCents(env: Env | undefined, keyId: string, cents: number): Promise<void> {
  if (cents <= 0) return;
  await bumpKvCounter(env, apiKeySpendKey(keyId), cents, secondsUntilNextUtcMonth(), 'addKeySpentCents');
}

/** First instant of the next UTC month (ISO) — when a key's monthly budget resets. */
export function nextMonthResetIso(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
}
