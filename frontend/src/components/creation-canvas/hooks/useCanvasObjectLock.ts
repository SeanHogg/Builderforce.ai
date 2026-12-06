import { useEffect, useRef, useState } from 'react';
import { usePolledResource } from '@/hooks/usePolledResource';
import { shouldAcquireCanvasObjectLock } from '@/domains/canvas/domain/selection';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { faultText } from '@/lib/apiClient';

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
export function useCanvasObjectLock({ persistence, selectedId, canEdit, persistedObjectIds, sessionId, setNotice, lockedNotice }: {
  persistence: 'local' | 'server';
  selectedId: string | null;
  canEdit: boolean;
  persistedObjectIds: Set<string>;
  sessionId: string;
  setNotice: (text: string) => void;
  /** What the pill says when another editor holds the object. */
  lockedNotice: string;
}): { lockBlocked: boolean } {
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
      void creationSessionsApi.lock(sessionId, lockObjectId, 'release').catch(() => undefined);
    };
  }, [lockObjectId, sessionId]);
  return { lockBlocked };
}
