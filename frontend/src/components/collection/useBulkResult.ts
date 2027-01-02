import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/ToastProvider';
import { useLatestCallback } from '@/hooks/useLatestCallback';
import { collectionsApi } from '@/lib/collectionsApi';
import { BULK_CAPABILITIES, type BulkEntityKey } from './descriptor';
import type { BulkResult } from './collectionTypes';

/** How long a toast with an Undo stays: long enough to read it and decide. */
const UNDO_MS = 12_000;

export interface BulkUndoPorts {
  /** The list is read again after an Undo. */
  refetch: () => void;
  /** See `CollectionDescriptor.undoMerge`. */
  undoMerge?: ((targetId: string, mergeIds: string[]) => Promise<void>) | undefined;
  /** See `CollectionDescriptor.cameBack`. */
  cameBack?: ((ids: string[]) => void) | undefined;
}

export interface TellOptions {
  /** What a merge went into. */
  targetId?: string | undefined;
  /** Labels for the toast's expandable skip reasons. */
  labelFor?: ((id: string) => string) | undefined;
}

export interface BulkResultTeller {
  /** Says what was done, whether to many records at once or to one from its own menu, with an Undo where there is a way back. */
  tell: (result: BulkResult, opts?: TellOptions) => void;
  /** Does `work`, and says so when it failed (null). */
  attempt: <T>(work: () => Promise<T>) => Promise<T | null>;
  /** `attempt` is at work. */
  busy: boolean;
}

/** WHAT WAS DONE TO RECORDS, TOLD WITH ITS UNDO: the one toast for it. */
export function useBulkResult(entity: BulkEntityKey, ports: BulkUndoPorts): BulkResultTeller {
  const t = useTranslations('common.collection');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // An Undo can be pressed long after the render its toast came from.
  const refetch = useLatestCallback(ports.refetch);
  const { undoMerge, cameBack } = ports;

  const attempt = useCallback(async <T,>(work: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    try {
      return await work();
    } catch {
      // The transport has reported it.
      toast.error(t('bulkFailed'));
      return null;
    } finally {
      setBusy(false);
    }
  }, [t, toast]);

  /** What was done, with its skip reasons, and the way back where there is one. */
  const say = useCallback((result: BulkResult, labelFor: TellOptions['labelFor'], undo?: () => void) => {
    const verb = t(`${result.action}Done`), count = result.succeeded.length, skipped = result.skipped.length;
    const back = undo ? { durationMs: UNDO_MS, action: { label: t('undo'), run: undo } } : {};
    if (skipped === 0) {
      toast.success(t('bulkResult', { verb, count }), back);
      return;
    }
    const reasons = result.skipped.map((s) => `${labelFor?.(s.id) ?? s.id}: ${t(`skipReason.${s.reason}`)}`).join(' · ');
    toast.success(t('bulkResultSkipped', { verb, count, skipped }), { title: reasons, ...back });
  }, [t, toast]);

  /** Takes back what `result` says was done; undefined where the entity has no way back. */
  const undoOf = useCallback((result: BulkResult, { targetId, labelFor }: TellOptions): (() => void) | undefined => {
    const { actions, restoresDeleted } = BULK_CAPABILITIES[entity], { action, mergeIds, succeeded } = result;
    if (action === 'merge' && targetId && mergeIds?.length && undoMerge) {
      return () => void attempt(async () => {
        // Some may be back when one fails, so the list is read again either way.
        try { await undoMerge(targetId, mergeIds); } finally { refetch(); }
        toast.success(t('mergeUndone'));
      });
    }
    const comesBack = action === 'archive' ? actions.includes('restore') : action === 'delete' && restoresDeleted === true;
    if (!comesBack || succeeded.length === 0) return undefined;
    return () => void attempt(async () => {
      const restored = await collectionsApi.bulk(entity, { action: 'restore', ids: succeeded });
      if (action === 'delete') cameBack?.(succeeded);
      refetch();
      say(restored, labelFor);
    });
  }, [attempt, cameBack, entity, refetch, say, t, toast, undoMerge]);

  const tell = useCallback((result: BulkResult, opts: TellOptions = {}) => say(result, opts.labelFor, undoOf(result, opts)), [say, undoOf]);

  return { tell, attempt, busy };
}
