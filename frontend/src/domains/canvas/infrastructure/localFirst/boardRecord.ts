/**
 * THE RECORD OF A BOARD ON THIS DEVICE: the one place that sees to it that there is one.
 *
 * A board can be on screen before it is stored: a host's draft, a room joiner's first board, one whose write was refused. Whoever
 * writes to it first (a save, a name, a folder, a mode) asks here, and each of them waits for the SAME creation. So no writer makes a
 * board of its own, and none takes it that the board is there. Only a file brings its board along, in the transaction of its manifest
 * (`attachBoardMedia`): a file that could not be added leaves no board.
 */
import type { EntityDestination } from '@builderforce/local-first';
import { BoardCommitError, createBoard, type BoardWriteContext, type NewBoardInput } from './boardCommit';
import { readBoardHeader } from './boardHeader';
import type { BoardPayload } from './boardRecords';

/** The creations under way, one a board. One that failed is not kept: the next writer tries again. */
const creating = new Map<string, Promise<void>>();

function hold(boardId: string, create: () => Promise<void>): Promise<void> {
  const mine = create().finally(() => { if (creating.get(boardId) === mine) creating.delete(boardId); });
  creating.set(boardId, mine);
  return mine;
}

/**
 * Settles once this device holds the board. One it does not hold is created with nothing on it, under `header`; one that is being
 * created is waited for. A board that was deleted here stays deleted: that is an error.
 */
export function ensureBoardRecord(ctx: BoardWriteContext, boardId: string, destination: EntityDestination, header: BoardPayload): Promise<void> {
  return creating.get(boardId) ?? hold(boardId, async () => {
    if (await readBoardHeader(ctx.store, boardId)) return;
    try {
      await createBoard(ctx, { boardId, destination, header });
    } catch (error) {
      // Another window of this device stored it since it was looked for.
      const stored = error instanceof BoardCommitError && error.code === 'board_exists' && await readBoardHeader(ctx.store, boardId);
      if (!stored) throw error;
    }
  });
}

/** Creates a board with what it starts with. `board_exists` when there is one under this id, or one was being created. */
export async function createBoardRecord(ctx: BoardWriteContext, input: NewBoardInput): Promise<void> {
  // Whether that one failed is its own caller's to say; it matters here only whether there is a board now.
  for (let under = creating.get(input.boardId); under; under = creating.get(input.boardId)) await Promise.allSettled([under]);
  await hold(input.boardId, async () => { await createBoard(ctx, input); });
}
