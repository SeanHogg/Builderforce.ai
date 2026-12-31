/**
 * Leave the page for a board that was just made: THE step between creating a board and opening its URL.
 *
 * No 'use client' directive: plain functions, imported from client boundaries.
 *
 * A creator answers with the board's id at once and writes the board behind it (`lib/pendingWork`).
 * Offline, a navigation is a full page load, and one that began before the write ended cut it off: the
 * person landed on a board that did not exist, without the prompt they had typed. So every door that
 * makes a board and then navigates passes through here.
 *
 * The wait is bounded: a browser store that never answers must not hold the person on the old page.
 * Past the bound they go on, which does not mean the board is there. The canvas waits for the same write
 * with no bound of its own (`useBoardOpen`). A full page load drops a write that was still open: the next
 * page writes the board from the note its creator left (`unwrittenBoards`).
 *
 * Someone who went to another page meanwhile stays there. The board is kept either way.
 */
import { INSIGHT_PANEL_PARAMS } from '@/lib/insightPanelParams';
import { awaitBoardCreated, isBoardBeingCreated, reportStudioFailure } from '@/lib/pendingWork';
import { withTimeout } from '@/lib/withTimeout';

export const BOARD_WRITE_WAIT_MS = 5_000;

/** Never rejects: a write that failed was reported by its creator, and a wait that ran out is reported here. */
async function boardOnDevice(): Promise<void> {
  try {
    await withTimeout(awaitBoardCreated(), BOARD_WRITE_WAIT_MS);
  } catch (error) {
    void reportStudioFailure('leaveForBoard.wait', error);
  }
}

/**
 * Whether the person is still on the page at `from`. A parameter that went away is the page consuming its
 * own link (`?publish=`, the legacy-route marker on `/create/new`); one that was added or changed is a move
 * (`/create/local?board=` names another board). The Insights panel writes itself into the address as it opens
 * over a page (`usePanelAddressSync`), so its parameters never count.
 */
function stillOn(from: URL): boolean {
  const now = new URL(window.location.href);
  return now.pathname === from.pathname
    && [...now.searchParams].every(([key, value]) => INSIGHT_PANEL_PARAMS.includes(key) || from.searchParams.getAll(key).includes(value));
}

/**
 * Run `go` (the navigation) once `board` is made and on this device, unless the person has left the page they
 * were on at this call. Answers whether it went, so a caller that did not leave can clear its busy state.
 *
 * `board` is what the creator answers with, or its promise; a creator that rejects rejects here. An id in hand
 * with nothing still being written goes at once, synchronously.
 */
export function leaveForBoard<T>(board: Promise<T>, go: (board: T) => void): Promise<boolean>;
export function leaveForBoard<T>(board: T, go: (board: T) => void): boolean | Promise<boolean>;
export function leaveForBoard<T>(board: T | Promise<T>, go: (board: T) => void): boolean | Promise<boolean> {
  const from = new URL(window.location.href);
  const goOnceWritten = async (made: T): Promise<boolean> => {
    if (isBoardBeingCreated()) await boardOnDevice();
    if (!stillOn(from)) return false;
    go(made);
    return true;
  };
  if (board instanceof Promise) return board.then(goOnceWritten);
  if (isBoardBeingCreated()) return goOnceWritten(board);
  go(board);
  return true;
}
