/**
 * WHAT A WRITE OF A BOARD'S HEADER SAYS IT TAKES THE PLACE OF — beside what it sets (`syncedBoardPayload`), the name and the folder this
 * device knew (`titleWas`, `folderWas`, null for none). The workspace replaces neither with one of this device where somebody else has
 * given another since (`replacesUnseenName`, `replacesUnseenFolder`): the person is asked. Never stored, here or there.
 */

import { givenBoardName } from '@builderforce/creation-canvas-contract';
import { syncedBoardPayload, type BoardPayload, type SyncedBoardPayload } from './boardRecords';

/** A header write as it is sent. Without the two former values it reads as an older client's, which cannot say what it knew. */
export type SentBoardHeader = SyncedBoardPayload & { titleWas?: string | null; folderWas?: string | null };

/** A change of a board: always with both former values, also where it sets neither, for that is what lets a mode alone be set without asking. */
export const changedBoardPayload = (payload: BoardPayload, before: BoardPayload): SentBoardHeader => ({
  ...syncedBoardPayload(payload),
  titleWas: givenBoardName(before.title) ?? null,
  folderWas: before.serverFolder ?? before.folder ?? null,
});

/**
 * A board's creation. One that gives no name and no folder says that it knew none, and is accepted as the board stands where the workspace
 * has it already. One that gives either is sent as a change of a board that is still as it was made, and then it is this device's that
 * counts (`refusedBoardCreate`): it says nothing of a former one.
 */
export function createdBoardPayload(payload: BoardPayload): SentBoardHeader {
  const synced = syncedBoardPayload(payload);
  return givenBoardName(payload.title) || payload.folder ? synced : { ...synced, titleWas: null, folderWas: null };
}
