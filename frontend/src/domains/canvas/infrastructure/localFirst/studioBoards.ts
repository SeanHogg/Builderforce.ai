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

import { givenBoardName, type SessionArea } from '@builderforce/creation-canvas-contract';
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
import { BoardCommitError, deleteBoard, updateBoardHeader, type BoardWriteContext } from './boardCommit';
import { openBoardSession, activeBoardSession } from './boardSession';
import { ingestServerTitle, listBoardsWithTies, readBoard, type BoardReplica } from './boardReplica';
import { isBoardAccepted } from './boardSyncOutcome';
import { canEditSession } from '@/lib/creationSessionTypes';
import { readBoardHeader, type BoardHeader } from './boardHeader';
import { boardHeaderChanges, type BoardHeaderPatch } from './boardHeaderPatch';
import { readBoardObjects, type BoardObjectsRead } from './boardObjectsRead';
import type { BoardPayload } from './boardRecords';
import { createBoardRecord, ensureBoardRecord } from './boardRecord';
import { draftTouched, isHostDraft, nothingOnBoard } from './hostDrafts';
import { holdPutAway, putAwayExpired, releasePutAway, unlessKept } from './putAwayDrafts';
import { saveWaiting } from './waitingSaves';

export { carryDraftArea, carryOwedAreas } from './draftArea';
export { claimDrafts, moveOldDraft } from './draftClaim';

/** One row of the device's board list: enough to list and open a board without reading it. */
export interface LocalCreationEntry {
  sessionId: string;
  title: string;
  folder?: string;
  updatedAt: string;
  createdAt?: string;
  /** Where a person put the draft on the World's ground; absent while nobody did. */
  worldArea?: SessionArea;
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

/** The header of a new board: only what somebody set. A default name is none. */
function headerOf({ title, folder, mode, initialPrompt }: BoardStart): BoardPayload {
  const name = givenBoardName(title);
  return { ...(name ? { title: name } : {}), ...(folder ? { folder } : {}), ...(mode ? { mode } : {}), ...(initialPrompt ? { initialPrompt } : {}) };
}

/** What a board is called and filed under as it is made. */
type BoardStart = Pick<BoardPayload, 'title' | 'folder' | 'mode' | 'initialPrompt'>;

/** See to it that this device holds the board (`ensureBoardRecord`): `start` is for one it does not hold yet. */
export async function ensureBoard(boardId: string, start: BoardStart = {}, destination: EntityDestination = bound().destination()): Promise<void> {
  await ensureBoardRecord((await runtimeOrThrow()).ctx, boardId, destination, headerOf(start));
}

/** Write a new board with the id the caller already handed out. Throws when the device cannot hold it. */
export async function writeNewStudioBoard(boardId: string, snapshot: LocalCreationSnapshot, destination: EntityDestination = bound().destination()): Promise<void> {
  const runtime = await runtimeOrThrow();
  await createBoardRecord(runtime.ctx, {
    boardId,
    destination,
    header: headerOf(snapshot),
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
    title: givenBoardName(payload.title) ?? '',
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
    .filter((entry) => !entry.putAway && keep(entry.destination))
    .map((entry) => {
      const projectIds = withTies ? ties.get(entry.boardId) : undefined;
      return { sessionId: entry.boardId, title: entry.title, ...(entry.folder ? { folder: entry.folder } : {}), updatedAt: entry.updatedAt, createdAt: entry.createdAt, ...(entry.worldArea ? { worldArea: entry.worldArea } : {}), ...(projectIds ? { projectIds } : {}) };
    });
}

/** Boards built before anybody was signed in (or with no workspace yet): the ones sign-in can bind. Newest first. */
export const listLocalCreationSessions = (): Promise<LocalCreationEntry[]> => entries((destination) => destination.kind === 'unbound');

/** Boards bound to the workspace in use: the library's offline list (the server's list stays the online one). */
export async function listWorkspaceBoards(): Promise<LocalCreationEntry[]> {
  const mine = destinationKey(bound().destination());
  return entries((destination) => destination.kind === 'bound' && destinationKey(destination) === mine, true);
}

/** Deletes the drafts that were put away and that nobody can bring back any more (`putAwayDrafts.ts`). */
export async function deletePutAwayDrafts(now = Date.now()): Promise<void> {
  const runtime = await bound().runtime();
  if (!runtime) return;
  for (const entry of (await heldBoards(runtime.store)).boards) {
    if (!putAwayExpired(entry, now)) continue;
    // It may have come back, or be a workspace's, since the list was read: its header says, as it is deleted.
    await unlessKept(entry.boardId, () => removeLocalCreationSession(entry.boardId, ({ destination, payload: { putAway }, updatedAt }) => putAwayExpired({ destination, putAway, updatedAt }, now)));
  }
}

/**
 * Write the CONTENT of a board — objects, connections, transcript, this device's camera — through the
 * open session if there is one. A board the device does not hold yet is created first, so a room joiner's
 * first board is kept. The session gives the board its own copy of any media that is another board's.
 */
export async function writeLocalCreationSession(boardId: string, snapshot: Pick<LocalCreationSnapshot, 'nodes' | 'edges' | 'timeline' | 'viewport'> & Partial<Pick<LocalCreationSnapshot, 'title'>>, options?: AdoptOptions): Promise<void> {
  const runtime = await runtimeOrThrow();
  const state = { board: { nodes: snapshot.nodes, edges: snapshot.edges }, timeline: snapshot.timeline ?? [], ...(snapshot.viewport ? { viewport: snapshot.viewport } : {}) };
  let open = activeBoardSession(boardId);
  let replica: BoardReplica | undefined;
  if (!open) {
    await ensureBoard(boardId, { title: snapshot.title });
    if (!nothingOnBoard(snapshot)) draftTouched(boardId);
    replica = await readBoard(runtime.store, boardId);
    // Opened by another writer meanwhile: one session a board, or the two would not know of each other's changes.
    open = activeBoardSession(boardId);
  }
  if (open) {
    await open.commit(state, options);
    return;
  }
  if (!replica) throw new Error('board_not_created');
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

/** The change is the server's to make. `title`: the name this device's copy has now, when there is a copy; empty for one nobody named. */
export interface AskServer { title?: string }

/**
 * Rename, file or change the mode of a board — the header, which syncs. Answers `AskServer`, with nothing
 * written, when the change is the server's to make: this device holds no such board (or has no storage), the patch takes the
 * name of a workspace's board away (`title` null), or it is a name its journal would not carry (`serverTakesName`). A draft is put away with everything this page
 * still had to save on it, or not at all: a save after it would bring the draft back.
 */
export async function updateLocalCreationSession(
  boardId: string,
  patch: BoardHeaderPatch,
): Promise<AskServer | undefined> {
  if (patch.putAway) await saveWaiting(boardId);
  const runtime = await bound().runtime();
  let header = runtime ? await readBoardHeader(runtime.store, boardId) : undefined;
  // Merge only the edited fields inside the transaction. A concurrent role refresh
  // or mode change must never replay a title read before the person's rename.
  const changes = boardHeaderChanges(patch), { title } = changes;
  if (patch.putAway) await holdPutAway(boardId);
  if (runtime && !header && isHostDraft(boardId) && Object.keys(changes).length) {
    // The person's own doing, and no server has this board to ask. It is made with what they set.
    await ensureBoard(boardId, changes);
    header = await readBoardHeader(runtime.store, boardId);
    // What it was made with is not written again. A creation that was under way already knew nothing of it.
    for (const field of Object.keys(changes) as (keyof BoardPayload)[]) if ((header?.payload[field] ?? null) === (changes[field] ?? null)) delete changes[field];
  }
  if (!runtime || !header) return {};
  const ask: AskServer = { title: header.payload.title ?? '' };
  // A header without a name says nothing of the name there (`syncedBoardPayload`), so taking one away is asked.
  if (patch.title === null && header.destination.kind === 'bound') return ask;
  if ((patch.title !== undefined || patch.folder !== undefined) && await serverTakesName(runtime.store, header)) return ask;
  if (patch.role && patch.role !== header.payload.role) changes.role = patch.role;
  if (Object.keys(changes).length) await updateBoardHeader(runtime.ctx, boardId, changes);
  if (patch.putAway === false) releasePutAway(boardId);
  // A name is something on a draft, as an object is.
  if (title) draftTouched(boardId);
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
 * delete has committed — its sidecars swept. A failed delete keeps the checkpoints with the board, and so does `still` saying no of its header.
 */
export async function removeLocalCreationSession(boardId: string, still?: (header: BoardHeader) => boolean): Promise<void> {
  const runtime = await bound().runtime();
  const replica = runtime ? await readBoard(runtime.store, boardId) : undefined;
  if (runtime && replica) {
    if (!await deleteBoard(runtime.ctx, boardId, still)) return;
    for (const media of replica.media) await runtime.blobs.delete(media.id);
  }
  bound().afterRemove?.(boardId);
}

/** Bind an account-less board to the workspace `destination` names. Undefined when there is nothing to bind. `worldArea`: the place it is owed there. */
export async function bindStudioBoard(boardId: string, destination: EntityDestination): Promise<{ title: string; worldArea?: SessionArea } | undefined> {
  const runtime = await bound().runtime();
  const replica = runtime ? await readBoard(runtime.store, boardId) : undefined;
  if (!runtime || !replica) return undefined;
  try {
    const outcome = await bindBoardToAccount(runtime.ctx, boardId, destination), { worldArea } = replica.header.payload;
    return outcome.status === 'bound' ? { title: snapshotOfReplica(replica).title, ...(worldArea && { worldArea }) } : undefined;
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
