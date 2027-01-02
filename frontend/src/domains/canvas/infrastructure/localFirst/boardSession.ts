/**
 * ONE OPEN BOARD — what the canvas holds between "the board opened" and "the board closed", over the
 * local-first store.
 *
 * The canvas renders React state, and the replica is the thing that is kept. A `BoardSession` is the
 * seam between them: it remembers the board AS LAST COMMITTED (so an autosave is a per-object diff,
 * not a rewrite), the record versions this tab holds (so another tab's edit of the same object is a
 * conflict, not a silent overwrite), and the transcript ids already written (so a message is appended
 * once). Every write of this board from this tab — autosave, a held Brain write, a room snapshot —
 * goes through the same session and is serialised, so the tab can never conflict with itself.
 *
 * A board names only media it holds: content that names another board's is given its own copy first
 * (`boardMediaAdopt.ts`), inside the same serialised turn, so a later save never overtakes it.
 *
 * It is plain TypeScript: no React, no network. The hooks (`useCanvasSession`, `useCanvasSessionSync`)
 * call `commit` and `rebase`; they do not decide what a diff is.
 */

import { boardSignature } from '../../application/PersistCanvas';
import { settledBrainMirror } from '@/lib/canvasBrainMirror';
import type { CanvasBoard } from '../../domain/canvasBoard';
import { commitBoardDiff, updateBoardHeader, type BoardCommitResult, type BoardWriteContext } from './boardCommit';
import { boardMediaAdopter, type AdoptOptions } from './boardMediaAdopt';
import { dehydrateBoardMedia } from './boardMediaUrls';
import type { BoardReplica } from './boardReplica';
import { MEDIA_URL_PREFIX, type BoardViewport } from './boardRecords';
import { openBoardTranscript, type StoredTimeline } from './boardTranscript';

/** The part of the canvas that is kept: the board, its transcript, and this device's own camera. */
export interface BoardState {
  board: CanvasBoard;
  timeline: StoredTimeline;
  viewport?: BoardViewport;
}

export interface BoardSession {
  readonly boardId: string;
  /** Write what changed since the last commit, in order after any earlier commit. */
  commit(state: BoardState, options?: AdoptOptions): Promise<BoardCommitResult>;
  /** Keep this device's own camera now: a pan changes no card, so no commit would follow to carry it. */
  keepViewport(viewport: BoardViewport): Promise<void>;
  /** Append transcript rows now (commenters and viewers keep their chat turns; nothing waits on the autosave debounce). */
  appendMessages(messages: StoredTimeline): Promise<void>;
  /** The store's board replaced what this session holds (a server reconcile): diff from it from now on. */
  rebase(replica: BoardReplica): void;
  /** Whether the store holds a record this tab did not write (another tab's edit, a seed). */
  changedExternally(replica: BoardReplica): boolean;
  /** Run `work` behind every earlier write of this board from this tab (a server read-in is such a write), and before any later one. */
  exclusive<T>(work: () => Promise<T>): Promise<T>;
  /** Whether a commit is in flight or queued. */
  busy(): boolean;
  dispose(): void;
}

const openSessions = new Map<string, BoardSession>();

let onScreen: string | null = null;

/** The board the person is looking at — what media added through a bare `File` belongs to. */
export function setOnScreenBoard(boardId: string | null): void {
  onScreen = boardId;
}

export function onScreenBoardId(): string | null {
  return onScreen;
}

/** The session of the board this tab has open, when it has one — every in-tab writer of that board goes through it. */
export function activeBoardSession(boardId: string): BoardSession | undefined {
  return openSessions.get(boardId);
}

/**
 * The board as it is KEPT. The Brain object's run-state flags are volatile and never stored or
 * synced; its authored mirror (transcript, trace, last answer) is kept as of the last SETTLED turn
 * (`settledBrainMirror`, against `held`, the board last kept) - the mirror rewriting it on every tool
 * call of a run is not fourteen edits, the settled turn is one.
 */
const keptBoard = (board: CanvasBoard, held?: CanvasBoard): CanvasBoard => settledBrainMirror(board, held);

const sameViewport = (a: BoardViewport | undefined, b: BoardViewport): boolean => a !== undefined && a.x === b.x && a.y === b.y && a.zoom === b.zoom && a.own === b.own;

/** `shared` false: for the last write of a board that is closed already, so no other writer of this tab is given it. */
export function openBoardSession(ctx: BoardWriteContext, replica: BoardReplica, shared = true): BoardSession {
  const boardId = replica.boardId;
  let prev = keptBoard(replica.board);
  let prevSignature = boardSignature(prev);
  let versions: Record<string, number> = { ...replica.versions };
  let viewport = replica.header.payload.viewport;
  let tail: Promise<unknown> = Promise.resolve();
  let queued = 0;
  /** Rows the store holds merged values of that the screen has not been rebased onto yet. */
  const unshown = new Set<string>();
  const adoptMedia = boardMediaAdopter(ctx, boardId);
  const transcript = openBoardTranscript(ctx, boardId, adoptMedia);
  transcript.follow(replica.timeline);
  /** Whether the media the board was OPENED with has been looked at: the first save does it, changed or not. */
  let mediaChecked = false;
  /** The store names this board's copy of media the screen still names on another board. */
  let mediaMoved = false;

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    queued += 1;
    // A write that failed was told to its own caller; the next one runs all the same.
    const run = tail.then(work, work).finally(() => { queued -= 1; });
    tail = run;
    return run;
  };

  /** This device's own camera: written locally, never journaled (its synced payload is unchanged). Runs INSIDE a `serial` turn. */
  const writeViewport = async (next: BoardViewport): Promise<void> => {
    if (sameViewport(viewport, next)) return;
    await updateBoardHeader(ctx, boardId, { viewport: next });
    viewport = next;
  };

  const session: BoardSession = {
    boardId,
    commit: (state, options) => serial(async () => {
      const result: BoardCommitResult = { written: 0, deleted: 0, conflicts: [], versions: {}, merged: {} };
      // The store holds `media:<id>`, never the object URL the page renders the bytes with.
      const board = keptBoard(dehydrateBoardMedia(state.board), prev);
      const signature = boardSignature(board);
      const changed = signature !== prevSignature;
      // Both before the first write: a copy that must succeed and does not leaves the board as it was.
      const writeMessages = await transcript.prepare(state.timeline, options);
      const ownMedia = (changed || !mediaChecked) && signature.includes(MEDIA_URL_PREFIX) ? await adoptMedia(board, options) : undefined;
      if (changed || ownMedia) {
        const next = ownMedia ? ownMedia(board) : board;
        const committed = await commitBoardDiff(ctx, boardId, prev, next, { baseVersions: versions, mergeIds: unshown, ...(ownMedia ? { ownMedia } : {}) });
        // A row this commit merged another writer's fields into: the screen does not have them yet, so the
        // session says the store moved on (`changedExternally`) until the screen has followed it, and the
        // next commit of that row merges again instead of writing the screen's older value over them.
        for (const id of Object.keys(committed.merged)) unshown.add(id);
        const kept = new Set([...board.nodes.map((node) => node.id), ...board.edges.map((edge) => edge.id)]);
        versions = Object.fromEntries(Object.entries({ ...versions, ...committed.versions }).filter(([id]) => kept.has(id)));
        prev = next;
        // Of the board as the SCREEN has it: the same screen again is nothing to save.
        prevSignature = signature;
        if (ownMedia) mediaMoved = true;
        Object.assign(result, committed);
      }
      mediaChecked = true;
      await writeMessages();
      if (state.viewport) await writeViewport(state.viewport);
      return result;
    }),
    keepViewport: (next) => serial(() => writeViewport(next)),
    appendMessages: (messages) => serial(async () => (await transcript.prepare(messages))()),
    exclusive: (work) => serial(work),
    rebase(next) {
      prev = keptBoard(next.board);
      prevSignature = boardSignature(prev);
      versions = { ...next.versions };
      transcript.follow(next.timeline);
      // The held camera stays: `next` may have been read before this tab's last camera write, and a move back to
      // exactly the camera it names would then be skipped as already stored.
      unshown.clear();
      mediaMoved = false;
    },
    changedExternally(next) {
      if (unshown.size > 0 || mediaMoved) return true;
      const ours = Object.keys(versions);
      const theirs = Object.keys(next.versions);
      return ours.length !== theirs.length || theirs.some((id) => versions[id] !== next.versions[id]);
    },
    busy: () => queued > 0,
    dispose() {
      if (openSessions.get(boardId) === session) openSessions.delete(boardId);
    },
  };
  if (shared) openSessions.set(boardId, session);
  return session;
}
