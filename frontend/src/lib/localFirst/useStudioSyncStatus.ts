// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useEffect, useState } from 'react';
import { countBoardOwed, isBoardAccepted, isBoardChangeRefused, isBoardOnDevice } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { isBrowserOnline } from '@/hooks/useBrowserOnline';
import { reportLocalFirstFailure } from './reportLocalFirstFailure';
import { getStudioRuntime, studioDestination, type StudioRuntime } from './studioRuntime';
import { devicePushScope } from './syncPushRole';
import type { WebSyncStatus } from './webSyncDriver';

/**
 * The driver's status, as it stands for ONE board. For a role that may not push everything, the driver may
 * count work kept back for the role, which says nothing about the board on screen. That one is saved when it
 * owes nothing AND this workspace's server has it: an unbound board, one whose creation was refused and one
 * that belongs to another workspace all owe nothing here either, and are not saved here.
 *
 * A role that saves boards only: while boards are owed the driver counts nothing else, so its answer stands.
 * Once they are not, other work kept back is no part of a board's status, and the role is never the reason
 * a board is on this device only.
 */
async function owedOrSaved({ store }: StudioRuntime, status: WebSyncStatus, boardId: string | undefined): Promise<WebSyncStatus> {
  const scope = devicePushScope();
  if (scope === 'all' || (scope === 'none' && !boardId)) return status;
  const boardsSettled = status.heldFor === 'role' || (status.state === 'idle' && status.pending === 0);
  if (scope === 'boards' && !boardsSettled) return status;
  const destination = studioDestination();
  const pending = boardId ? await countBoardOwed(store, boardId, destination) : 0;
  // Read in from the server, a board gets its record and its mapping in one transaction, so one without a record is not kept back.
  const onServer = !boardId || await isBoardAccepted(store, boardId, destination) || !await isBoardOnDevice(store, boardId);
  if (pending > 0 || !onServer) return { ...status, state: 'unbound', heldFor: scope === 'none' ? 'role' : undefined, pending };
  return { ...status, state: isBrowserOnline() ? 'idle' : 'offline', heldFor: undefined, pending: 0 };
}

/** The states with nothing more to come for a board, where a change of it the server refused must still be said. */
const SETTLED: ReadonlySet<WebSyncStatus['state']> = new Set(['idle', 'offline', 'unbound']);

/** {@link owedOrSaved}, except that a board with a change the server refused for good is not called saved, whatever the role. */
async function statusForBoard(runtime: StudioRuntime, status: WebSyncStatus, boardId: string | undefined): Promise<WebSyncStatus> {
  try {
    const shown = await owedOrSaved(runtime, status, boardId);
    if (!boardId || shown.heldFor || !SETTLED.has(shown.state)) return shown;
    return await isBoardChangeRefused(runtime.store, boardId, studioDestination()) ? { ...shown, state: 'unbound', heldFor: 'refusal' } : shown;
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
