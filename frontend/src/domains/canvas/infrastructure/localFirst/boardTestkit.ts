/**
 * TEST KIT for the board library: a real IndexedDB-backed store over `fake-indexeddb`, a boards
 * factory, and a fake of the server's `/api/sync/v1/push` and of its board-scoped pull (`transport`,
 * what `pullBoardSource` reads: the records of the named, readable boards, paged by cursor).
 *
 * The fake mirrors the rules the library relies on, nothing more: receipts keyed by device and wire event id,
 * replayed as the server replays them (`createReceiptJournal`: an accepted one is a `duplicate`, a `conflict` stays
 * one), a child held `dependency_pending` until its board and dependencies are accepted, a per-entity version
 * bumped on every accepted write, `conflict` when an update's `baseVersion` is not the version held (and for any
 * edit of a tombstone: delete wins), always naming the version the server holds, and a `canvas_revision` per board
 * that counts every accepted write. A board's header follows the rules of `BOARD_HEADER_CASES`, which the real API
 * is held to as well. It is not the server; the real importers are `api/`'s.
 */

import { createIndexedDbLocalFirstStore, type IndexedDbLocalFirstStore, type LeaseLockManager } from '@builderforce/local-first/indexed-db';
import type { EntityDestination, HttpSyncFetch, JournalEvent, LocalRecord, SyncPullInput, SyncReceipt, SyncTransport } from '@builderforce/local-first';
import { createReceiptJournal } from '@builderforce/local-first/testing';
import { givenBoardName, replacesUnseenFolder, replacesUnseenName, UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import type { CanvasBoard } from '../../domain/canvasBoard';
import type { CanvasObject } from '../../domain/canvasObject';
import { createBlobStore, type BlobStore } from './blobStore';
import type { BoardWriteContext } from './boardCommit';
import {
  CANVAS_BOARD,
  CANVAS_EDGE,
  CANVAS_OBJECT,
  CANVAS_TIMELINE,
  persistedConnectionOf,
  persistedObjectOf,
  type BoardPayload,
  type EdgePayload,
  type ObjectPayload,
  type ServerBoardSnapshot,
  type TimelinePayload,
} from './boardRecords';
import type { SentBoardHeader } from './boardChange';

export const ACCOUNT = {
  kind: 'bound', platformInstance: 'https://builderforce.example', accountId: 'account-1', tenantId: 'tenant-1',
} as const satisfies EntityDestination;

export const AT = '2026-11-24T12:00:00.000Z';

let counter = 0;
/** A UUID-shaped id that is stable per call order within a run (the sync envelope wants UUIDs). */
export const uuid = (): string => {
  counter += 1;
  return `00000000-0000-4000-8000-${counter.toString(16).padStart(12, '0')}`;
};

export function openTestStore(indexedDB: IDBFactory, dbName: string, ownerId = 'device-a', extra: { busyTimeoutMs?: number } = {}): IndexedDbLocalFirstStore {
  return createIndexedDbLocalFirstStore({ indexedDB, dbName, partition: 'test', ownerId, locks: null, ...extra });
}

export const testContext = (store: IndexedDbLocalFirstStore, deviceId = 'device-a'): BoardWriteContext => ({ store, deviceId, now: () => new Date(AT) });

export function openTestBlobs(indexedDB: IDBFactory, dbName: string): BlobStore {
  // `crypto.subtle` is not in every test host; a hash only has to be stable here.
  return createBlobStore({ indexedDB, dbName, opfs: null, estimate: async () => undefined, hash: async (data) => `sha:${data.byteLength}` });
}

/** `navigator.locks` for the tabs of one browser (only `ifAvailable`): the names held now, and the request that takes one. */
export function openTestLocks(): LeaseLockManager & { held: Set<string> } {
  const held = new Set<string>();
  return {
    held,
    request: async (name, _options, whileHeld) => {
      const free = !held.has(name);
      held.add(name);
      return Promise.resolve(whileHeld(free ? { name } : null)).finally(() => { if (free) held.delete(name); });
    },
  };
}

export const sticky = (id: string, x: number, title = 'Note'): CanvasObject => ({
  id, type: 'creation', position: { x, y: 0 }, data: { kind: 'sticky', title },
});

export const boardOf = (nodes: CanvasObject[], edges: CanvasBoard['edges'] = []): CanvasBoard => ({ nodes, edges });

export const link = (id: string, source: string, target: string): CanvasBoard['edges'][number] => ({ id, source, target, type: 'smoothstep', data: { connectionKind: 'reference' } });

interface Entity { entityType: string; id: string; version: number; payload: unknown; deleted: boolean }

export interface FakeBoardServer {
  fetch: HttpSyncFetch;
  /** Push requests that reached the server (a refused or offline one is not counted). */
  pushes: JournalEvent[][];
  attempts: number;
  /** What the next requests do, in order: fail with a status (and `Retry-After`) before succeeding. */
  failWith: Array<{ status: number; retryAfter?: string }>;
  offline: boolean;
  /** Holds every push until released — to observe concurrency. */
  gate?: Promise<void>;
  inFlight: number;
  maxInFlight: number;
  entity(type: string, id: string): Entity | undefined;
  revision(boardId: string): number;
  /** The server's view of a board as one snapshot (what a fake reconcile source can hand over directly). */
  snapshot(boardId: string): ServerBoardSnapshot;
  /** The board-scoped pull (`pull` only; pushes go through `fetch`). The board payload carries `canvasRevision`. */
  transport: SyncTransport;
  /** Every pull request the transport answered. */
  pulls: SyncPullInput[];
  /** The person loses access to the board: a pull no longer carries it. */
  revoke(boardId: string): void;
  /** A collaborator edits an object on the server (a room/poll delivery, a Brain write). */
  collaboratorEdit(boardId: string, objectId: string, patch: Partial<ObjectPayload['content']>): void;
  collaboratorDeleteObject(boardId: string, objectId: string): void;
  collaboratorAddObject(boardId: string, object: ObjectPayload): void;
}

/** A header as any client sends it: an older one leaves fields out. */
type SentHeader = Partial<SentBoardHeader>;

/**
 * A board's header as the server holds it after a write, always with a title and a mode: what the write sets, over what was held or the
 * defaults of a new board (`importSyncedCanvasBoard`). Undefined when the title is refused. `oldApi`: the whole header as it comes.
 */
function headerAfter({ titleWas, folderWas: _folderWas, ...sent }: SentHeader, held: BoardPayload | undefined, oldApi: boolean): BoardPayload | undefined {
  if (oldApi ? !sent.title?.trim() : [sent.title, titleWas].some((name) => name?.trim() === '')) return undefined;
  const title = oldApi ? sent.title : givenBoardName(sent.title) ?? held?.title ?? UNNAMED_SESSION;
  const folder = sent.folder === undefined ? held?.folder : sent.folder;
  return { ...sent, title, mode: sent.mode ?? (oldApi ? undefined : held?.mode) ?? 'chat', ...(folder === undefined ? {} : { folder }) };
}

const HEADER_FIELDS = ['title', 'mode', 'folder'] as const;
/**
 * Whether the board says all of `after` already. A header that says nothing of the folder (`sent`) leaves it. `folderCounts`:
 * one that does is a change, also where it names the folder the board is in.
 */
const sameHeader = (held: unknown, after: unknown, { folder }: SentHeader, folderCounts: boolean): boolean =>
  HEADER_FIELDS.every((field) => (field === 'folder' && (folderCounts || folder === undefined) ? folder === undefined : (held as BoardPayload)[field] === (after as BoardPayload)[field]));

/** A header that gives no name and no folder, and says so: it is set on the board as it is now, and asks nobody (`importSyncedCanvasBoard`). */
const setsModeAtMost = ({ title, titleWas, folder }: SentHeader, isCreate: boolean): boolean =>
  titleWas !== undefined && givenBoardName(title) === undefined && (title === undefined || title.trim() !== '') && (isCreate ? !folder : folder === undefined);

/** `oldApi`: one from before a header said only what somebody set (the `before` of `BOARD_HEADER_CASES`). */
export function createFakeBoardServer({ oldApi = false }: { oldApi?: boolean } = {}): FakeBoardServer {
  const entities = new Map<string, Entity>();
  const revisions = new Map<string, number>();
  const receipts = createReceiptJournal();
  const accepted = new Set<string>();
  const key = (type: string, id: string): string => `${type}\u0000${id}`;
  const boardOfEvent = (event: JournalEvent): string => event.entityType === CANVAS_BOARD ? event.clientEntityId : (event.payload as { boardId: string }).boardId;
  const bump = (boardId: string): void => { revisions.set(boardId, (revisions.get(boardId) ?? 0) + 1); };

  function apply(event: JournalEvent): Pick<SyncReceipt, 'status' | 'serverVersion' | 'detail'> {
    if (event.dependsOn.some((id) => !accepted.has(id))) return { status: 'dependency_pending', detail: 'dependency_unresolved' };
    const existing = entities.get(key(event.entityType, event.clientEntityId));
    if (event.entityType !== CANVAS_BOARD && !entities.get(key(CANVAS_BOARD, boardOfEvent(event)))) return { status: 'dependency_pending', detail: 'canvas_board_unresolved' };
    const isDelete = event.operation === 'delete', isCreate = event.operation === 'create';
    const header = event.entityType === CANVAS_BOARD && !isDelete ? event.payload as SentHeader : undefined;
    // Nothing is put on a deleted board, and none is made again. An old API answers a write of the board itself like that of any deleted record.
    const board = entities.get(key(CANVAS_BOARD, boardOfEvent(event)));
    if (board?.deleted && !isDelete && !(header && oldApi)) return { status: 'rejected', detail: 'canvas_board_deleted' };
    const overNow = !oldApi && !!existing && !existing.deleted && !!header && setsModeAtMost(header, isCreate)
      && (isCreate || (event.baseVersion !== undefined && event.baseVersion < existing.version));
    if (isCreate && !overNow) {
      const payload = header ? headerAfter(header, undefined, oldApi) : event.payload;
      if (payload === undefined) return { status: 'rejected', detail: 'canvas_board_title_invalid' };
      // Another device's create of the same record: the same value is acknowledged, another one is a conflict that names the version.
      if (existing && !existing.deleted) {
        return (header ? sameHeader(existing.payload, payload, header, oldApi) : JSON.stringify(existing.payload) === JSON.stringify(payload))
          ? { status: 'accepted', serverVersion: existing.version }
          : { status: 'conflict', detail: 'entity_already_imported', serverVersion: existing.version };
      }
      if (existing) return { status: 'conflict', detail: 'entity_already_imported', serverVersion: existing.version };
      entities.set(key(event.entityType, event.clientEntityId), { entityType: event.entityType, id: event.clientEntityId, version: 1, payload, deleted: false });
      bump(boardOfEvent(event));
      return { status: 'accepted', serverVersion: 1 };
    }
    if (!existing) return { status: 'rejected', detail: 'entity_not_imported' };
    const base = overNow ? existing.version : event.baseVersion;
    if (base === undefined) return { status: 'rejected', detail: 'base_version_required' };
    // Delete wins: an edit of a tombstone is never applied, and there is no timestamp tie-break.
    if (existing.deleted) return { status: 'conflict', detail: 'entity_deleted', serverVersion: existing.version };
    // An edit is made over the very version the server holds: one behind it, or ahead of it, is a conflict.
    // Nor does a name or a folder replace one its writer never saw, whatever version it names.
    const held = existing.payload as BoardPayload;
    const unseen = !oldApi && !!header && (replacesUnseenName(held.title, header) || replacesUnseenFolder(held.folder, header));
    if (unseen || (isDelete ? base < existing.version : base !== existing.version)) return { status: 'conflict', detail: 'base_version_conflict', serverVersion: existing.version };
    // The default mode is what an older client's creation says where nobody chose one.
    const sent = header && isCreate && header.mode === 'chat' ? { ...header, mode: undefined } : header;
    const payload = sent ? headerAfter(sent, held, oldApi) : event.payload;
    if (payload === undefined) return { status: 'rejected', detail: 'canvas_board_title_invalid' };
    // A header that changes nothing is accepted as it stands. An older client that names a folder has numbered its next write on a new version.
    if (sent && sameHeader(held, payload, sent, oldApi || sent.titleWas === undefined)) return { status: 'accepted', serverVersion: existing.version };
    existing.version += 1;
    existing.payload = payload;
    existing.deleted = isDelete;
    bump(boardOfEvent(event));
    return { status: 'accepted', serverVersion: existing.version };
  }

  const revoked = new Set<string>();
  const recordOf = (row: Entity): LocalRecord => ({
    id: row.id,
    entityType: row.entityType as LocalRecord['entityType'],
    schemaVersion: 1,
    version: row.version,
    destination: ACCOUNT,
    occurredAt: AT,
    updatedAt: AT,
    payload: row.entityType === CANVAS_BOARD ? { ...(row.payload as BoardPayload), canvasRevision: revisions.get(row.id) ?? 0 } : row.payload,
    ...(row.deleted ? { deletedAt: AT } : {}),
  });
  const boardOfEntity = (row: Entity): string | undefined => (row.entityType === CANVAS_BOARD ? row.id : (row.payload as { boardId?: string }).boardId);

  const server: FakeBoardServer = {
    pushes: [], attempts: 0, failWith: [], offline: false, inFlight: 0, maxInFlight: 0, pulls: [],
    transport: {
      push: () => Promise.reject(new Error('fake_board_server_pushes_through_fetch')),
      async pull(input) {
        server.pulls.push(input);
        if (server.offline) throw new TypeError('Failed to fetch');
        const wanted = new Set(input.boardIds ?? []);
        const rows = [...entities.values()]
          .filter((row) => { const boardId = boardOfEntity(row); return boardId !== undefined && wanted.has(boardId) && !revoked.has(boardId); })
          .sort((a, b) => (a.entityType + a.id < b.entityType + b.id ? -1 : 1));
        // The cursor is the offset into the board's records.
        const offset = Number(input.cursor ?? 0);
        const size = input.limit;
        const page = rows.slice(offset, offset + size);
        const more = offset + size < rows.length;
        return { records: page.map(recordOf), ...(more ? { cursor: String(offset + size) } : {}) };
      },
    },
    revoke: (boardId) => { revoked.add(boardId); },
    fetch: async (_url, init) => {
      server.attempts += 1;
      if (server.offline) throw new TypeError('Failed to fetch');
      const failure = server.failWith.shift();
      if (failure) {
        return {
          ok: false, status: failure.status, json: async () => ({ error: 'unavailable' }),
          headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? failure.retryAfter ?? null : null) },
        };
      }
      server.inFlight += 1;
      server.maxInFlight = Math.max(server.maxInFlight, server.inFlight);
      try {
        if (server.gate) await server.gate;
        const batch = JSON.parse(init.body) as { deviceId: string; events: JournalEvent[] };
        server.pushes.push(batch.events);
        const out = batch.events.map((event): SyncReceipt => {
          const seen = receipts.replay(batch.deviceId, event);
          if (seen) return seen;
          const result: SyncReceipt = { eventId: event.eventId, receivedAt: AT, serverId: event.clientEntityId, ...apply(event) };
          // Only what was decided is kept: an event that waits, or was refused, is decided again when it is sent again.
          if (result.status === 'accepted' || result.status === 'conflict') receipts.record(batch.deviceId, event, result);
          if (result.status === 'accepted') accepted.add(event.eventId);
          return result;
        });
        return { ok: true, status: 200, json: async () => ({ receipts: out }), headers: { get: () => null } };
      } finally {
        server.inFlight -= 1;
      }
    },
    entity: (type, id) => entities.get(key(type, id)),
    revision: (boardId) => revisions.get(boardId) ?? 0,
    snapshot(boardId) {
      const live = (type: string): Entity[] => [...entities.values()].filter((row) => row.entityType === type && !row.deleted && (row.payload as { boardId?: string }).boardId === boardId);
      const board = entities.get(key(CANVAS_BOARD, boardId));
      if (!board) throw new Error(`fake_board_server: no board ${boardId} was pushed; it holds ${[...entities.values()].map((row) => `${row.entityType} ${row.id}`).join(', ') || 'nothing'}`);
      const header = board.payload as BoardPayload;
      return {
        id: boardId,
        title: givenBoardName(header.title) ?? '',
        ...(header.folder ? { folder: header.folder } : {}),
        revision: revisions.get(boardId) ?? 0,
        graph: {
          objects: live(CANVAS_OBJECT).map((row) => persistedObjectOf(row.id, row.payload as ObjectPayload)),
          connections: live(CANVAS_EDGE).map((row) => persistedConnectionOf(row.id, row.payload as EdgePayload)),
        },
        timeline: live(CANVAS_TIMELINE).map((row) => { const { boardId: _b, ...message } = row.payload as TimelinePayload; return message; }),
        versions: Object.fromEntries([...entities.values()].map((row) => [row.id, row.version])),
      };
    },
    collaboratorEdit(boardId, objectId, patch) {
      const row = entities.get(key(CANVAS_OBJECT, objectId))!;
      const payload = row.payload as ObjectPayload;
      row.payload = { ...payload, content: { ...payload.content, ...patch } };
      row.version += 1;
      bump(boardId);
    },
    collaboratorDeleteObject(boardId, objectId) {
      const row = entities.get(key(CANVAS_OBJECT, objectId))!;
      row.deleted = true;
      row.version += 1;
      bump(boardId);
    },
    collaboratorAddObject(boardId, object) {
      entities.set(key(CANVAS_OBJECT, object.id), { entityType: CANVAS_OBJECT, id: object.id, version: 1, payload: object, deleted: false });
      bump(boardId);
    },
  };
  return server;
}
