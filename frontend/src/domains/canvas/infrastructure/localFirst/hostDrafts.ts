/**
 * THE DRAFTS A HOST NAMES ITSELF (the editor keeps one per folder), for as long as nothing is on them.
 *
 * Such a draft is not stored until the person does something to it: whatever is written first then creates its board (`boardRecord`).
 * So a folder that was only looked at leaves no session behind. Here is which drafts there are, and what counts as something on one.
 */
import { givenBoardName } from '@builderforce/creation-canvas-contract';
import type { JournalEvent, RefusedCreate } from '@builderforce/local-first';
import type { BoardPayload } from './boardRecords';

/** Whether something was put on it, by draft. */
const drafts = new Map<string, boolean>();
const listeners = new Set<() => void>();

/** Called whenever something was first put on a draft. */
export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

interface Content { title?: string; nodes: readonly { data: { kind: string } }[]; timeline?: readonly unknown[]; initialPrompt?: string }

/** Whether a board has nothing of the person's on it: no object but the conversation's own, no message, no prompt and no name they gave it. */
export const nothingOnBoard = (board: Content | null | undefined): boolean =>
  !board || (board.nodes.every(({ data }) => data.kind === 'chat') && !board.timeline?.length && !board.initialPrompt && !givenBoardName(board.title));

export function addHostDraft(boardId: string): void {
  if (!drafts.has(boardId)) drafts.set(boardId, false);
}

/** Whether a host named this board as its draft. Such a board opens empty, not on the demo. */
export const isHostDraft = (boardId: string): boolean => drafts.has(boardId);

/** Whether this is a host's draft nothing was put on yet. */
export const isUntouchedDraft = (boardId: string): boolean => drafts.get(boardId) === false;

export function draftTouched(boardId: string): void {
  if (!isUntouchedDraft(boardId)) return;
  drafts.set(boardId, true);
  for (const listener of listeners) listener();
}

/**
 * What becomes of a board's creation where the workspace has the board already, from another window on the same draft: a name, a folder
 * or a mode somebody set is sent as a change of it. With none of them it has nothing to say, and is given up for the workspace's board.
 * Followed only while that board is as it was made. An API from before refuses a creation with nothing set as well; today's accepts it.
 */
export function refusedBoardCreate({ entityType, payload }: Pick<JournalEvent, 'entityType' | 'payload'>): RefusedCreate {
  if (entityType !== 'canvas-board') return 'update';
  const { title, folder, mode } = (payload ?? {}) as Partial<BoardPayload>;
  return givenBoardName(title) || folder || mode ? 'update' : 'drop';
}
