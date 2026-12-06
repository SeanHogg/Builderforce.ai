import { useEffect, useState } from 'react';
import { apiPricingApi, type ApiPriceCard } from './apiPricingClient';
import { getOrSetClientCached } from '@/infrastructure/http/readThrough';
import { faultMessage } from './apiClient';

const CACHE_KEY = 'api-price-card';

/** The public API price card, read once per tab. `error` carries the failure the page shows. */
export function useApiPriceCard(): { card: ApiPriceCard | null; error: string | null } {
  const [card, setCard] = useState<ApiPriceCard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getOrSetClientCached(CACHE_KEY, () => apiPricingApi.card())
      .then((value) => { if (live) setCard(value); })
      .catch((cause: unknown) => { if (live) setError(faultMessage(cause, '')); });
    return () => { live = false; };
  }, []);

  return { card, error };
}
