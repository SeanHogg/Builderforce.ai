import { useCallback, useEffect, useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { renameOwnerOf, renameToReplay, saveRename, titleWithRename } from '@/lib/canvas/boardRenames';
import { reportStudioFailure, updateLocalCreationSession } from '@/lib/pendingWork';
import type { RecentBoards } from './useRecentBoards';

/** Whose renames these are, or null until the stored session has been read: before that everyone looks like a guest. */
export function useRenameOwner(): string | null {
  const { authReady, tenant, user } = useAuth();
  return authReady ? renameOwnerOf(user, tenant) : null;
}

/**
 * Renaming the boards this device holds, and finishing the renames an earlier page was cut off from:
 * every one of this person's, as soon as the boards have been read, whichever page is open. It waits for
 * the server's list too, whose title may be the newer one.
 */
export function useBoardRenames({ entries, drafts, deviceBoards, loading, readDevice }: RecentBoards) {
  const owner = useRenameOwner();
  const held = useMemo(() => new Set([...drafts, ...deviceBoards].map((board) => board.sessionId)), [drafts, deviceBoards]);

  const rename = useCallback((boardId: string, previous: string, title: string) => {
    void saveRename(owner, boardId, { previous, title }, updateLocalCreationSession)
      .then(readDevice)
      .catch((error: unknown) => void reportStudioFailure('SessionList.rename', error));
  }, [owner, readDevice]);

  useEffect(() => {
    if (owner === null || loading) return;
    for (const entry of entries) {
      const intent = held.has(entry.id) ? renameToReplay(owner, entry.id, entry.title) : null;
      if (intent) rename(entry.id, intent.previous, intent.title);
    }
  }, [entries, held, loading, owner, rename]);

  /** Stable while the boards are read again, so following the replica never replaces a title being typed. */
  const shownTitle = useCallback((boardId: string, title: string) => titleWithRename(owner, boardId, title), [owner]);

  return { held, rename, shownTitle };
}
