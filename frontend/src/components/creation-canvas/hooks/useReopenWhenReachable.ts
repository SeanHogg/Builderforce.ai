import { useLatestCallback } from '@/hooks/useLatestCallback';
import { usePolledResource } from '@/hooks/usePolledResource';
import { reconcileBoard, type BoardOpenOptions, type ReconcileOutcome } from '@/domains/canvas/infrastructure/localFirst/boardOpen';
import { BOARD_NOT_READABLE } from '@/domains/canvas/infrastructure/localFirst/pullBoardSource';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { getStudioRuntime, type StudioRuntime } from '@/lib/localFirst/studioRuntime';
import { retryWhenReachable } from '@/lib/retryWhenReachable';

interface ReopenDeps {
  sessionId: string;
  optionsFor: (runtime: StudioRuntime) => Promise<BoardOpenOptions>;
  reopen: () => void;
}

/** Asks the server for a board this device does not hold. `here`: it was put on this device meanwhile. Undefined: nobody could be asked. */
async function askForBoard({ sessionId, optionsFor }: Pick<ReopenDeps, 'sessionId' | 'optionsFor'>): Promise<ReconcileOutcome | 'here' | undefined> {
  try {
    const runtime = await getStudioRuntime();
    if (!runtime) return undefined;
    // Read already, or made by the first edit.
    if (await readBoard(runtime.store, sessionId)) return 'here';
    return await reconcileBoard(await optionsFor(runtime), sessionId);
  } catch (error) {
    reportLocalFirstFailure('useReopenWhenReachable', error);
    return undefined;
  }
}

/**
 * A board this device does not hold, whose first open did not get through: it is asked for again, ever less often, and at once when
 * the connection returns. Once the server has answered (the board, or that it is not this person's), `reopen` runs. The open that
 * failed calls what this returns, and stops the asking when it is over.
 */
export function useReopenWhenReachable({ reopen, ...board }: ReopenDeps): () => () => void {
  const answered = useLatestCallback(async (): Promise<boolean> => {
    const answer = await askForBoard(board);
    return answer === 'here' || (answer !== undefined && (answer.kind !== 'offline' || answer.error === BOARD_NOT_READABLE));
  });
  const openAgain = useLatestCallback(reopen);
  return useLatestCallback(() => retryWhenReachable(openAgain, answered));
}

/** How often a board the server does not give is asked for while the person stays on it. */
export const UNREADABLE_ASK_MS = 5 * 60_000;

/**
 * A board the server said is not this person's to read: access may be given back, so it is asked for again when the person returns to
 * the tab, and now and then. `refresh` reads it in over the copy on screen and says whether there is one; without one, `reopen` runs
 * once the server gives the board.
 */
export function useAskAgainWhenUnreadable({ unreadable, refresh, reopen, ...board }: ReopenDeps & { unreadable: boolean; refresh: () => Promise<boolean> }): void {
  usePolledResource(async (signal) => {
    try {
      if (await refresh()) return;
    } catch (error) {
      reportLocalFirstFailure('useAskAgainWhenUnreadable', error);
      return;
    }
    const answer = await askForBoard(board);
    if (!signal.aborted && (answer === 'here' || (answer && answer.kind !== 'offline'))) reopen();
  }, { intervalMs: UNREADABLE_ASK_MS, immediate: false, enabled: unreadable, restartKey: board.sessionId });
}
