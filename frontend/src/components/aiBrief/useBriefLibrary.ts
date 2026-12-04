import { useCallback, useEffect, useState } from 'react';
import type { BriefItemDto } from '@builderforce/ai-brief-contract';
import { searchBriefLibrary } from '@/lib/aiBriefApi';
import { recordedFailure } from '@/lib/reportError';
import type { BriefLibraryFilters } from './briefLibraryParams';

/** Results per request (the API caps at 50). */
const PAGE_SIZE = 20;

export interface BriefLibraryResults {
  items: BriefItemDto[];
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  loadMore: () => void;
  retry: () => void;
}

/**
 * The library page for a set of filters. Changing a filter starts over from the first
 * page; "load more" appends the next one through the opaque cursor.
 */
export function useBriefLibrary({ q, category }: BriefLibraryFilters): BriefLibraryResults {
  const [items, setItems] = useState<BriefItemDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [requested, setRequested] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);

  // A new filter set restarts at page one.
  useEffect(() => { setRequested(undefined); }, [q, category]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setFailed(false);
    searchBriefLibrary({ q, category: category || undefined, cursor: requested, limit: PAGE_SIZE })
      .then((page) => {
        if (!live) return;
        setItems((prev) => (requested ? [...prev, ...page.items] : page.items));
        setCursor(page.nextCursor);
      })
      .catch((caught) => {
        recordedFailure('Searching the Daily AI Brief library', null)(caught);
        if (live) setFailed(true);
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [q, category, requested, attempt]);

  const loadMore = useCallback(() => { if (cursor) setRequested(cursor); }, [cursor]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { items, hasMore: cursor !== null, loading, failed, loadMore, retry };
}
