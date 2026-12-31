/**
 * Boards this tab has handed out an id for and not yet written to the device.
 *
 * A creator answers with the id at once and writes the board behind it (`lib/pendingWork`). Offline, the
 * navigation to that board is a full page load, and `leaveForBoard` holds it only for so long: a store
 * slower than that bound had its write cut off. The person then stood on a board the device did not hold,
 * without the prompt they typed, and no list named it. So what is needed to write the board is noted
 * here first, synchronously, and the next page writes it before it reads any board.
 *
 * A board the store refuses is tried `MAX_ATTEMPTS` times, one a page, then left alone: every board read
 * waits for these writes. Its note is kept, prompt and all, and it is tried again once another board could
 * be written, because the device can hold boards again.
 *
 * After a refusal the person stands on a starter board under the refused id, and their first edit there creates
 * it (`useBoardOpen.ensureBoardSession`), without what was noted. What was noted is then written as a board of
 * its own: neither replaces the other.
 *
 * Per tab, with the destination the board was created under, so a note is never written as another account's.
 */
import type { EntityDestination } from '@builderforce/local-first';
import type { ChatMode } from '@/lib/brain';
import type { LocalCreationSnapshot, ProjectTie } from '@/domains/canvas/domain/boardSnapshot';
import type * as StudioBoards from '@/domains/canvas/infrastructure/localFirst/studioBoards';
import { readSessionJson, removeSession, writeSessionReported } from '@/lib/storage';

const UNWRITTEN_KEY = 'builderforce:create:unwritten';
const MAX_ATTEMPTS = 3;
/** The store's answer while another tab holds it (`WEB_BUSY_ERROR`, whose module would bring the store into the first paint). */
const STORE_BUSY = 'local_first_store_busy';

export type NewBoard =
  | { kind: 'prompt'; prompt: string; mode?: ChatMode; project?: ProjectTie }
  | { kind: 'notes'; input: { title?: string; text?: string; stickies: readonly string[] } }
  | { kind: 'starter'; snapshot: LocalCreationSnapshot };

export interface UnwrittenBoard {
  boardId: string;
  destination: EntityDestination;
  board: NewBoard;
  /** Writes the store refused. A page left before its write settled is not one, nor is a busy store or a library that did not load. */
  attempts?: number;
  /** A write of it failed, for any reason: a board now under this id may be the canvas's own, made without this. */
  failed?: boolean;
}

type BoardWriters = Pick<typeof StudioBoards, 'writeSessionBoard' | 'writeNotesBoard' | 'writeNewStudioBoard'>;

function unwrittenBoards(): UnwrittenBoard[] {
  const noted = readSessionJson<UnwrittenBoard[]>(UNWRITTEN_KEY);
  return Array.isArray(noted) ? noted.filter((entry) => typeof entry?.boardId === 'string' && !!entry.destination && !!entry.board) : [];
}

function store(entries: readonly UnwrittenBoard[]): void {
  if (entries.length) writeSessionReported(UNWRITTEN_KEY, JSON.stringify(entries));
  else removeSession(UNWRITTEN_KEY);
}

export function noteUnwritten(entry: UnwrittenBoard): void {
  store([...unwrittenBoards(), entry]);
}

/** What an earlier page left to write, without the boards given up on. */
export function boardsToWrite(): UnwrittenBoard[] {
  return unwrittenBoards().filter((entry) => (entry.attempts ?? 0) < MAX_ATTEMPTS);
}

/** The device could just write a board: the ones given up on get their attempts back. */
export function retryUnwritten(): void {
  store(unwrittenBoards().map((entry) => ({ ...entry, attempts: 0 })));
}

/** The board is on the device: its note goes. */
function forgetUnwritten(boardId: string): void {
  store(unwrittenBoards().filter((entry) => entry.boardId !== boardId));
  retryUnwritten();
}

const isBoardExists = (error: unknown): boolean => error instanceof Error && 'code' in error && error.code === 'board_exists';

/** Mark a failed write on its note. Answers what to report: the failure, or, for the last refusal, that the board was given up on. */
function noteFailure(boardId: string, error: unknown, refused: boolean): unknown {
  const entries = unwrittenBoards().map((entry) => (entry.boardId === boardId ? { ...entry, failed: true, attempts: (entry.attempts ?? 0) + (refused ? 1 : 0) } : entry));
  store(entries);
  if (!refused || (entries.find((entry) => entry.boardId === boardId)?.attempts ?? 0) < MAX_ATTEMPTS) return error;
  const reason = error instanceof Error ? error.message : String(error);
  return new Error(`board ${boardId} given up on after ${MAX_ATTEMPTS} attempts, its note kept in this tab: ${reason}`, { cause: error });
}

function writeBoard({ boardId, destination, board }: UnwrittenBoard, boards: BoardWriters): Promise<void> {
  if (board.kind === 'prompt') return boards.writeSessionBoard(boardId, board.prompt, board.mode, destination, board.project);
  if (board.kind === 'notes') return boards.writeNotesBoard(boardId, board.input, destination);
  return boards.writeNewStudioBoard(boardId, board.snapshot, destination);
}

/** The same note under a new id, stored before it is written: a page left in between does not make a second one. */
function underNewId(entry: UnwrittenBoard): UnwrittenBoard {
  const moved: UnwrittenBoard = { boardId: crypto.randomUUID(), destination: entry.destination, board: entry.board };
  store(unwrittenBoards().map((noted) => (noted.boardId === entry.boardId ? moved : noted)));
  return moved;
}

/** Write a noted board and settle its note. Rejects with what is to be reported. */
export async function writeNoted(noted: UnwrittenBoard, load: () => Promise<BoardWriters>): Promise<void> {
  let entry = noted;
  let boards: BoardWriters | undefined;
  try {
    boards = await load();
    try {
      await writeBoard(entry, boards);
    } catch (error) {
      if (!isBoardExists(error)) throw error;
      // Never failed: written before the page was left, which only had no time to drop the note.
      if (entry.failed) {
        entry = underNewId(entry);
        await writeBoard(entry, boards);
      }
    }
  } catch (error) {
    throw noteFailure(entry.boardId, error, !!boards && !(error instanceof Error && error.message === STORE_BUSY));
  }
  forgetUnwritten(entry.boardId);
}
