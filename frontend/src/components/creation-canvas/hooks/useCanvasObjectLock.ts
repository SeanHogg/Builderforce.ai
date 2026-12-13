import { useEffect, useRef, useState } from 'react';
import { usePolledResource } from '@/hooks/usePolledResource';
import { shouldAcquireCanvasObjectLock } from '@/domains/canvas/domain/selection';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { faultText } from '@/lib/apiClient';
import { recordedFailure } from '@/lib/reportError';
import { useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasSelection } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionObjectsSlice } from '../chrome/canvasSessionSlices';

/** How often a held lease is renewed. */
const LOCK_RENEW_MS = 45_000;

/**
 * The lease on the selected object, and whether a direct edit ON it can land at all.
 *
 * Locks are server records. A freshly added node exists in React state before the
 * debounced graph save creates its row, so locking it immediately would 404 — the lease
 * starts only for an id the server has confirmed (`persistedObjectIds`). It renews every
 * 45s and is released when the selection moves on.
 *
 * `lockBlocked` is DERIVED rather than cleared by the effect: an object that needs no lock
 * is never blocked, and a refusal only ever applies to the object it was asked for.
 */
export function useCanvasObjectLock(): { lockBlocked: boolean } {
  const { selectedId } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { t } = useCanvasI18nSlice();
  const { sessionId, persistence, canEdit } = useCanvasSessionFacts();
  const { persistedObjectIds } = useSessionObjectsSlice();
  /** What the pill says when another editor holds the object. */
  const lockedNotice = t('noticeObjectLocked');
  const [lockRefusal, setLockRefusal] = useState<{ objectId: string; blocked: boolean } | null>(null);
  const lockObjectId = shouldAcquireCanvasObjectLock(persistence, selectedId, canEdit, persistedObjectIds) ? selectedId : null;
  const lockBlocked = lockObjectId !== null && lockRefusal?.objectId === lockObjectId && lockRefusal.blocked;
  // The first load of a poll is the acquire, every later one the renew. A lease must keep renewing in a
  // background tab (it is what holds the object), and a refusal must not stretch the cadence.
  const heldRef = useRef<string | null>(null);
  usePolledResource(async (signal) => {
    if (lockObjectId === null) return;
    const action = heldRef.current === lockObjectId ? 'renew' : 'acquire';
    heldRef.current = lockObjectId;
    try {
      await creationSessionsApi.lock(sessionId, lockObjectId, action);
      if (!signal.aborted) setLockRefusal({ objectId: lockObjectId, blocked: false });
    } catch (error) {
      if (!signal.aborted) { setLockRefusal({ objectId: lockObjectId, blocked: true }); setNotice(faultText(error, lockedNotice)); }
    }
  }, { intervalMs: LOCK_RENEW_MS, enabled: lockObjectId !== null, pauseWhenHidden: false, backoffOnError: false, restartKey: `${sessionId}:${lockObjectId}` });
  useEffect(() => {
    if (lockObjectId === null) return undefined;
    return () => {
      heldRef.current = null;
      void creationSessionsApi.lock(sessionId, lockObjectId, 'release').catch(recordedFailure('Releasing the object lock', undefined));
    };
  }, [lockObjectId, sessionId]);
  return { lockBlocked };
}
