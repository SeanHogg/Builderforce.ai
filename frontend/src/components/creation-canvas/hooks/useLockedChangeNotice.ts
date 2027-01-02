/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useEffect } from 'react';
import { changesHeldByLock } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { useLatestCallback } from '@/hooks/useLatestCallback';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { getStudioRuntime, studioDestination } from '@/lib/localFirst/studioRuntime';
import { useStudioBoots } from '@/lib/localFirst/useStudioBoots';
import { useCanvasI18nSlice, useCanvasNoticeWriters } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/**
 * Says so when the server holds a change back because somebody else is editing the object: the same sentence as when the board itself
 * refuses one. Once for each change, which stays here and goes through when the other person is done. The journal is read only after a
 * round in which something was refused, and when the session opens.
 */
export function useLockedChangeNotice(): void {
  const { sessionId, persistence } = useCanvasSessionFacts();
  const { t } = useCanvasI18nSlice();
  const { setNotice } = useCanvasNoticeWriters();
  const boots = useStudioBoots();
  const enabled = persistence === 'server';
  const say = useLatestCallback(() => setNotice(t('noticeObjectLocked')));

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const said = new Set<string>();
    const check = async (store: NonNullable<Awaited<ReturnType<typeof getStudioRuntime>>>['store']): Promise<void> => {
      const destination = studioDestination();
      if (destination.kind !== 'bound') return;
      const fresh = (await changesHeldByLock(store, sessionId, destination)).filter((id) => !said.has(id));
      if (cancelled || fresh.length === 0) return;
      for (const id of fresh) said.add(id);
      say();
    };
    const fail = (error: unknown): void => reportLocalFirstFailure('useLockedChangeNotice', error);
    void getStudioRuntime().then((runtime) => {
      if (cancelled || !runtime) return;
      void check(runtime.store).catch(fail);
      unsubscribe = runtime.driver.subscribe((status) => {
        if ((status.lastSummary?.rejected ?? 0) > 0) void check(runtime.store).catch(fail);
      });
    }).catch(fail);
    return () => { cancelled = true; unsubscribe?.(); };
  }, [boots, enabled, say, sessionId]);
}
