/**
 * WHAT THE OWNER SEES OF THE API WALLET: spendable balance, what live holds have set aside, and
 * the next top-up to lapse. Read-heavy (the Billing page and every top-up poll), so it goes through
 * `getOrSetCached` and is dropped by every write that moves it (`invalidateApiBalanceView` — the
 * funding writes call it directly and `afterApiSettle` calls it after each debit).
 *
 * A balance at or below zero is `blocked`: that is the gate's own reading (a hold needs the balance to
 * cover the call), shown here so the page can say why paid API calls are refused after a refund.
 */
import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { getOrSetCached } from '../../../infrastructure/cache/readThroughCache';
import { ledgerEntries } from '../../../infrastructure/database/schema';
import { API_USD } from '../../kernel/denominations';
import { HOLD_KINDS } from '../../kernel/ledgerHolds';
import { apiUsdWallet } from '../../apiWallet/apiLedger';
import { API_MIN_TOP_UP_CENTS } from '../../pricing/apiPriceCard';
import { MAXIMUM_API_TOP_UP_CENTS, apiBalanceViewCacheKey } from './apiFunding';

export interface ApiBalanceView {
  /** Spendable cents, net of live holds. Negative after a refund of money already spent. */
  balanceCents: number;
  /** Cents set aside by holds that have not lapsed (10-minute TTL). */
  holdsCents: number;
  /** True when paid API calls are refused: the balance is zero or below. */
  blocked: boolean;
  /** The soonest-lapsing top-up that still has unspent cents, or null. */
  nextExpiry: { amountCents: number; at: string } | null;
  minimumTopUpCents: number;
  maximumTopUpCents: number;
}

const CACHE_TTL_SECONDS = 30;
const EXPIRY_CANDIDATES = 5;

async function liveHoldsCents(db: Db, tenantId: number, now: Date): Promise<number> {
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${ledgerEntries.amount}), 0)` })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenantId),
      eq(ledgerEntries.denomination, API_USD),
      inArray(ledgerEntries.entryKind, [...HOLD_KINDS]),
      gt(ledgerEntries.expiresAt, now),
    ));
  return Math.max(0, -Math.round(Number(row?.total ?? 0)));
}

async function nextExpiry(db: Db, tenantId: number, now: Date): Promise<ApiBalanceView['nextExpiry']> {
  const grants = await db
    .select({ reference: ledgerEntries.reference, expiresAt: ledgerEntries.expiresAt })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenantId),
      eq(ledgerEntries.denomination, API_USD),
      eq(ledgerEntries.entryKind, 'grant'),
      gt(ledgerEntries.expiresAt, now),
    ))
    .orderBy(asc(ledgerEntries.expiresAt))
    .limit(EXPIRY_CANDIDATES);
  for (const grant of grants) {
    if (!grant.reference || !grant.expiresAt) continue;
    const remaining = await apiUsdWallet.remainingOfGrant(db, tenantId, grant.reference, now);
    if (remaining > 0) return { amountCents: remaining, at: new Date(grant.expiresAt).toISOString() };
  }
  return null;
}

export function loadApiBalanceView(env: Env, db: Db, tenantId: number, now: Date = new Date()): Promise<ApiBalanceView> {
  return getOrSetCached(env, apiBalanceViewCacheKey(tenantId), async () => {
    const [balanceCents, holdsCents, expiry] = await Promise.all([
      apiUsdWallet.balance(db, env, tenantId),
      liveHoldsCents(db, tenantId, now),
      nextExpiry(db, tenantId, now),
    ]);
    return {
      balanceCents,
      holdsCents,
      blocked: balanceCents <= 0,
      nextExpiry: expiry,
      minimumTopUpCents: API_MIN_TOP_UP_CENTS,
      maximumTopUpCents: MAXIMUM_API_TOP_UP_CENTS,
    };
  }, { kvTtlSeconds: CACHE_TTL_SECONDS });
}
