'use client';

import { useMemo } from 'react';
import type { ApiPriceCard } from '@/lib/apiPricingClient';
import type { PricingContract } from '@/lib/pricingContract';
import { useApiPriceCard } from '@/lib/useApiPriceCard';
import { usePricingContract } from '@/lib/usePricingContract';
import { resolvePriceScope, type PriceScope, type PriceScopeInput } from './priceScope';

export interface ComparePricingState {
  /** What to compare, or `null` when nothing in scope has a researched price. */
  scope: PriceScope | null;
  /** Builderforce's own documents; `null` until loaded (or when the request failed). */
  contract: PricingContract | null;
  card: ApiPriceCard | null;
  /** The failure reason of whichever document this scope needs, or `null`. */
  error: string | null;
}

/**
 * Everything a price table needs. Competitor rows are bundled, so only
 * Builderforce's column is ever requested: `GET /api/pricing` for subscription
 * scopes, `GET /api/pricing/api` for the gateway arena. Both reuse the shared
 * single-flight reads, so several tables on one page cost one request each.
 *
 * Never returns a fallback figure: a document that has not loaded is `null`,
 * and the table shows a dash for it.
 */
export function useComparePricing(input: PriceScopeInput): ComparePricingState {
  const { arena, competitor } = input;
  const scope = useMemo(() => resolvePriceScope({ arena, competitor }), [arena, competitor]);
  const { contract, error: contractError } = usePricingContract();
  const { card, error: cardError } = useApiPriceCard(scope?.mode === 'gateway');
  return {
    scope,
    contract,
    card,
    error: scope?.mode === 'gateway' ? cardError : contractError,
  };
}
