import { useCallback, useState } from 'react';
import { useToast } from '@/components/ToastProvider';
import { useLatestCallback } from '@/hooks/useLatestCallback';
import { collectionsApi } from '@/lib/collectionsApi';
import type { BulkEntityKey } from './descriptor';
import type { BulkAction, BulkResult, BulkSkipReason } from './collectionTypes';
import { useBulkResult, type BulkUndoPorts } from './useBulkResult';

/**
 * useBulkAction — the ONE-request bulk mutation every Collection shares
 * (PRD 47 §3.1). It issues a single `collectionsApi.bulk` call regardless of
 * the id count (the F6 429 was a per-id fan-out), then refetches the page,
 * clears the selection, and surfaces a toast with the succeeded/skipped counts
 * and the skip reasons expandable. What the entity can take back has an Undo
 * in that toast (`useBulkResult`). A dry run only answers: nothing was done, so nothing is said.
 */
export interface RunBulkOptions {
  action: BulkAction;
  ids: string[];
  targetId?: string;
  dryRun?: boolean;
  /** Labels for the toast's expandable skip reasons. */
  labelFor?: (id: string) => string;
}

export interface BulkActionApi {
  run: (opts: RunBulkOptions) => Promise<BulkResult | null>;
  busy: boolean;
  /** The last result's skip reasons, for the expandable toast. */
  lastSkipped: { id: string; reason: BulkSkipReason }[];
}

export function useBulkAction(
  entity: BulkEntityKey,
  opts: BulkUndoPorts & {
    clearSelection: () => void;
    /** See `CollectionDescriptor.refuseMerge`. */
    refuseMerge?: ((ids: string[]) => Promise<string | null>) | undefined;
  },
): BulkActionApi {
  const toast = useToast();
  const [lastSkipped, setLastSkipped] = useState<{ id: string; reason: BulkSkipReason }[]>([]);
  const refetch = useLatestCallback(opts.refetch);
  const clearSelection = useLatestCallback(opts.clearSelection);
  const { refuseMerge, undoMerge, cameBack } = opts;
  const { tell, attempt, busy } = useBulkResult(entity, { refetch, undoMerge, cameBack });

  const run = useCallback((o: RunBulkOptions): Promise<BulkResult | null> => attempt(async () => {
    if (o.action === 'merge' && !o.dryRun && refuseMerge) {
      const why = await refuseMerge([...new Set([...o.ids, ...(o.targetId ? [o.targetId] : [])])]);
      if (why !== null) {
        toast.error(why);
        return null;
      }
    }
    const result = await collectionsApi.bulk(entity, {
      action: o.action,
      ids: o.ids,
      targetId: o.targetId,
      dryRun: o.dryRun,
    });
    if (o.dryRun) return result;
    setLastSkipped(result.skipped);
    tell(result, o);
    refetch();
    clearSelection();
    return result;
  }), [attempt, clearSelection, entity, refetch, refuseMerge, tell, toast]);

  return { run, busy, lastSkipped };
}
