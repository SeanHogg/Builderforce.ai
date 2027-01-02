import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/ToastProvider';
import { renameOwnerOf, renameToReplay, saveRename, titleWithRename } from '@/lib/canvas/boardRenames';
import { renameBoard } from '@/lib/canvas/renameBoard';
import { reportStudioFailure } from '@/lib/pendingWork';
import { useViewerSession } from '@/lib/viewerSession';
import type { RecentBoards } from './useRecentBoards';

/** Whose renames these are, or null until the stored session has been read: before that everyone looks like a guest. */
export function useRenameOwner(): string | null {
  const { ready, tenantId, user } = useViewerSession();
  return ready ? renameOwnerOf(user, tenantId === null ? null : { id: tenantId }) : null;
}

/** Says that what was typed is what a session without a name is called, so its name did not change. For an outcome of `kept`. */
export function useNameKeptNotice(): (title: string) => void {
  const t = useTranslations('sessions');
  const toast = useToast();
  return useCallback((title) => { toast.info(t('nameKept', { title })); }, [t, toast]);
}

/**
 * Renaming the boards a person can see, and finishing the renames an earlier page was cut off from:
 * every one of this person's, as soon as the boards have been read, whichever page is open. It waits for
 * the server's list too, whose title may be the newer one. Whether the device holds a board is for
 * `renameBoard` to ask: the lists here may lag the store.
 */
export function useBoardRenames({ entries, loading, readDevice, setRecent }: RecentBoards) {
  const owner = useRenameOwner();
  /** Counts the names a board did not take: whoever shows a title reads it again (`shownTitle`) when it moves. */
  const [refusals, setRefusals] = useState(0);
  const sayNameKept = useNameKeptNotice();

  const rename = useCallback((boardId: string, previous: string, title: string) => {
    void saveRename(owner, boardId, { previous, title }, renameBoard)
      .then(async (outcome) => {
        if (outcome.kind === 'device') return readDevice();
        if (outcome.kind === 'server') return setRecent((sessions) => sessions.map((session) => (session.id === boardId ? { ...session, title } : session)));
        setRefusals((count) => count + 1);
        if (outcome.kind === 'refused') throw outcome.error;
        sayNameKept(title);
      })
      .catch((error: unknown) => void reportStudioFailure('useBoardRenames.rename', error));
  }, [owner, readDevice, sayNameKept, setRecent]);

  useEffect(() => {
    if (owner === null || loading) return;
    for (const entry of entries) {
      const intent = renameToReplay(owner, entry.id, entry.title);
      if (intent) rename(entry.id, intent.previous, intent.title);
    }
  }, [entries, loading, owner, rename]);

  /** Stable while the boards are read again, so following the replica never replaces a title being typed. */
  const shownTitle = useCallback((boardId: string, title: string) => titleWithRename(owner, boardId, title), [owner]);

  return { refusals, rename, shownTitle };
}
