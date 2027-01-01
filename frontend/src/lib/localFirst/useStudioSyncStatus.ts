// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useEffect, useState } from 'react';
import type { LocalFirstChange } from '@builderforce/local-first';
import { CANVAS_CHILD_TYPES } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { boardOwed, boardRefusal, isBoardAccepted, isBoardOnDevice, type BoardOwed } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { isBrowserOnline } from '@/hooks/useBrowserOnline';
import { reportLocalFirstFailure } from './reportLocalFirstFailure';
import { getStudioRuntime, studioDestination, type StudioRuntime } from './studioRuntime';
import { devicePushScope } from './syncPushRole';
import { useStudioBoots } from './useStudioBoots';
import type { WebSyncStatus } from './webSyncDriver';

const NOTHING_OWED: BoardOwed = { events: 0, heldBack: 0 };
/** How long a burst of board writes is left to settle before the status is worked out again. */
const STORE_SETTLE_MS = 150;

/** Whether a store change may have held a card back, let one go, or settled what the board owed. A held-back write appends no event, so the driver says nothing of it. */
const touchesBoards = (change: LocalFirstChange | undefined): boolean =>
  !change || change.events || CANVAS_CHILD_TYPES.some((type) => change.records.has(type));

/**
 * The driver's status, as it stands for ONE board. For a role that may not push everything, the driver may
 * count work kept back for the role, which says nothing about the board on screen. That one is saved when it
 * owes nothing AND this workspace's server has it: an unbound board, one whose creation was refused and one
 * that belongs to another workspace all owe nothing here either, and are not saved here.
 *
 * A role that saves boards only: while boards are owed the driver counts nothing else, so its answer stands.
 * Once they are not, other work kept back is no part of a board's status, and the role is never the reason
 * a board is on this device only.
 *
 * The count is of its waiting events. Rows held back for their media are added by {@link withHeldBack}; for a
 * role that may push nothing they are one more reason the board is not saved.
 */
async function owedOrSaved({ store }: StudioRuntime, status: WebSyncStatus, boardId: string | undefined, owed: BoardOwed): Promise<WebSyncStatus> {
  const scope = devicePushScope();
  if (scope === 'all' || (scope === 'none' && !boardId)) return status;
  const boardsSettled = status.heldFor === 'role' || (status.state === 'idle' && status.pending === 0);
  if (scope === 'boards' && !boardsSettled) return status;
  const destination = studioDestination();
  const pending = owed.events;
  // Read in from the server, a board gets its record and its mapping in one transaction, so one without a record is not kept back.
  const onServer = !boardId || await isBoardAccepted(store, boardId, destination) || !await isBoardOnDevice(store, boardId);
  const keptBack = pending > 0 || (scope === 'none' && owed.heldBack > 0);
  if (keptBack || !onServer) return { ...status, state: 'unbound', heldFor: scope === 'none' ? 'role' : undefined, pending };
  return { ...status, state: isBrowserOnline() ? 'idle' : 'offline', heldFor: undefined, pending: 0 };
}

/** A board's status, and how many rows held back for their media it counts. */
interface BoardStatus { status: WebSyncStatus; heldBack: number }

/** The states with nothing more to come for a board, where a change of it the server refused must still be said. */
const SETTLED: ReadonlySet<WebSyncStatus['state']> = new Set(['idle', 'offline', 'unbound']);

/** The same status with the rows held back for their media counted: a board that has any is waiting to send, never saved. */
const withHeldBack = (status: WebSyncStatus, heldBack: number): WebSyncStatus =>
  heldBack === 0 ? status : { ...status, state: status.state === 'idle' ? 'held' : status.state, pending: status.pending + heldBack };

/**
 * {@link owedOrSaved}, except that a board with a change the server refused for good, or with a card still
 * waiting for its media, is not called saved, whatever the role.
 */
async function statusForBoard(runtime: StudioRuntime, status: WebSyncStatus, boardId: string | undefined): Promise<BoardStatus> {
  try {
    if (!boardId) return { status: await owedOrSaved(runtime, status, boardId, NOTHING_OWED), heldBack: 0 };
    const owed = await boardOwed(runtime.store, boardId, studioDestination());
    const shown = await owedOrSaved(runtime, status, boardId, owed);
    const refusal = shown.heldFor ? undefined : await boardRefusal(runtime.store, boardId, studioDestination());
    // Nothing more of a board that was deleted in the workspace is ever taken: what is here stays here, and is not waiting.
    if (refusal === 'deleted') return { status: { ...shown, state: 'unbound', heldFor: refusal, pending: 0 }, heldBack: owed.heldBack };
    const refused = refusal !== undefined && SETTLED.has(shown.state);
    return { status: withHeldBack(refused ? { ...shown, state: 'unbound', heldFor: refusal } : shown, owed.heldBack), heldBack: owed.heldBack };
  } catch (error) {
    reportLocalFirstFailure('useStudioSyncStatus.board', error);
    return { status, heldBack: 0 };
  }
}

/**
 * Whether the store changed in a way only it can tell: the number of held-back rows is another one than shown.
 * Where fewer are held back and events are owed, they were just queued: the driver is about to send them, and says so.
 */
async function heldBackMoved({ store }: StudioRuntime, boardId: string, shown: number): Promise<boolean> {
  try {
    const { events, heldBack } = await boardOwed(store, boardId, studioDestination());
    return heldBack > shown || (heldBack < shown && events === 0);
  } catch (error) {
    reportLocalFirstFailure('useStudioSyncStatus.heldBack', error);
    return false;
  }
}

/**
 * The Studio sync driver's status, live — `undefined` until the runtime has booted (and for good where
 * the browser cannot hold the store durably). The driver is shared: this reads it, it does not start one.
 * With a `boardId`, it is the status of that board on screen, worked out again when the number of its held-back rows changes too.
 */
export function useStudioSyncStatus(boardId?: string): WebSyncStatus | undefined {
  const [status, setStatus] = useState<WebSyncStatus | undefined>(undefined);
  const boots = useStudioBoots();
  useEffect(() => {
    const unsubscribe: (() => void)[] = [];
    let settling: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let latest = 0;
    let heldBack = 0;
    void getStudioRuntime().then((runtime) => {
      if (cancelled || !runtime) return;
      const show = (next: WebSyncStatus): void => {
        const turn = ++latest;
        void statusForBoard(runtime, next, boardId).then((shown) => {
          if (cancelled || turn !== latest) return;
          heldBack = shown.heldBack;
          setStatus(shown.status);
        });
      };
      show(runtime.driver.status());
      unsubscribe.push(runtime.driver.subscribe(show));
      if (!boardId) return;
      unsubscribe.push(runtime.store.subscribe((change) => {
        // One look per burst, a moment after it began: a board that is written without a pause is still looked at.
        if (settling !== undefined || !touchesBoards(change)) return;
        settling = setTimeout(() => {
          settling = undefined;
          void heldBackMoved(runtime, boardId, heldBack).then((moved) => { if (moved && !cancelled) show(runtime.driver.status()); });
        }, STORE_SETTLE_MS);
      }));
    });
    return () => {
      cancelled = true;
      clearTimeout(settling);
      for (const stop of unsubscribe) stop();
    };
  }, [boardId, boots]);
  return status;
}
