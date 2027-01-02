/**
 * THE BOARD COMMIT — every edit to a board is ONE transaction: the changed records and their
 * journal events commit together or not at all.
 *
 * `commitBoardDiff(prev, next)` is the autosave: it diffs the two boards per object and per
 * connection (the signature of design §3) and writes only what changed — adds, edits, and deletes as
 * tombstones — so an edit's journal event is the size of one card, not of the board. The rules about
 * WHEN a write is journaled, what operation and base version it carries, and what it waits on live in
 * `boardJournal.ts`; this module decides WHAT is written.
 *
 * A board is always created locally first (`createBoard`), under the destination the creation guard
 * allows: unbound for a signed-out caller, the account's for a signed-in one. A viewport-only change
 * is a local write (this device's own, never journaled, never merged).
 */

import {
  guardCreationBinding,
  type EntityDestination,
  type LocalFirstStore,
  type LocalFirstTransaction,
  type LocalRecord,
} from '@builderforce/local-first';
import { persistedGraphFromBoard, type CanvasBoard } from '../../domain/canvasBoard';
import { privateUploadUrl } from '@/lib/canvasMediaStore';
import { writeRecord, type JournalContext } from './boardJournal';
import type { BlobStore } from './blobStore';
import { recordTabConflict } from './boardConflicts';
import { withWriter, writtenByTab } from './boardWriter';
import { changedBoardPayload, createdBoardPayload } from './boardChange';
import { childRecordsOf } from './boardChildren';
import { liveHeaderOf } from './boardHeader';
import { isSent } from './heldBackRows';
import { mergeFields } from './boardFieldMerge';
import {
  CANVAS_BOARD,
  CANVAS_EDGE,
  CANVAS_MEDIA,
  CANVAS_OBJECT,
  CANVAS_TIMELINE,
  diffGraphs,
  edgePayloadOf,
  mediaIdsIn,
  objectPayloadOf,
  rewriteMediaRefs,
  samePayload,
  sameExceptMediaUrls,
  syncedBoardPayload,
  timelineRecordId,
  type BoardPayload,
  type EdgePayload,
  type MediaPayload,
  type MediaRewrite,
  type ObjectPayload,
  type TimelinePayload,
} from './boardRecords';

export interface BoardWriteContext extends JournalContext {
  store: LocalFirstStore;
  /** The device's bytes: what a copy of another board's media is made from (`boardMediaAdopt.ts`). */
  blobs?: BlobStore;
  /** Told when such a copy was stored: it waits for its upload, and no journal event says so. */
  onMediaCopied?: () => void;
}

export type BoardCommitErrorCode = 'board_not_found' | 'board_exists' | 'destination_forged' | 'destination_required' | 'cross_destination';

export class BoardCommitError extends Error {
  constructor(readonly code: BoardCommitErrorCode, message: string = code) {
    super(message);
    this.name = 'BoardCommitError';
  }
}

export interface BoardCommitResult {
  written: number;
  deleted: number;
  /** Ids another tab changed since this tab last read them: kept as conflicts, not overwritten. */
  conflicts: string[];
  /** The version of every row this commit wrote: the caller's `baseVersions` for its next commit. */
  versions: Record<string, number>;
  /**
   * The rows another writer had changed that this commit MERGED its own fields into (no conflict), by id,
   * with the merged payload now stored. The caller's board does not have the other writer's fields yet.
   */
  merged: Record<string, unknown>;
}

const EMPTY_BOARD: CanvasBoard = { nodes: [], edges: [] };

async function liveHeader(tx: LocalFirstTransaction, boardId: string): Promise<LocalRecord<BoardPayload>> {
  const header = await liveHeaderOf(tx, boardId);
  if (!header) throw new BoardCommitError('board_not_found', `No local board: ${boardId}`);
  return header;
}

/**
 * The header write: journaled only when what SYNCS changed (title, folder, mode, …). A write of this device's own fields
 * (the camera, the role) leaves a workspace board's `updatedAt` alone: it is compared with the server's to pick the newer
 * name (`newerTitle`). A guest's board has no server time, and the camera write is what moves it up its list of recent boards.
 */
async function writeHeader(
  tx: LocalFirstTransaction,
  ctx: JournalContext,
  existing: LocalRecord<BoardPayload> | undefined,
  boardId: string,
  payload: BoardPayload,
  destination: EntityDestination,
): Promise<LocalRecord<BoardPayload>> {
  const syncedChanged = !existing || !samePayload(syncedBoardPayload(existing.payload), syncedBoardPayload(payload));
  return writeRecord(tx, ctx, existing, {
    entityType: CANVAS_BOARD,
    id: boardId,
    payload,
    destination,
    syncPayload: existing ? changedBoardPayload(payload, existing.payload) : createdBoardPayload(payload),
    journal: syncedChanged,
    keepUpdatedAt: !syncedChanged && existing?.destination.kind === 'bound',
  });
}

/** What a person sets on a board from its header. Its camera and its role are kept there too, and are no work on it. */
const SET_BY_A_PERSON = ['title', 'folder', 'mode', 'worldArea'] as const satisfies readonly (keyof BoardPayload)[];

/** Work on a draft that was put away brings it back, in the transaction that keeps the work (`putAwayDrafts.ts`). */
async function bringBack(tx: LocalFirstTransaction, ctx: JournalContext, header: LocalRecord<BoardPayload>): Promise<void> {
  if (header.payload.putAway) await writeHeader(tx, ctx, header, header.id, { ...header.payload, putAway: null }, header.destination);
}

/**
 * Whether SOMEONE ELSE changed the stored record since this tab last read it: its version is not the
 * one this tab holds (`baseVersion`), it was not written by this very tab (its own commit or echo
 * is rebased silently), and it is not already what this tab proposes. Another tab, and a server
 * read-in of a collaborator's edit, both qualify; whether the stored value is only this tab's own
 * echo (equal to what the session last committed) is decided by the caller against its base.
 * A tab that passes no version for a row (it added the row, or does not track versions) never conflicts.
 */
function editedByAnotherWriter(existing: LocalRecord, baseVersion: number | undefined, proposed: unknown, tabId: string | undefined): boolean {
  return baseVersion !== undefined && existing.version !== baseVersion && !existing.deletedAt
    && !writtenByTab(existing, tabId) && !samePayload(existing.payload, proposed);
}

export interface CommitOptions {
  /**
   * The record versions this tab holds (`BoardReplica.versions`, then `BoardCommitResult.versions`
   * after each commit). A row whose stored version moved on is another tab's edit: it is kept as a
   * conflict instead of being overwritten.
   */
  baseVersions?: Readonly<Record<string, number>>;
  /**
   * Rows an earlier commit of this tab merged another writer's fields into, which the caller's board does
   * not show yet: the stored value is NOT this tab's own echo, so it is merged again, never overwritten.
   */
  mergeIds?: ReadonlySet<string>;
  /** The rewrite `next` already had (`boardMediaAdopt.ts`): the values it is compared with get it too, so it is no difference between writers. */
  ownMedia?: MediaRewrite;
}

/** A stale tab may still carry the local URL for an upload that already completed. */
async function rewriteUploadedMedia<T>(tx: LocalFirstTransaction, boardId: string, payload: T): Promise<T> {
  const ids = mediaIdsIn(payload);
  const media = await Promise.all(ids.map((id) => tx.get<MediaPayload>(CANVAS_MEDIA, id)));
  for (const record of media) {
    if (!record || record.deletedAt || record.payload.boardId !== boardId || !record.payload.storageKey || record.payload.status !== 'uploaded') continue;
    const { storageKey } = record.payload;
    payload = rewriteMediaRefs(payload, record.id, { url: privateUploadUrl(storageKey), storageKey });
  }
  return payload;
}

/** Write a diff of objects and connections under `boardId`; returns how many rows it wrote and tombstoned. */
async function writeGraphDiff(
  tx: LocalFirstTransaction,
  ctx: JournalContext,
  header: LocalRecord<BoardPayload>,
  prev: CanvasBoard,
  next: CanvasBoard,
  options: CommitOptions = {},
): Promise<BoardCommitResult> {
  const boardId = header.id;
  const prior = persistedGraphFromBoard(prev);
  const diff = diffGraphs(prior, persistedGraphFromBoard(next));
  const priorObjects = new Map(prior.objects.map((object) => [object.id, object]));
  const priorEdges = new Map(prior.connections.map((connection) => [connection.id, connection]));
  const result: BoardCommitResult = { written: 0, deleted: 0, conflicts: [], versions: {}, merged: {} };
  const ownMedia: MediaRewrite = options.ownMedia ?? ((value) => value);
  /** One upsert: written, or kept as a conflict when another tab got there first. */
  const upsert = async <T>(entityType: typeof CANVAS_OBJECT | typeof CANVAS_EDGE, id: string, draft: T): Promise<void> => {
    let proposed: T = await rewriteUploadedMedia(tx, boardId, draft);
    const existing = await tx.get<T>(entityType, id);
    if (existing && !existing.deletedAt && samePayload(existing.payload, proposed)) {
      result.versions[id] = existing.version;
      return;
    }
    const another = existing !== undefined && (editedByAnotherWriter(existing, options.baseVersions?.[id], proposed, ctx.tabId)
      || (options.mergeIds?.has(id) === true && !existing.deletedAt && !samePayload(existing.payload, proposed)));
    if (existing && another && sameExceptMediaUrls(existing.payload, proposed)) {
      // The upload queue moved this object's media to its uploaded url: take that, write nothing.
      result.versions[id] = existing.version;
      return;
    }
    if (existing && another) {
      const basePayload = entityType === CANVAS_OBJECT
        ? (priorObjects.has(id) ? objectPayloadOf(boardId, priorObjects.get(id)!) : undefined)
        : (priorEdges.has(id) ? edgePayloadOf(boardId, priorEdges.get(id)!) : undefined);
      const rewrittenBase = basePayload && await rewriteUploadedMedia(tx, boardId, ownMedia(basePayload));
      if (!rewrittenBase) {
        await recordTabConflict(tx, ctx, existing, proposed);
        result.conflicts.push(id);
        return;
      }
      const theirs = await rewriteUploadedMedia(tx, boardId, ownMedia(existing.payload));
      if (!samePayload(theirs, rewrittenBase)) {
        // The stored value moved on from what this tab held: a conflict only where both changed the SAME field.
        const merge = mergeFields<unknown>(rewrittenBase, proposed, theirs);
        if (merge.conflict) {
          await recordTabConflict(tx, ctx, existing, proposed);
          result.conflicts.push(id);
          return;
        }
        proposed = merge.payload as T;
        result.merged[id] = proposed;
        if (samePayload(existing.payload, proposed)) {
          result.versions[id] = existing.version;
          return;
        }
      }
    }
    const written = await writeRecord(tx, ctx, existing, { entityType, id, payload: proposed, destination: header.destination, boardId });
    result.versions[id] = written.version;
    result.written += 1;
  };
  for (const object of diff.upsertObjects) await upsert(CANVAS_OBJECT, object.id, objectPayloadOf(boardId, object));
  for (const connection of diff.upsertConnections) await upsert(CANVAS_EDGE, connection.id, edgePayloadOf(boardId, connection));
  // Edges first: nothing may point at an object the same commit removes.
  for (const [type, ids] of [[CANVAS_EDGE, diff.deleteConnectionIds], [CANVAS_OBJECT, diff.deleteObjectIds]] as const) {
    for (const id of ids) {
      const existing = await tx.get<EdgePayload | ObjectPayload>(type, id);
      if (!existing || existing.deletedAt) continue;
      await writeRecord(tx, ctx, existing, { entityType: type, id, payload: existing.payload, destination: header.destination, boardId, deleted: true });
      result.deleted += 1;
    }
  }
  return result;
}

async function writeTimelineMessage(
  tx: LocalFirstTransaction,
  ctx: JournalContext,
  header: LocalRecord<BoardPayload>,
  message: Omit<TimelinePayload, 'boardId'>,
  ownMedia?: MediaRewrite,
): Promise<boolean> {
  const id = timelineRecordId(header.id, message.clientMessageId);
  const existing = await tx.get<TimelinePayload>(CANVAS_TIMELINE, id);
  // Append-only: of a message already written, only where its media is may change, and only until it is sent.
  if (existing && (!ownMedia || existing.deletedAt || await isSent(tx, existing))) return false;
  const said = existing && ownMedia ? ownMedia(existing.payload) : { ...message, boardId: header.id };
  // An upload can finish before the message that names it is stored, and a sent message is never changed.
  const payload = await rewriteUploadedMedia<TimelinePayload>(tx, header.id, said);
  if (existing && samePayload(existing.payload, payload)) return false;
  await writeRecord(tx, ctx, existing, {
    entityType: CANVAS_TIMELINE,
    id,
    payload,
    destination: header.destination,
    boardId: header.id,
  });
  return true;
}

export interface NewBoardInput {
  boardId: string;
  header: BoardPayload;
  board?: CanvasBoard;
  timeline?: ReadonlyArray<Omit<TimelinePayload, 'boardId'>>;
  /** The creation destination: unbound when signed out, the account's when signed in. */
  destination: EntityDestination;
}

/** `createBoard` inside the caller's transaction (the legacy import adds its own marker to the same one). */
export async function writeNewBoard(tx: LocalFirstTransaction, ctx: JournalContext, input: NewBoardInput): Promise<BoardCommitResult> {
  const binding = guardCreationBinding({ entityType: CANVAS_BOARD, destination: input.destination, accountKnown: input.destination.kind === 'bound' });
  if (!binding.ok) throw new BoardCommitError(binding.reason);
  if (await tx.get(CANVAS_BOARD, input.boardId)) throw new BoardCommitError('board_exists', `Board already exists: ${input.boardId}`);
  const header = await writeHeader(tx, ctx, undefined, input.boardId, input.header, binding.destination);
  const result = await writeGraphDiff(tx, ctx, header, EMPTY_BOARD, input.board ?? EMPTY_BOARD);
  for (const message of input.timeline ?? []) {
    if (await writeTimelineMessage(tx, ctx, header, message)) result.written += 1;
  }
  return result;
}

/** Create a board on this device — always local first, then synced. */
export function createBoard(ctx: BoardWriteContext, input: NewBoardInput): Promise<BoardCommitResult> {
  return ctx.store.transact((tx) => writeNewBoard(tx, withWriter(ctx), input));
}

/** The autosave: ONE transaction writing exactly what changed between `prev` and `next`. */
export function commitBoardDiff(ctx: BoardWriteContext, boardId: string, prev: CanvasBoard, next: CanvasBoard, options: CommitOptions = {}): Promise<BoardCommitResult> {
  return ctx.store.transact(async (tx) => {
    const writer = withWriter(ctx), header = await liveHeader(tx, boardId);
    const result = await writeGraphDiff(tx, writer, header, prev, next, options);
    if (result.written || result.deleted || result.conflicts.length) await bringBack(tx, writer, header);
    return result;
  });
}

/** Rename, file, or change the mode of a board — and carry this device's viewport, which is never journaled. */
export function updateBoardHeader(ctx: BoardWriteContext, boardId: string, patch: Partial<BoardPayload>): Promise<LocalRecord<BoardPayload>> {
  return ctx.store.transact(async (tx) => {
    const header = await liveHeader(tx, boardId), { payload } = header;
    const workedOn = SET_BY_A_PERSON.some((field) => field in patch && (patch[field] ?? null) !== (payload[field] ?? null));
    return writeHeader(tx, withWriter(ctx), header, boardId, { ...payload, ...(payload.putAway && workedOn ? { putAway: null } : {}), ...patch }, header.destination);
  });
}

/**
 * Append one transcript message (immutable, keyed by `clientMessageId`). Returns whether anything was written.
 * With `ownMedia`, one that is stored and not sent yet has that rewrite applied to its stored value.
 */
export function appendTimelineMessage(ctx: BoardWriteContext, boardId: string, message: Omit<TimelinePayload, 'boardId'>, ownMedia?: MediaRewrite): Promise<boolean> {
  return ctx.store.transact(async (tx) => {
    const writer = withWriter(ctx), header = await liveHeader(tx, boardId);
    const written = await writeTimelineMessage(tx, writer, header, message, ownMedia);
    if (written) await bringBack(tx, writer, header);
    return written;
  });
}

/**
 * Delete a board: its header is tombstoned with an event; its children go with it locally. `still` is asked of the header in the same
 * transaction. False: it said no, and the board is as it was.
 */
export function deleteBoard(ctx: BoardWriteContext, boardId: string, still?: (header: LocalRecord<BoardPayload>) => boolean): Promise<boolean> {
  return ctx.store.transact(async (tx) => {
    const header = await liveHeader(tx, boardId);
    if (still && !still(header)) return false;
    const children = await childRecordsOf(tx, boardId);
    for (const row of [...children.edges, ...children.objects, ...children.timeline, ...children.media]) {
      await writeRecord(tx, ctx, row, { entityType: row.entityType, id: row.id, payload: row.payload, destination: row.destination, boardId, journal: false, deleted: true });
    }
    await writeRecord(tx, ctx, header, { entityType: CANVAS_BOARD, id: boardId, payload: header.payload, destination: header.destination, syncPayload: syncedBoardPayload(header.payload), deleted: true });
    return true;
  });
}
