import { useEffect, useState } from 'react';
import type { BriefIssueDto } from '@builderforce/ai-brief-contract';
import { getLatestBrief } from '@/lib/aiBriefApi';
import { recordedFailure } from '@/lib/reportError';

export interface LatestBrief {
  /** The newest issue, or null when there is none or the read failed. */
  issue: BriefIssueDto | null;
  /** True until the read settles, so the card can hold its height instead of popping in. */
  loading: boolean;
}

/**
 * The newest issue for the teaser. A failure is REPORTED, and settles as "no issue":
 * the card then shows its empty state rather than disappearing.
 */
export function useLatestBrief(): LatestBrief {
  const [state, setState] = useState<LatestBrief>({ issue: null, loading: true });

  useEffect(() => {
    let live = true;
    getLatestBrief()
      .catch(recordedFailure('Loading the latest Daily AI Brief', null))
      .then((result) => { if (live) setState({ issue: result, loading: false }); });
    return () => { live = false; };
  }, []);

  return state;
}
