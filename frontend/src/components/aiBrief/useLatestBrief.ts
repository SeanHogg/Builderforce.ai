import { useEffect, useState } from 'react';
import type { BriefIssueDto } from '@builderforce/ai-brief-contract';
import { getLatestBrief } from '@/lib/aiBriefApi';
import { recordedFailure } from '@/lib/reportError';

/**
 * The newest issue for the teaser, or null when there is none or the read failed.
 * A failure is REPORTED (the teaser is optional, so it renders nothing rather than an error).
 */
export function useLatestBrief(): BriefIssueDto | null {
  const [issue, setIssue] = useState<BriefIssueDto | null>(null);

  useEffect(() => {
    let live = true;
    getLatestBrief()
      .catch(recordedFailure('Loading the latest Daily AI Brief', null))
      .then((result) => { if (live) setIssue(result); });
    return () => { live = false; };
  }, []);

  return issue;
}
