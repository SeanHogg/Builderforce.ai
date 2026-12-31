import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { isBoardOnDevice } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { mayPushBoards } from '@/lib/localFirst/syncPushRole';
import { studioDestination, whenBoardAccepted } from '@/lib/pendingWork';

/**
 * Inviting is a server action, so the server must have the board first. The returned check waits for
 * that (a board made a moment ago is still on its way) and answers the sentence to show when the board is
 * still on this device only: the role that may not save it, or that it has not been saved yet. It answers
 * `undefined` when the server has the board, and when this device holds no copy (the server's own board).
 */
export function useUnsavedBoardText(boardId: string): () => Promise<string | undefined> {
  const t = useTranslations('creationCanvas');
  return useCallback(async () => {
    if (studioDestination().kind !== 'bound') return undefined;
    const { getStudioRuntime } = await import('@/lib/localFirst/studioRuntime');
    const runtime = await getStudioRuntime();
    if (!runtime || !await isBoardOnDevice(runtime.store, boardId) || await whenBoardAccepted(boardId)) return undefined;
    return mayPushBoards() ? t('inviteBoardNotSaved') : t('sync.state.needsRole');
  }, [boardId, t]);
}
