/**
 * THE KV COUNTER — a cheap, best-effort running total under one key with a TTL.
 *
 * The guest allowances count per UTC day; the API's volume tier counts requests per calendar
 * month and each API key's budget sums cents per calendar month. All three are the same
 * read-add-write on `AUTH_CACHE_KV`, so it is written once here and the callers only choose the
 * key and the TTL. It is deliberately NOT a ledger: KV is eventually consistent and a
 * read-modify-write can lose a concurrent increment, which is right for an abuse backstop, a
 * pricing tier boundary and a soft budget, and wrong for money — money is `ledger_entries`.
 *
 * Never throws: with no KV bound it reads 0 and writes nothing; a failed write is reported.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { Env } from '../../env';

/** The counter's value (0 when KV is unbound, the key is unset or unreadable). */
export async function readKvCounter(env: Env | undefined, key: string): Promise<number> {
  const kv = env?.AUTH_CACHE_KV;
  if (!kv) return 0;
  const raw = await kv.get(key).catch(() => null);
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) ? n : 0;
}

/** Add `by` to a counter that expires `ttlSeconds` after this write; returns the new value. */
export async function bumpKvCounter(
  env: Env | undefined,
  key: string,
  by: number,
  ttlSeconds: number,
  operation = 'bumpKvCounter',
): Promise<number> {
  const kv = env?.AUTH_CACHE_KV;
  if (!kv) return 0;
  const next = (await readKvCounter(env, key)) + by;
  await kv
    .put(key, String(next), { expirationTtl: Math.max(60, Math.ceil(ttlSeconds)) })
    .catch((error) => {
      reportCaughtError(error, { source: 'application/kernel/kvCounter.ts', operation });
    });
  return next;
}

/** UTC calendar-month key `YYYYMM`. */
export function utcMonthKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7).replace('-', '');
}

/** Seconds until the first instant of the next UTC month, plus a day of slack so a counter
 *  read in the last minute of a month still exists to be read. */
export function secondsUntilNextUtcMonth(now: Date = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return Math.ceil((next - now.getTime()) / 1000) + 24 * 3600;
}
