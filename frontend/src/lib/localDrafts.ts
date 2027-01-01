import { legacyBoardId } from '@/domains/canvas/domain/boardId';
import { addHostDraft, draftTouched, nothingOnBoard } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { beforeBoardsAreRead } from './pendingWork';

const opened = new Set<string>();

/**
 * The signed-out draft of a host that names it itself (the editor keeps one per folder): the id it is kept under, at once. Nothing is
 * stored until something is on it (`hostDrafts`). What an earlier version kept under a name no workspace takes moves over before any
 * board is read; a move that failed is tried again the next time the draft is opened. Not part of `pendingWork`, which is in the
 * first paint of every web route.
 */
export function openLocalDraft(draftId: string): string {
  const boardId = legacyBoardId(draftId);
  if (opened.has(draftId)) return boardId;
  opened.add(draftId);
  addHostDraft(boardId);
  beforeBoardsAreRead(async (boards) => {
    await boards.moveOldDraft(boards, draftId);
    if (!nothingOnBoard(await boards.readLocalCreationSession(boardId))) draftTouched(boardId);
  }, () => { opened.delete(draftId); });
  return boardId;
}
