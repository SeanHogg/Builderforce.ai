// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useEffect, useState } from 'react';
import { loadPublicPricing, type PublicPricingContract } from '@/lib/publicPricing';

export interface PublicPricingState {
  /** The published pricing contract; null until it loads (and when it failed to). */
  pricing: PublicPricingContract | null;
  /** The load failure, so a surface can say so instead of inventing a price. */
  error: Error | null;
}

/**
 * THE read of the published pricing (`GET /api/tenants/pricing`) for every React surface —
 * the pricing page, the home pricing section, the phone offer. One in-browser request is
 * shared through `loadPublicPricing`; this hook only adds the load/cancel/error bookkeeping each
 * caller used to hand-write. Prices are never typed into copy: read them from `pricing`.
 */
export function usePublicPricing(): PublicPricingState {
  const [state, setState] = useState<PublicPricingState>({ pricing: null, error: null });

  useEffect(() => {
    let active = true;
    loadPublicPricing()
      .then((pricing) => { if (active) setState({ pricing, error: null }); })
      .catch((cause: unknown) => {
        if (active) setState({ pricing: null, error: cause instanceof Error ? cause : new Error(String(cause)) });
      });
    return () => { active = false; };
  }, []);

  return state;
}
