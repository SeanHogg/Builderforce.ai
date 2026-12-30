// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useEffect, useState } from 'react';
import { countBoardOwed, isBoardAccepted, isBoardOnDevice } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { isBrowserOnline } from '@/hooks/useBrowserOnline';
import { reportLocalFirstFailure } from './reportLocalFirstFailure';
import { getStudioRuntime, studioDestination, type StudioRuntime } from './studioRuntime';
import { mayPushDeviceWork } from './syncPushRole';
import type { WebSyncStatus } from './webSyncDriver';

/**
 * The driver's status, as it stands for ONE board. For a role that may not push, the driver counts what
 * the whole workspace is owed, which says nothing about the board on screen. That one is saved when it owes
 * nothing AND this workspace's server has it: an unbound board, one whose creation was refused and one that
 * belongs to another workspace all owe nothing here either, and are not saved here.
 */
async function statusForBoard(runtime: StudioRuntime, status: WebSyncStatus, boardId: string | undefined): Promise<WebSyncStatus> {
  if (!boardId || mayPushDeviceWork()) return status;
  try {
    const { store } = runtime;
    const destination = studioDestination();
    const pending = await countBoardOwed(store, boardId, destination);
    // Read in from the server, a board gets its record and its mapping in one transaction, so one without a record is not kept back.
    const onServer = await isBoardAccepted(store, boardId, destination) || !await isBoardOnDevice(store, boardId);
    if (pending > 0 || !onServer) return { ...status, state: 'unbound', heldFor: 'role', pending };
    return { ...status, state: isBrowserOnline() ? 'idle' : 'offline', heldFor: undefined, pending: 0 };
  } catch (error) {
    reportLocalFirstFailure('useStudioSyncStatus.board', error);
    return status;
  }
}

/**
 * The Studio sync driver's status, live — `undefined` until the runtime has booted (and for good where
 * the browser cannot hold the store durably). The driver is shared: this reads it, it does not start one.
 * With a `boardId`, it is the status of that board on screen.
 */
export function useStudioSyncStatus(boardId?: string): WebSyncStatus | undefined {
  const [status, setStatus] = useState<WebSyncStatus | undefined>(undefined);
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    let latest = 0;
    void getStudioRuntime().then((runtime) => {
      if (cancelled || !runtime) return;
      const show = (next: WebSyncStatus): void => {
        const turn = ++latest;
        void statusForBoard(runtime, next, boardId).then((shown) => { if (!cancelled && turn === latest) setStatus(shown); });
      };
      show(runtime.driver.status());
      unsubscribe = runtime.driver.subscribe(show);
    });
    return () => { cancelled = true; unsubscribe?.(); };
  }, [boardId]);
  return status;
}
