import { useEffect, useState } from 'react';
import { apiRequest } from './apiClient';

/**
 * The credit ESTIMATE the gateway quotes before an image or video starts
 * (`GET /llm/v1/media/estimate`, `api/.../llm/mediaEstimateRoutes.ts`). The number is the backend's
 * `credits`; this client never prices anything. A refusal or a failed read leaves it `null` and the
 * form shows no estimate. With no `model` the backend quotes the model that would serve this caller first.
 */
export type MediaEstimateQuery =
  | { kind: 'image'; images?: number; model?: string }
  | { kind: 'video'; durationSeconds: number; model?: string };

interface EstimateResponse { credits?: number | null }

/** The ONE place the estimate's path and query are spelled. */
export function mediaEstimatePath(query: MediaEstimateQuery): string {
  const params = new URLSearchParams({ kind: query.kind });
  if (query.model) params.set('model', query.model);
  if (query.kind === 'image') {
    if (query.images !== undefined) params.set('n', String(query.images));
  } else {
    params.set('seconds', String(query.durationSeconds));
  }
  return `/llm/v1/media/estimate?${params.toString()}`;
}

export async function fetchMediaCreditEstimate(query: MediaEstimateQuery): Promise<number | null> {
  const response = await apiRequest<EstimateResponse>(mediaEstimatePath(query));
  const credits = response.credits;
  return typeof credits === 'number' && Number.isFinite(credits) && credits > 0 ? credits : null;
}

/** The estimate for a request about to be made; `null` while loading, on a failure, or when none is quoted. */
export function useMediaCreditEstimate(query: MediaEstimateQuery): number | null {
  const [credits, setCredits] = useState<number | null>(null);
  const key = mediaEstimatePath(query);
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
