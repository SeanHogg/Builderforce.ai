import { useEffect, useMemo, useState } from 'react';
import { followDeviceRead, keepEqual } from '@/lib/localFirst/followDeviceRead';
import { listWorkspaceBoards, reportStudioFailure, type LocalCreationEntry } from '@/lib/pendingWork';
import { useViewerSession } from '@/lib/viewerSession';

type HeldBoards = ReadonlyMap<string, LocalCreationEntry>;

export const heldById = (boards: readonly LocalCreationEntry[]): HeldBoards => new Map(boards.map((board) => [board.sessionId, board]));

/** The name of a session the server listed: this device's copy when it is the newer one (a rename on its way out). A copy without a name says nothing. */
export function newerTitle(session: { id: string; title: string; lastActivityAt: string }, held: HeldBoards): string {
  const board = held.get(session.id);
  return board?.title && Date.parse(board.updatedAt) > Date.parse(session.lastActivityAt) ? board.title : session.title;
}

/** The workspace's boards this device holds, followed as they change, and read again when the workspace does (a switch does not reload the page). */
export function useHeldWorkspaceBoards(): HeldBoards {
  const { tenantId } = useViewerSession();
  const [held, setHeld] = useState<LocalCreationEntry[]>([]);
  useEffect(() => {
    let current = true;
    const follow = followDeviceRead(() => listWorkspaceBoards()
      .then((boards) => { if (current) setHeld((previous) => keepEqual(previous, boards)); })
      .catch((error: unknown) => { void reportStudioFailure('useHeldWorkspaceBoards', error); }));
    return () => { current = false; follow.stop(); };
  }, [tenantId]);
  return useMemo(() => heldById(held), [held]);
}
