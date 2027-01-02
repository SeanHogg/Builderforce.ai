/**
 * THE BOARD REPLICA — read a board's records out of the local-first store, and let the SERVER's
 * version of a board in without journaling it.
 *
 * Reads: one board is its header plus the children that name it (`boardChildren.ts`).
 *
 * Writes from the server (`seedFromServer`, `ingestFromServer`, `ingestServerTitle`) are not local edits. They land as
 * `imported` / `server-observed` records with a server mapping, WITHOUT a journal event — a journal
 * event would send the server its own data back. A record with an unsynced local edit is skipped, never
 * overwritten: one with a pending event, or one held back for its media (`heldBackRows.ts`), whose mapping
 * stays where it was so a server version it has not seen is a conflict when it is sent. A record the server
 * no longer lists, that the server DID once hold and that has no unsynced edit, is tombstoned locally (also
 * without an event).
 */

import { givenBoardName, isMergedMessageId } from '@builderforce/creation-canvas-contract';
import {
  destinationKey,
  scanPendingOfRow,
  selectRecords,
  settleRefusedWrites,
  type EntityDestination,
  type LocalFirstStore,
  type LocalRecord,
} from '@builderforce/local-first';
import {
  boardFromPersistedGraph,
  type CanvasBoard,
  type PersistedCanvasGraph,
  type RejectedCanvasObject,
} from '../../domain/canvasBoard';
import {
  CANVAS_BOARD,
  CANVAS_EDGE,
  CANVAS_OBJECT,
  CANVAS_RECORD_SCHEMA_VERSION,
  CANVAS_TIMELINE,
  edgePayloadOf,
  objectPayloadOf,
  persistedConnectionOf,
  persistedObjectOf,
  samePayload,
  timelineRecordId,
  type BoardPayload,
  type EdgePayload,
  type MediaPayload,
  type ObjectPayload,
  type ServerBoardSnapshot,
  type TimelinePayload,
} from './boardRecords';
import type { RecordAuthor } from './boardAuthors';
import { childRecordsOf, type BoardChildren } from './boardChildren';
import { closeSupersededRefusals, refusedWriteOffers } from './boardConflicts';
import { liveHeaderOf } from './boardHeader';
import { heldBackRowsOf } from './heldBackRows';
import { serverProvenance } from './boardWriter';
import { sameServerValue } from './boardServerForm';

/** The persisted graph of a board's records — the one conversion every reader goes through. */
export function graphOf(objects: readonly LocalRecord<ObjectPayload>[], edges: readonly LocalRecord<EdgePayload>[]): PersistedCanvasGraph {
  return {
    objects: objects.map((row) => persistedObjectOf(row.id, row.payload)),
    connections: edges.map((row) => persistedConnectionOf(row.id, row.payload)),
  };
}

export interface BoardReplica {
  boardId: string;
  header: LocalRecord<BoardPayload>;
  destination: EntityDestination;
  board: CanvasBoard;
  /** The persisted form of `board`, for diffing the next commit against. */
  graph: PersistedCanvasGraph;
  rejected: RejectedCanvasObject[];
  timeline: TimelinePayload[];
  media: LocalRecord<MediaPayload>[];
  /** The record version of every object and connection as read: the `baseVersions` of the next `commitBoardDiff`. */
  versions: Record<string, number>;
  /** The `canvasRevision` last reconciled with the server, when this board has one. */
  serverRevision?: number;
}

/** The board as the store holds it, or undefined when there is none (or it was deleted). */
export async function readBoard(store: LocalFirstStore, boardId: string): Promise<BoardReplica | undefined> {
  return store.read(async (tx) => {
    const header = await liveHeaderOf(tx, boardId);
    if (!header) return undefined;
    const children = await childRecordsOf(tx, boardId);
    const graph = graphOf(children.objects, children.edges);
    const { board, rejected } = boardFromPersistedGraph(graph);
    return {
      boardId,
      header,
      destination: header.destination,
      board,
      graph,
      rejected,
      timeline: children.timeline.map((row) => row.payload),
      media: children.media,
      versions: Object.fromEntries([...children.objects, ...children.edges].map((row) => [row.id, row.version])),
      ...(header.payload.serverRevision !== undefined ? { serverRevision: header.payload.serverRevision } : {}),
    };
  });
}

export interface BoardListEntry {
  boardId: string;
  /** Empty for a board nobody named. */
  title: string;
  folder?: string;
  updatedAt: string;
  createdAt: string;
  worldArea: BoardPayload['worldArea'];
  putAway: BoardPayload['putAway'];
  destination: EntityDestination;
}

const boardEntriesOf = (headers: readonly LocalRecord<BoardPayload>[]): BoardListEntry[] =>
  headers
    .filter((row) => !row.deletedAt)
    .map((row) => ({
      boardId: row.id,
      title: givenBoardName(row.payload.title) ?? '',
      folder: row.payload.serverFolder ?? row.payload.folder ?? undefined,
      updatedAt: row.updatedAt,
      createdAt: row.occurredAt,
      worldArea: row.payload.worldArea,
      putAway: row.payload.putAway,
      destination: row.destination,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/** Every live board on this device, newest first — the library's offline list. */
export async function listBoards(store: LocalFirstStore): Promise<BoardListEntry[]> {
  return boardEntriesOf(await store.read((tx) => tx.list<BoardPayload>(CANVAS_BOARD)));
}

/**
 * The same list with the projects each board is tied to, from its project cards: ONE scan over the object
 * records (not a query per board), in the one store read, which loads the whole snapshot each time.
 * Boards with no project card are absent from `ties`.
 */
export async function listBoardsWithTies(store: LocalFirstStore): Promise<{ boards: BoardListEntry[]; ties: Map<string, number[]> }> {
  const { headers, cards } = await store.read(async (tx) => ({
    headers: await tx.list<BoardPayload>(CANVAS_BOARD),
    cards: await selectRecords<ObjectPayload>(tx, CANVAS_OBJECT, (row) =>
      !row.deletedAt && row.payload.kind === 'project' && row.payload.resourceType === 'project'),
  }));
  const ties = new Map<string, number[]>();
  for (const card of cards) {
    const projectId = Number(card.payload.resourceId);
    if (!Number.isInteger(projectId) || projectId <= 0) continue;
    ties.set(card.payload.boardId, [...(ties.get(card.payload.boardId) ?? []), projectId]);
  }
  return { boards: boardEntriesOf(headers), ties };
}

/** The ids of this board's records (its own and its children's) with an unsent edit: a journal event, or one held back for its media. */
export async function pendingIdsOf(store: LocalFirstStore, boardId: string): Promise<Set<string>> {
  return store.read(async (tx) => {
    const ids = new Set<string>((await heldBackRowsOf(tx, boardId)).map((row) => row.id));
    await tx.scanPending((event) => {
      if (event.deadLetter) return;
      const owner = event.entityType === CANVAS_BOARD ? event.clientEntityId : (event.payload as { boardId?: string } | null)?.boardId;
      if (owner === boardId) ids.add(event.clientEntityId);
    });
    return ids;
  });
}

/** Whether this board has any unsent edit (`pendingIdsOf`). */
export async function hasPendingFor(store: LocalFirstStore, boardId: string): Promise<boolean> {
  return (await pendingIdsOf(store, boardId)).size > 0;
}

export interface IngestResult {
  written: number;
  skippedPending: number;
  removed: number;
}

const key = (entityType: string, id: string): string => `${entityType}\u0000${id}`;

type RemovablePayload = ObjectPayload | EdgePayload | TimelinePayload;
/** The rows the server can take off a board: objects, connections, and of the transcript only what a merge copied in. */
const removableRowsOf = ({ objects, edges, timeline }: BoardChildren): LocalRecord<RemovablePayload>[] =>
  [...objects, ...edges, ...timeline.filter((row) => isMergedMessageId(row.payload.clientMessageId))];

/**
 * The board's rows (`removableRowsOf`) the server ALREADY held when this is read. Taken BEFORE
 * a snapshot is requested and handed to `ingestFromServer`, so a row whose create was accepted while
 * the snapshot was in flight is never mistaken for one the server deleted.
 */
export function mappedKeysOf(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<Set<string>> {
  return store.read(async (tx) => {
    const mapped = new Set<string>();
    for (const row of removableRowsOf(await childRecordsOf(tx, boardId))) {
      if (await tx.mapping(row.entityType, row.id, destination)) mapped.add(key(row.entityType, row.id));
    }
    return mapped;
  });
}

/** The board's header with the server's word on it, over what this device keeps there. */
const headerPayloadOf = (snapshot: ServerBoardSnapshot, { title: _replaced, ...local }: BoardPayload = {}): BoardPayload => ({
  ...local,
  ...(snapshot.title ? { title: snapshot.title } : {}),
  ...(snapshot.folder !== undefined ? { serverFolder: snapshot.folder } : {}),
  // Mirrored, so a later save sends the server's folder back and not an older one. An unfiled answer does not
  // clear a folder the server never held.
  ...(snapshot.folder || (snapshot.folder === null && local.serverFolder) ? { folder: snapshot.folder } : {}),
  ...(snapshot.branchParentId !== undefined ? { branchParentId: snapshot.branchParentId } : {}),
  ...(snapshot.role !== undefined ? { role: snapshot.role } : {}),
  ...(snapshot.mode !== undefined ? { mode: snapshot.mode } : {}),
  // Never backwards: a stale snapshot must not make a newer reconcile look unreconciled.
  serverRevision: Math.max(snapshot.revision, local.serverRevision ?? 0),
});

/**
 * Write the server's board into the store (no journal events). `replaceMissing` is for a COMPLETE
 * snapshot (a reconcile): records the server once held and no longer lists are tombstoned locally.
 */
export async function ingestFromServer(
  store: LocalFirstStore,
  snapshot: ServerBoardSnapshot,
  destination: EntityDestination,
  options: { replaceMissing?: boolean; now?: () => Date; mappedBefore?: ReadonlySet<string> } = {},
): Promise<IngestResult> {
  const stamp = (options.now?.() ?? new Date()).toISOString();
  const boardId = snapshot.id;
  return store.transact(async (tx) => {
    const result: IngestResult = { written: 0, skippedPending: 0, removed: 0 };
    /** The rows with an unsynced local edit: held back for their media, or with an event waiting to be sent. */
    const unsynced = new Set<string>((await heldBackRowsOf(tx, boardId)).map((row) => key(row.entityType, row.id)));
    /** The rows with a write the server refused: the person is offered it before the server's value takes its place. */
    const refused = new Set<string>();
    const here = destinationKey(destination);
    await tx.scanPending((event) => {
      if (!event.deadLetter) unsynced.add(key(event.entityType, event.clientEntityId));
      else if (destinationKey(event.destination) === here) refused.add(key(event.entityType, event.clientEntityId));
    });
    await closeSupersededRefusals(tx, (row) => destinationKey(row.destination) !== here || refused.has(key(row.entityType, row.id)), stamp);
    const offerRefused = refusedWriteOffers(tx, snapshot, stamp);
    const versionOf = (id: string): number => snapshot.versions?.[id] ?? snapshot.revision;

    /** One server row → one record, unless the device has an unsynced edit of it or deleted it. */
    const ingest = async <T>(entityType: LocalRecord['entityType'], id: string, payload: T, version: number, author?: RecordAuthor): Promise<void> => {
      if (unsynced.has(key(entityType, id))) {
        result.skippedPending += 1;
        return;
      }
      const existing = await tx.get<T>(entityType, id);
      if (existing?.deletedAt) return;
      const mapping = await tx.mapping(entityType, id, destination);
      const known = mapping?.serverVersion ?? 0;
      // MONOTONIC: a snapshot read before this device's own push was accepted names an OLDER version of
      // the row than the one the device already holds. It never overwrites the newer local value, and it
      // never lowers what the mapping says the server holds (a lowered mapping is a false
      // `base_version_conflict` on the next push).
      // STRICTLY ahead: a mapping can also reach the snapshot's version through a conflict or refusal
      // receipt, and an EQUAL version with a different payload and no pending event is a diverged row that
      // must be ingested (an equal payload returns just below).
      if (existing && snapshot.versions?.[id] !== undefined && known > version) return;
      // A refused message of the timeline has no card to choose on: only the board and what is on it are offered.
      if (existing && entityType !== CANVAS_TIMELINE && refused.has(key(entityType, id)) && (await offerRefused(existing))) {
        result.skippedPending += 1;
        return;
      }
      await tx.putMapping({ destination, entityType, clientEntityId: id, serverId: id, serverVersion: Math.max(version, known) });
      // The row is about to hold the server's value (or already does): a change of it the server refused is over.
      await settleRefusedWrites(tx, { entityType, id, destination });
      // OWN ECHO: the server's canonical copy of what this device holds (it fills in the nulls a push leaves out) is the
      // same value — rewriting it would stamp this device's own write as a newer, server-authored version, and the tab's
      // next edit of the object would read it as another writer's. The header compares whole (it carries device fields).
      if (existing && (entityType === CANVAS_BOARD ? samePayload(existing.payload, payload) : sameServerValue(entityType, existing.payload, payload))) return;
      const record: LocalRecord<T> = existing
        ? { ...existing, version: existing.version + 1, baseVersion: existing.version, updatedAt: stamp, payload, provenance: serverProvenance(author) }
        : {
          id,
          entityType,
          schemaVersion: CANVAS_RECORD_SCHEMA_VERSION,
          version: 1,
          destination,
          occurredAt: stamp,
          updatedAt: stamp,
          payload,
          provenance: serverProvenance(author),
        };
      await tx.put(record, existing?.version);
      result.written += 1;
    };

    const header = await tx.get<BoardPayload>(CANVAS_BOARD, boardId);
    await ingest<BoardPayload>(CANVAS_BOARD, boardId, headerPayloadOf(snapshot, header?.payload), versionOf(boardId));

    const live = new Set<string>();
    for (const object of snapshot.graph.objects) {
      live.add(key(CANVAS_OBJECT, object.id));
      await ingest(CANVAS_OBJECT, object.id, objectPayloadOf(boardId, {
        ...object, canvasData: object.canvasData ?? {}, content: object.content ?? {},
      }), versionOf(object.id), snapshot.authors?.[object.id]);
    }
    for (const connection of snapshot.graph.connections) {
      live.add(key(CANVAS_EDGE, connection.id));
      await ingest(CANVAS_EDGE, connection.id, edgePayloadOf(boardId, { ...connection, metadata: connection.metadata ?? {} }), versionOf(connection.id), snapshot.authors?.[connection.id]);
    }
    for (const message of snapshot.timeline) {
      const id = timelineRecordId(boardId, message.clientMessageId);
      live.add(key(CANVAS_TIMELINE, id));
      await ingest(CANVAS_TIMELINE, id, { ...message, boardId } satisfies TimelinePayload, snapshot.revision);
    }

    if (options.replaceMissing) {
      for (const row of removableRowsOf(await childRecordsOf(tx, boardId))) {
        const listed = live.has(key(row.entityType, row.id));
        if (listed || unsynced.has(key(row.entityType, row.id))) continue;
        // Never held by the server (an unsynced local row) is not a server deletion.
        if (!(await tx.mapping(row.entityType, row.id, destination))) continue;
        // A row the server only accepted AFTER this snapshot was read is missing from it because the
        // snapshot is older, not because the server deleted it.
        if (options.mappedBefore && !options.mappedBefore.has(key(row.entityType, row.id))) continue;
        if (row.entityType !== CANVAS_TIMELINE && refused.has(key(row.entityType, row.id)) && (await offerRefused(row))) continue;
        await tx.put<RemovablePayload>({ ...row, version: row.version + 1, baseVersion: row.version, updatedAt: stamp, deletedAt: stamp, provenance: serverProvenance() }, row.version);
        await settleRefusedWrites(tx, row);
        result.removed += 1;
      }
    }
    return result;
  });
}

/**
 * A name the server has just accepted by request, written into this device's copy if it holds one under another
 * name. `held` is the name that copy had when the request was made. While it still has it, the new name is written,
 * whatever else of the header is unsent; another name given here since then is newer, and stays. Empty: a copy nobody had
 * named. With no copy at the time (undefined), any unsent change of the one that came since may be a name, and keeps it.
 *
 * The header's own server version is not known from the answer, so the board no longer counts as reconciled: the
 * next reconcile reads it in once and takes that version, and the next local change is sent on top of it.
 */
export function ingestServerTitle(store: LocalFirstStore, boardId: string, title: string, destination: EntityDestination, held?: string): Promise<void> {
  return store.transact(async (tx) => {
    const header = await liveHeaderOf(tx, boardId);
    if (!header || header.payload.title === title || destinationKey(header.destination) !== destinationKey(destination)) return;
    if (held === undefined) {
      const unsent: string[] = [];
      await scanPendingOfRow(tx, boardId, (event) => { if (!event.deadLetter) unsent.push(event.eventId); }, destination);
      if (unsent.length) return;
    } else if ((header.payload.title ?? '') !== held && header.provenance?.source === 'local') return;
    await settleRefusedWrites(tx, header);
    const { serverRevision: _reconciled, ...kept } = header.payload;
    await tx.put<BoardPayload>({ ...header, version: header.version + 1, baseVersion: header.version, updatedAt: new Date().toISOString(), payload: { ...kept, title }, provenance: serverProvenance() }, header.version);
  });
}

/** First open of a server board with no replica: the whole snapshot, once. */
export function seedFromServer(
  store: LocalFirstStore,
  snapshot: ServerBoardSnapshot,
  destination: EntityDestination,
  options: { now?: () => Date } = {},
): Promise<IngestResult> {
  return ingestFromServer(store, snapshot, destination, options);
}
