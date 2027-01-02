import { useEffect, useState } from 'react';
import { apiPricingApi, type ApiPriceCard } from './apiPricingClient';
import { getOrSetClientCached } from '@/infrastructure/http/readThrough';
import { faultMessage } from './apiClient';

const CACHE_KEY = 'api-price-card';

/**
 * The public API price card, read once per tab. `error` carries the failure the page shows.
 * `enabled: false` reads nothing (a surface that only sometimes needs the card still calls the hook).
 */
export function useApiPriceCard(enabled = true): { card: ApiPriceCard | null; error: string | null } {
  const [card, setCard] = useState<ApiPriceCard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    getOrSetClientCached(CACHE_KEY, () => apiPricingApi.card(), { shared: true })
      .then((value) => { if (live) setCard(value); })
      .catch((cause: unknown) => { if (live) setError(faultMessage(cause, '')); });
    return () => { live = false; };
  }, [enabled]);

  return { card, error };
}
