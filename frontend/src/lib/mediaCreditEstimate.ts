import { useEffect, useState } from 'react';
import { apiRequest } from './apiClient';

/**
 * The credit ESTIMATE the gateway quotes before an image or video starts (§2.1). The number is the
 * backend's `creditsEstimate`; this client never prices anything. A refusal or a gateway that does
 * not quote yet leaves it `null` and the form shows no estimate.
 */
export type MediaEstimateQuery =
  | { kind: 'image'; size: string }
  | { kind: 'video'; durationSeconds: number; aspectRatio: string };

interface EstimateResponse { creditsEstimate?: number | null }

function estimatePath(query: MediaEstimateQuery): string {
  if (query.kind === 'image') return `/llm/v1/images/estimate?size=${encodeURIComponent(query.size)}`;
  return `/llm/v1/videos/estimate?duration=${query.durationSeconds}&aspect_ratio=${encodeURIComponent(query.aspectRatio)}`;
}

export async function fetchMediaCreditEstimate(query: MediaEstimateQuery): Promise<number | null> {
  const response = await apiRequest<EstimateResponse>(estimatePath(query));
  const credits = response.creditsEstimate;
  return typeof credits === 'number' && Number.isFinite(credits) && credits > 0 ? credits : null;
}

/** The estimate for a request about to be made; `null` while loading, on a failure, or when none is quoted. */
export function useMediaCreditEstimate(query: MediaEstimateQuery): number | null {
  const [credits, setCredits] = useState<number | null>(null);
  const key = estimatePath(query);
  useEffect(() => {
    let cancelled = false;
    setCredits(null);
    // `apiRequest` has already reported a failed read; the form only needs to know there is no figure.
    fetchMediaCreditEstimate(query).then(
      (value) => { if (!cancelled) setCredits(value); },
      () => { if (!cancelled) setCredits(null); },
    );
    return () => { cancelled = true; };
    // `key` encodes every field of `query`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return credits;
}
