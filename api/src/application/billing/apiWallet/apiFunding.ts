/**
 * THE FUNDING FACTS of the API wallet that are not prices: the top-up's purchase kind and expiry, the
 * upper bound of one top-up, the reference prefix auto-reload credits carry, and the cached balance
 * view's key. The wallet itself is `apiWallet/apiLedger.apiUsdWallet` (one `prepaidBalance`, shared
 * with the charge path) and the floor of a top-up is the price card's `API_MIN_TOP_UP_CENTS`; nothing
 * here restates either.
 */
import type { Env } from '../../../env';
import { invalidateCached } from '../../../infrastructure/cache/readThroughCache';

/** The `purchaseKind` stamped on an API top-up session: its `ONE_OFF_SETTLERS` / reverser key. */
export const API_TOP_UP_KIND = 'api_usd';

/** Months a top-up lasts before the unspent remainder lapses. */
export const API_TOP_UP_EXPIRY_MONTHS = 12;

/** The largest single top-up, in cents. A typo in an amount field is not a five-figure charge. */
export const MAXIMUM_API_TOP_UP_CENTS = 500_000;

/** Reference prefix of an auto-reload credit; the monthly ceiling sums the grants carrying it. */
export const API_RELOAD_REFERENCE_PREFIX = 'api-usd:reload:';

export const apiBalanceViewCacheKey = (tenantId: number): string => `api-usd:view:t:${tenantId}`;

/** Drop the cached balance view of a tenant: call after any write the view shows. */
export function invalidateApiBalanceView(env: Env, tenantId: number): Promise<void> {
  return invalidateCached(env, apiBalanceViewCacheKey(tenantId));
}
