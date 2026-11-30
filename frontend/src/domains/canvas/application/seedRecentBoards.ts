/**
 * Recent-board seeding on sign-in: put the person's most recent workspace boards on the device so they
 * open offline, instead of only the boards they happened to open here before.
 *
 * Bounded on purpose — at most {@link RECENT_BOARD_SEED_LIMIT} boards, only those the device does not
 * hold (a held replica is never overwritten: it may carry unsent edits), read in ONE batched server
 * read (a board-scoped sync pull, WC-G009) rather than one read per board, then written locally one
 * board at a time. A board the read did not return, or that fails to write, is counted and reported,
 * and does not stop the rest; a failed read is reported once and counts every board as failed.
 */

/** How many recent boards are seeded (the design's approved limit, 2026-11-24). */
export const RECENT_BOARD_SEED_LIMIT = 20;

export interface SeedRecentBoardsDeps<Board extends { id: string } = { id: string }> {
  /** The person's most recent active boards, newest first. */
  list: () => Promise<ReadonlyArray<{ id: string }>>;
  /** The board ids this device already holds. */
  heldIds: () => Promise<ReadonlySet<string>>;
  /** Read these boards from the server in ONE batched read; a board it does not return is not readable. */
  read: (boardIds: string[]) => Promise<readonly Board[]>;
  /** Put one board the read returned in the replica (local writes only). */
  seed: (board: Board) => Promise<unknown>;
  /** Where a failed seed is reported. */
  report: (scope: string, error: unknown) => void;
}

export interface SeedRecentBoardsResult {
  seeded: number;
  failed: number;
}

export async function seedRecentBoards<Board extends { id: string }>(deps: SeedRecentBoardsDeps<Board>): Promise<SeedRecentBoardsResult> {
  const [recent, held] = await Promise.all([deps.list(), deps.heldIds()]);
  const missing = recent.slice(0, RECENT_BOARD_SEED_LIMIT).filter((board) => !held.has(board.id)).map((board) => board.id);
  if (missing.length === 0) return { seeded: 0, failed: 0 };
  let boards: readonly Board[];
  try {
    boards = await deps.read(missing);
  } catch (error) {
    deps.report('seedRecentBoards:read', error);
    return { seeded: 0, failed: missing.length };
  }
  const byId = new Map(boards.map((board) => [board.id.toLowerCase(), board]));
  // Each board is judged on its own: a missing or failed one does not stop the rest.
  const outcomes = await Promise.allSettled(missing.map((id) => {
    const board = byId.get(id.toLowerCase());
    return board ? deps.seed(board) : Promise.reject(new Error('board_not_readable'));
  }));
  let failed = 0;
  outcomes.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') return;
    failed += 1;
    deps.report(`seedRecentBoards:${missing[index]!}`, outcome.reason);
  });
  return { seeded: missing.length - failed, failed };
}
