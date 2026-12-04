import { useCallback, useEffect, useState } from 'react';
import type { BriefIssueSummaryDto } from '@builderforce/ai-brief-contract';
import { listBriefs } from '@/lib/aiBriefApi';
import { recordedFailure } from '@/lib/reportError';

export interface BriefArchive {
  issues: BriefIssueSummaryDto[];
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  loadMore: () => void;
}

/** Recent issues, newest first, appended page by page through the opaque cursor. */
export function useBriefArchive(): BriefArchive {
  const [issues, setIssues] = useState<BriefIssueSummaryDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [requested, setRequested] = useState<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setFailed(false);
    listBriefs(requested)
      .then((page) => {
        if (!live) return;
        setIssues((prev) => (requested ? [...prev, ...page.issues] : page.issues));
        setCursor(page.nextCursor);
      })
      .catch((caught) => {
        recordedFailure('Loading the Daily AI Brief archive', null)(caught);
        if (live) setFailed(true);
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [requested]);

  const loadMore = useCallback(() => {
    if (cursor) setRequested(cursor);
  }, [cursor]);

  return { issues, hasMore: cursor !== null, loading, failed, loadMore };
}
