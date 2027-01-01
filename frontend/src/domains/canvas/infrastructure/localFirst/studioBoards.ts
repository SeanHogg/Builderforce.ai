/**
 * THE STUDIO'S BOARDS ON THIS DEVICE — create, list, rename, merge and remove, over the replica.
 *
 * This is what `localCanvasStore.ts` was to `localStorage`, for callers that are not an open canvas
 * (the start flow, the library, the draft notice, the Brain's `show_canvas`, a turn that outlived its
 * board). Nothing here reads or writes `localStorage` for a board: a board is records in the store, and
 * the one reader of the old key is `legacyBoardImport`.
 *
 * A board is ALWAYS created locally first (design §7), under the destination the person is in: unbound
 * for a guest or for someone with no workspace yet, the workspace's for someone in one. There is no
 * "local-" id and no fallback branch: the id is the board's id on the server too.
 *
 * THIS MODULE KNOWS NO COMPOSITION ROOT. The runtime (store, blobs) and the destination are handed in
 * through `bindStudioBoardPorts`, which `lib/pendingWork` calls when it loads this
 * module; the shell-level surfaces reach it only through that door, so the library stays out of the
 * first paint of every route.
 */

import { destinationKey, type EntityDestination, type LocalFirstStore } from '@builderforce/local-first';
import type { ChatMode } from '@/lib/brain';
import {
  mergedLocalCreationSnapshot,
  newLocalCreationBoardSnapshot,
  newLocalCreationSessionSnapshot,
  type LocalCreationSnapshot,
  type ProjectTie,
} from '../../domain/boardSnapshot';
import type { BlobStore } from './blobStore';
import type { AdoptOptions } from './boardMediaAdopt';
import { bindBoardToAccount } from './boardBind';
import { BoardCommitError, createBoard, deleteBoard, updateBoardHeader, type BoardWriteContext } from './boardCommit';
import { dehydrateBoardMedia } from './boardMediaUrls';
import { openBoardSession, activeBoardSession } from './boardSession';
import { ingestServerTitle, listBoardsWithTies, readBoard, type BoardReplica } from './boardReplica';
import { isBoardAccepted } from './boardSyncOutcome';
import { canEditSession } from '@/lib/creationSessionTypes';
import { readBoardHeader, type BoardHeader } from './boardHeader';
import { readBoardObjects, type BoardObjectsRead } from './boardObjectsRead';
import { mediaIdsIn, type BoardPayload } from './boardRecords';

/** One row of the device's board list: enough to list and open a board without reading it. */
export interface LocalCreationEntry {
  sessionId: string;
  title: string;
  folder?: string;
  updatedAt: string;
  /** The projects the board is tied to (its project cards); only the workspace list fills it. */
  projectIds?: number[];
}

type StoredTimeline = NonNullable<LocalCreationSnapshot['timeline']>;

/** What these verbs need of the Studio runtime. */
export interface StudioBoardsRuntime {
  store: LocalFirstStore;
  ctx: BoardWriteContext;
  blobs: BlobStore;
}

export interface StudioBoardPorts {
  runtime(): Promise<StudioBoardsRuntime | undefined>;
  destination(): EntityDestination;
  /** Whether the person's workspace role sends boards at all; absent, it does. */
  mayPushBoards?(): boolean;
  /** Called once a board is gone (the checkpoint sidecar is the caller's to sweep). */
  afterRemove?(boardId: string): void;
}

let ports: StudioBoardPorts | undefined;

export function bindStudioBoardPorts(next: StudioBoardPorts): void {
  ports = next;
}

function bound(): StudioBoardPorts {
  if (!ports) throw new Error('studio_boards_unbound');
  return ports;
}

async function runtimeOrThrow(): Promise<StudioBoardsRuntime> {
  const runtime = await bound().runtime();
  if (!runtime) throw new Error('studio_storage_unavailable');
  return runtime;
}

/** Write a new board with the id the caller already handed out. Throws when the device cannot hold it. */
export async function writeNewStudioBoard(boardId: string, snapshot: LocalCreationSnapshot, destination: EntityDestination = bound().destination()): Promise<void> {
  const runtime = await runtimeOrThrow();
  await createBoard(runtime.ctx, {
    boardId,
    destination,
    header: {
      title: snapshot.title,
      ...(snapshot.folder ? { folder: snapshot.folder } : {}),
      ...(snapshot.mode ? { mode: snapshot.mode } : {}),
      ...(snapshot.initialPrompt ? { initialPrompt: snapshot.initialPrompt } : {}),
    },
    board: { nodes: snapshot.nodes, edges: snapshot.edges },
    timeline: (snapshot.timeline ?? []).map((message) => ({ ...message })),
  });
}

export const writeSessionBoard = (boardId: string, prompt: string, mode: ChatMode | undefined, destination: EntityDestination, project?: ProjectTie): Promise<void> =>
  writeNewStudioBoard(boardId, newLocalCreationSessionSnapshot(prompt, mode, project).snapshot, destination);

export const writeNotesBoard = (boardId: string, input: { title?: string; text?: string; stickies: readonly string[] }, destination: EntityDestination): Promise<void> =>
  writeNewStudioBoard(boardId, newLocalCreationBoardSnapshot(input).snapshot, destination);

/** The transcript a replica holds, in the stored shape, oldest first. */
export function storedTimelineOf(replica: BoardReplica): StoredTimeline {
  return [...replica.timeline]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((message) => ({
      clientMessageId: message.clientMessageId,
      role: message.role,
      body: message.body,
      ...(message.metadata ? { metadata: message.metadata as NonNullable<StoredTimeline[number]['metadata']> } : {}),
      createdAt: message.createdAt,
    }));
}

/** A replica in the snapshot shape the canvas's helpers (room, merge, checkpoint) speak. */
export function snapshotOfReplica(replica: BoardReplica): LocalCreationSnapshot {
  const payload = replica.header.payload;
  return {
    version: 1,
    title: payload.title,
    folder: payload.serverFolder ?? payload.folder ?? undefined,
    ...(payload.initialPrompt ? { initialPrompt: payload.initialPrompt } : {}),
    ...(payload.mode ? { mode: payload.mode } : {}),
    timeline: storedTimelineOf(replica),
    nodes: replica.board.nodes,
    edges: replica.board.edges,
    ...(payload.viewport ? { viewport: payload.viewport } : {}),
    updatedAt: replica.header.updatedAt,
  };
}

export async function readLocalCreationSession(boardId: string): Promise<LocalCreationSnapshot | null> {
  const runtime = await bound().runtime();
  const replica = runtime ? await readBoard(runtime.store, boardId) : undefined;
  return replica ? snapshotOfReplica(replica) : null;
}

/**
 * What is on each of these boards this device holds — objects only, all in one read
 * (`readBoardObjects`). For staging boards in a list, where `readLocalCreationSession` would read
 * and sort each whole board. With no storage, nothing is held.
 */
export async function readHeldBoardNodes(boardIds: readonly string[]): Promise<BoardObjectsRead> {
  const runtime = await bound().runtime();
  return runtime && boardIds.length ? readBoardObjects(runtime.store, boardIds) : { nodes: new Map(), failed: [] };
}

type HeldBoards = ReturnType<typeof listBoardsWithTies>;
let listing: { store: LocalFirstStore; boards: HeldBoards } | undefined;

/**
 * The device's boards, one snapshot load for every list asked for while it is under way: a rail refresh
 * asks for two, and the library and the switcher for theirs at the same moment. A commit ends the
 * sharing, so a list asked for after a write never joins a load from before it.
 */
function heldBoards(store: LocalFirstStore): HeldBoards {
  if (listing?.store === store) return listing.boards;
  const mine = { store, boards: listBoardsWithTies(store) };
  listing = mine;
  const end = (): void => {
    unsubscribe();
    if (listing === mine) listing = undefined;
  };
  const unsubscribe = store.subscribe(end);
  void mine.boards.then(end, end);
  return mine.boards;
}

async function entries(keep: (destination: EntityDestination) => boolean, withTies = false): Promise<LocalCreationEntry[]> {
  const runtime = await bound().runtime();
  if (!runtime) return [];
  const { boards, ties } = await heldBoards(runtime.store);
  return boards
    .filter((entry) => keep(entry.destination))
    .map((entry) => {
      const projectIds = withTies ? ties.get(entry.boardId) : undefined;
      return { sessionId: entry.boardId, title: entry.title, ...(entry.folder ? { folder: entry.folder } : {}), updatedAt: entry.updatedAt, ...(projectIds ? { projectIds } : {}) };
    });
}

/** Boards built before anybody was signed in (or with no workspace yet): the ones sign-in can bind. Newest first. */
export const listLocalCreationSessions = (): Promise<LocalCreationEntry[]> => entries((destination) => destination.kind === 'unbound');

/** Boards bound to the workspace in use: the library's offline list (the server's list stays the online one). */
export async function listWorkspaceBoards(): Promise<LocalCreationEntry[]> {
  const mine = destinationKey(bound().destination());
  return entries((destination) => destination.kind === 'bound' && destinationKey(destination) === mine, true);
}

/**
 * Write the CONTENT of a board — objects, connections, transcript, this device's camera — through the
 * open session if there is one. A board the device does not hold yet is created from the snapshot, so
 * a room joiner's first board is kept (the old store wrote it whole). One that names media then goes through
 * the session too, which gives the board its own copy of any that is another board's.
 */
export async function writeLocalCreationSession(boardId: string, snapshot: Pick<LocalCreationSnapshot, 'nodes' | 'edges' | 'timeline' | 'viewport'> & Partial<Pick<LocalCreationSnapshot, 'title'>>, options?: AdoptOptions): Promise<void> {
  const runtime = await runtimeOrThrow();
  const state = { board: { nodes: snapshot.nodes, edges: snapshot.edges }, timeline: snapshot.timeline ?? [], ...(snapshot.viewport ? { viewport: snapshot.viewport } : {}) };
  const open = activeBoardSession(boardId);
  if (open) {
    await open.commit(state, options);
    return;
  }
  let replica = await readBoard(runtime.store, boardId);
  if (!replica) {
    const board = dehydrateBoardMedia({ nodes: snapshot.nodes, edges: snapshot.edges });
    const namesMedia = mediaIdsIn([board, state.timeline]).length > 0;
    await writeNewStudioBoard(boardId, { version: 1, title: snapshot.title ?? 'Untitled session', nodes: board.nodes, edges: board.edges, ...(snapshot.timeline && !namesMedia ? { timeline: snapshot.timeline } : {}), ...(snapshot.viewport ? { viewport: snapshot.viewport } : {}), updatedAt: new Date().toISOString() });
    if (!namesMedia) return;
    replica = await readBoard(runtime.store, boardId);
    if (!replica) throw new Error('board_not_created');
  }
  const session = openBoardSession(runtime.ctx, replica);
  try {
    await session.commit(state, options);
  } finally {
    session.dispose();
  }
}

/**
 * Whether a new name for this board is the server's to take or refuse: the journal would not carry it there.
 * Another workspace's copy is never sent to this one; a role that may not edit the board is refused only at the
 * push, long after the name was shown as saved; and a workspace role that sends nothing leaves it here, unless the
 * server never heard of the board: that one is this device's to name.
 */
async function serverTakesName(store: LocalFirstStore, header: BoardHeader): Promise<boolean> {
  if (header.destination.kind !== 'bound') return false;
  const { destination, mayPushBoards } = bound();
  const mine = destination();
  if (destinationKey(header.destination) !== destinationKey(mine)) return true;
  if (header.payload.role && !canEditSession(header.payload.role)) return true;
  return mayPushBoards?.() === false && isBoardAccepted(store, header.id, mine);
}

/** The change is the server's to make. `title`: the name this device's copy has now, when it has one. */
export interface AskServer { title?: string }

/**
 * Rename, file or change the mode of a board — the header, which syncs. Answers `AskServer`, with nothing
 * written, when the change is the server's to make: this device holds no such board (or has no storage), or
 * the patch is a name its journal would not carry (`serverTakesName`).
 */
export async function updateLocalCreationSession(
  boardId: string,
  patch: { title?: string; folder?: string | null; mode?: ChatMode; role?: BoardPayload['role'] },
): Promise<AskServer | undefined> {
  const runtime = await bound().runtime();
  const header = runtime ? await readBoardHeader(runtime.store, boardId) : undefined;
  if (!runtime || !header) return {};
  if ((patch.title !== undefined || patch.folder !== undefined) && await serverTakesName(runtime.store, header)) return { title: header.payload.title };
  // Merge only the edited fields inside the transaction. A concurrent role refresh
  // or mode change must never replay a title read before the person's rename.
  const changes: Partial<BoardPayload> = {};
  const title = patch.title?.trim().slice(0, 80);
  if (title) changes.title = title;
  // A move replaces the server's last word on the folder too, or that would go on being shown. null: in no folder.
  if (patch.folder !== undefined) Object.assign(changes, { folder: patch.folder?.trim().slice(0, 120) || null, serverFolder: undefined });
  if (patch.mode) changes.mode = patch.mode;
  if (patch.role && patch.role !== header.payload.role) changes.role = patch.role;
  if (Object.keys(changes).length) await updateBoardHeader(runtime.ctx, boardId, changes);
  return undefined;
}

/**
 * The server took this name by request: the device's copy, if there is one, has it too (one can arrive while the
 * request is out). `held` is the name `AskServer` gave when the request was made.
 */
export async function recordServerTitle(boardId: string, title: string, held?: string): Promise<void> {
  const runtime = await bound().runtime();
  if (runtime) await ingestServerTitle(runtime.store, boardId, title, bound().destination(), held);
}

/**
 * Delete a board: tombstoned (it syncs as a delete), its local bytes released, and — only once the
 * delete has committed — its sidecars swept. A failed delete keeps the checkpoints with the board.
 */
export async function removeLocalCreationSession(boardId: string): Promise<void> {
  const runtime = await bound().runtime();
  const replica = runtime ? await readBoard(runtime.store, boardId) : undefined;
  if (runtime && replica) {
    await deleteBoard(runtime.ctx, boardId);
    for (const media of replica.media) await runtime.blobs.delete(media.id);
  }
  bound().afterRemove?.(boardId);
}

/** Bind an account-less board to the workspace `destination` names. Undefined when there is nothing to bind. */
export async function bindStudioBoard(boardId: string, destination: EntityDestination): Promise<{ title: string } | undefined> {
  const runtime = await bound().runtime();
  const replica = runtime ? await readBoard(runtime.store, boardId) : undefined;
  if (!runtime || !replica) return undefined;
  try {
    const outcome = await bindBoardToAccount(runtime.ctx, boardId, destination);
    return outcome.status === 'bound' ? { title: replica.header.payload.title } : undefined;
  } catch (error) {
    // A board that belongs to ANOTHER account is not this person's to bind: quiet, never a failure notice.
    if (error instanceof BoardCommitError && error.code === 'cross_destination') return undefined;
    throw error;
  }
}

/**
 * Fold source boards into the target and remove the now-redundant sources. A source's bytes go with it, so a
 * picture of a source that cannot be copied to the target rejects the merge: nothing is written or removed.
 */
export async function mergeLocalCreationSessions(targetBoardId: string, sourceBoardIds: string[]): Promise<LocalCreationSnapshot | null> {
  const target = await readLocalCreationSession(targetBoardId);
  if (!target) return null;
  const sources: LocalCreationSnapshot[] = [];
  const merged: string[] = [];
  for (const id of sourceBoardIds.filter((candidate) => candidate !== targetBoardId)) {
    const snapshot = await readLocalCreationSession(id);
    if (snapshot) { sources.push(snapshot); merged.push(id); }
  }
  if (!sources.length) return target;
  const next = mergedLocalCreationSnapshot(target, sources);
  await writeLocalCreationSession(targetBoardId, next, { mustCopyFrom: new Set(merged) });
  for (const id of merged) await removeLocalCreationSession(id);
  return readLocalCreationSession(targetBoardId);
}
