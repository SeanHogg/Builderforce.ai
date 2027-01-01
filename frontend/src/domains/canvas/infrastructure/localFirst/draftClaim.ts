/**
 * HOW A WORKSPACE TAKES WHAT WAS MADE BEFORE ANYBODY SIGNED IN, one rule for every host: each unbound board of this device that has
 * something on it is bound; one with nothing on it stays as it is. No claim removes a board.
 */
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { isLocalCreationSession, legacyBoardId } from '../../domain/boardId';
import { nothingOnBoard } from './hostDrafts';
import type * as StudioBoards from './studioBoards';

type Boards = Pick<typeof StudioBoards, 'ensureBoard' | 'listLocalCreationSessions' | 'mergeLocalCreationSessions' | 'readLocalCreationSession'>;

/** Moves a draft of an earlier version (`local-…`, a name no workspace takes) to the id it has now. The old one goes only after that. */
export async function moveOldDraft(boards: Boards, draftId: string): Promise<void> {
  const boardId = legacyBoardId(draftId);
  const old = boardId === draftId ? null : await boards.readLocalCreationSession(draftId);
  if (!old) return;
  await boards.ensureBoard(boardId, old, UNBOUND_DESTINATION);
  await boards.mergeLocalCreationSessions(boardId, [draftId]);
}

/**
 * Binds them, newest first and one after another: a burst of writes against a session quota is how the last one gets refused. One that
 * fails is reported and counted, and does not hold up the others.
 */
export async function claimDrafts<Claimed>(boards: Boards, bind: (boardId: string) => Promise<Claimed | null>, report: (error: unknown) => void): Promise<{ claimed: Claimed[]; failed: number }> {
  const claimed: Claimed[] = [];
  let failed = 0;
  const attempt = async (work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      report(error);
      failed += 1;
    }
  };
  // First those of an earlier version: bound under the old name they would be refused, and not offered again.
  for (const { sessionId } of await boards.listLocalCreationSessions()) {
    if (isLocalCreationSession(sessionId)) await attempt(() => moveOldDraft(boards, sessionId));
  }
  for (const { sessionId } of await boards.listLocalCreationSessions()) {
    if (isLocalCreationSession(sessionId)) continue;
    await attempt(async () => {
      if (nothingOnBoard(await boards.readLocalCreationSession(sessionId))) return;
      const result = await bind(sessionId);
      if (result) claimed.push(result);
    });
  }
  return { claimed, failed };
}
