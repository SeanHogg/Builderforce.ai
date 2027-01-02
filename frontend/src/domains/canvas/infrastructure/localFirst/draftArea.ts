/**
 * THE PLACE A DRAFT STANDS ON GOES WITH IT TO THE WORKSPACE that takes it in. The area is this device's own field of a board and is
 * not synced, so a bound board that still has one is a board whose place is still owed: once the workspace holds the board it is asked
 * to put it there, or on the nearest ground that is free, and then the device's copy goes. What fails stays owed for the next claim.
 */
import type { SessionArea } from '@builderforce/creation-canvas-contract';
import type * as StudioBoards from './studioBoards';

type Boards = Pick<typeof StudioBoards, 'listWorkspaceBoards' | 'updateLocalCreationSession'>;

export interface AreaCarrier {
  /** Whether the workspace the board was bound to has it, and is still the one the person is in. */
  accepted(boardId: string): Promise<boolean>;
  /** False: there is no place for it, or no such session any more. Nothing is owed then either. */
  place(boardId: string, area: SessionArea): Promise<boolean>;
  /** The workspace gave it a place. */
  placed(): void;
  report(error: unknown): void;
}

/** One at a time for a board, however many claims there are. */
const carrying = new Map<string, Promise<void>>();

/** Never throws: nobody waits for it. */
export function carryDraftArea(boards: Boards, boardId: string, area: SessionArea, { accepted, place, placed, report }: AreaCarrier): Promise<void> {
  const underWay = carrying.get(boardId);
  if (underWay) return underWay;
  const work = (async () => {
    try {
      if (!await accepted(boardId)) return;
      const stands = await place(boardId, area);
      await boards.updateLocalCreationSession(boardId, { worldArea: null });
      if (stands) placed();
    } catch (error) {
      report(error);
    } finally {
      carrying.delete(boardId);
    }
  })();
  carrying.set(boardId, work);
  return work;
}

/** Every place still owed to boards of the workspace in use. */
export async function carryOwedAreas(boards: Boards, carrier: AreaCarrier): Promise<void> {
  for (const { sessionId, worldArea } of await boards.listWorkspaceBoards()) {
    if (worldArea) void carryDraftArea(boards, sessionId, worldArea, carrier);
  }
}
