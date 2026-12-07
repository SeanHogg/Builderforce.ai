/**
 * The public API price card, read through the shared cache — the one place the card's cache key
 * and TTL live, so the route stays a thin adapter (no infrastructure import in presentation).
 */
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { apiPriceCardView, type ApiPriceCardView } from './apiPriceCard';

/** Bump when the card's SHAPE changes, so a stale cached copy is never served to a new reader. */
export const API_PRICE_CARD_CACHE_KEY = 'pricing:api-card:v2';

/** The price card, from the cache when present. The card changes only with a deploy. */
export function readApiPriceCard(env: Parameters<typeof getOrSetCached>[0]): Promise<ApiPriceCardView> {
  return getOrSetCached(env, API_PRICE_CARD_CACHE_KEY, async () => apiPriceCardView(), { kvTtlSeconds: 3600 });
}
