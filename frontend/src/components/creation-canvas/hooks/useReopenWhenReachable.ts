import { useLatestCallback } from '@/hooks/useLatestCallback';
import { reconcileBoard, type BoardOpenOptions } from '@/domains/canvas/infrastructure/localFirst/boardOpen';
import { BOARD_NOT_READABLE } from '@/domains/canvas/infrastructure/localFirst/pullBoardSource';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { getStudioRuntime, type StudioRuntime } from '@/lib/localFirst/studioRuntime';
import { retryWhenReachable } from '@/lib/retryWhenReachable';

/**
 * A board this device does not hold, whose first open did not get through: it is asked for again, ever less often, and at once when
 * the connection returns. Once the server has answered (the board, or that it is not this person's), `reopen` runs. The open that
 * failed calls what this returns, and stops the asking when it is over.
 */
export function useReopenWhenReachable({ sessionId, optionsFor, reopen }: {
  sessionId: string;
  optionsFor: (runtime: StudioRuntime) => Promise<BoardOpenOptions>;
  reopen: () => void;
}): () => () => void {
  const answered = useLatestCallback(async (): Promise<boolean> => {
    try {
      const runtime = await getStudioRuntime();
      if (!runtime) return false;
      // Put here meanwhile: read already, or made by the first edit.
      if (await readBoard(runtime.store, sessionId)) return true;
      const outcome = await reconcileBoard(await optionsFor(runtime), sessionId);
      return outcome.kind !== 'offline' || outcome.error === BOARD_NOT_READABLE;
    } catch (error) {
      reportLocalFirstFailure('useReopenWhenReachable', error);
      return false;
    }
  });
  const openAgain = useLatestCallback(reopen);
  return useLatestCallback(() => retryWhenReachable(openAgain, answered));
}
