'use client';

import { useEffect, useState } from 'react';
import { fetchPricingContract, type PricingContract } from './pricingContract';

export interface PricingContractState {
  contract: PricingContract | null;
  /** The failure message, or null while loading / after success. */
  error: string | null;
}

/**
 * Loads `GET /api/pricing` once for the page. The page decides how to word a
 * failure, so the hook hands back the raw reason and never invents a fallback
 * number: a wrong price is worse than a missing table.
 */
export function usePricingContract(): PricingContractState {
  const [state, setState] = useState<PricingContractState>({ contract: null, error: null });

  useEffect(() => {
    let active = true;
    fetchPricingContract()
      .then((contract) => { if (active) setState({ contract, error: null }); })
      .catch((cause) => {
        if (active) setState({ contract: null, error: cause instanceof Error ? cause.message : String(cause) });
      });
    return () => { active = false; };
  }, []);

  return state;
}
