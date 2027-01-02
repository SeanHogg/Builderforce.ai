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
 * is held to as well. It is not the server; the real importers are `api/`'s. What a write comes to is `boardWritesTestkit.ts`.
 */

import { createIndexedDbLocalFirstStore, type IndexedDbLocalFirstStore, type LeaseLockManager } from '@builderforce/local-first/indexed-db';
import type { EntityDestination, HttpSyncFetch, JournalEvent, LocalFirstStore, LocalRecord, SyncPullInput, SyncReceipt, SyncTransport } from '@builderforce/local-first';
import { createReceiptJournal } from '@builderforce/local-first/testing';
import { givenBoardName } from '@builderforce/creation-canvas-contract';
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
import { createBoardRecords, type Entity } from './boardWritesTestkit';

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

export const testContext = (store: LocalFirstStore, deviceId = 'device-a'): BoardWriteContext => ({ store, deviceId, now: () => new Date(AT) });

export function openTestBlobs(indexedDB: IDBFactory, dbName: string): BlobStore {
  // `crypto.subtle` is not in every test host; a hash only has to be stable here.
  return createBlobStore({ indexedDB, dbName, opfs: null, estimate: async () => undefined, hash: async (data) => `sha:${data.byteLength}` });
}

/** `navigator.locks` for the tabs of one browser (`ifAvailable` and `shared`): the names held now, and the request that takes one. */
export function openTestLocks(): LeaseLockManager & { held: Set<string> } {
  const held = new Set<string>();
  /** Who shares each name that is not held by one alone. */
  const sharers = new Map<string, Set<symbol>>();
  return {
    held,
    request: async (name, options, whileHeld) => {
      if ('mode' in options) {
        while (held.has(name) && !sharers.has(name)) await new Promise((next) => { setTimeout(next); });
        if (!held.has(name)) sharers.set(name, new Set());
        const mine = Symbol(name);
        sharers.get(name)!.add(mine);
        held.add(name);
        return Promise.resolve(whileHeld({ name })).finally(() => {
          const others = sharers.get(name);
          if (others?.delete(mine) && !others.size) { sharers.delete(name); held.delete(name); }
        });
      }
      const free = !held.has(name);
      if (free) sharers.delete(name);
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

/** `oldApi`: one from before a header said only what somebody set (the `before` of `BOARD_HEADER_CASES`). */
export function createFakeBoardServer({ oldApi = false }: { oldApi?: boolean } = {}): FakeBoardServer {
  const records = createBoardRecords(oldApi);
  const receipts = createReceiptJournal();
  const revoked = new Set<string>();
  const recordOf = (row: Entity): LocalRecord => ({
    id: row.id,
    entityType: row.entityType as LocalRecord['entityType'],
    schemaVersion: 1,
    version: row.version,
    destination: ACCOUNT,
    occurredAt: AT,
    updatedAt: AT,
    payload: row.entityType === CANVAS_BOARD ? { ...(row.payload as BoardPayload), canvasRevision: records.revision(row.id) } : row.payload,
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
        const rows = records.all()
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
          const result: SyncReceipt = { eventId: event.eventId, receivedAt: AT, serverId: event.clientEntityId, ...records.apply(event) };
          // Only what was decided is kept: an event that waits, or was refused, is decided again when it is sent again.
          if (result.status === 'accepted' || result.status === 'conflict') receipts.record(batch.deviceId, event, result);
          return result;
        });
        return { ok: true, status: 200, json: async () => ({ receipts: out }), headers: { get: () => null } };
      } finally {
        server.inFlight -= 1;
      }
    },
    entity: records.entity,
    revision: records.revision,
    snapshot(boardId) {
      const live = (type: string): Entity[] => records.all().filter((row) => row.entityType === type && !row.deleted && (row.payload as { boardId?: string }).boardId === boardId);
      const board = records.entity(CANVAS_BOARD, boardId);
      if (!board) throw new Error(`fake_board_server: no board ${boardId} was pushed; it holds ${records.all().map((row) => `${row.entityType} ${row.id}`).join(', ') || 'nothing'}`);
      const header = board.payload as BoardPayload;
      return {
        id: boardId,
        title: givenBoardName(header.title) ?? '',
        ...(header.folder ? { folder: header.folder } : {}),
        revision: records.revision(boardId),
        graph: {
          objects: live(CANVAS_OBJECT).map((row) => persistedObjectOf(row.id, row.payload as ObjectPayload)),
          connections: live(CANVAS_EDGE).map((row) => persistedConnectionOf(row.id, row.payload as EdgePayload)),
        },
        timeline: live(CANVAS_TIMELINE).map((row) => { const { boardId: _b, ...message } = row.payload as TimelinePayload; return message; }),
        versions: Object.fromEntries(records.all().map((row) => [row.id, row.version])),
      };
    },
    collaboratorEdit(boardId, objectId, patch) {
      const row = records.entity(CANVAS_OBJECT, objectId)!;
      const payload = row.payload as ObjectPayload;
      row.payload = { ...payload, content: { ...payload.content, ...patch } };
      row.version += 1;
      records.bump(boardId);
    },
    collaboratorDeleteObject(boardId, objectId) {
      const row = records.entity(CANVAS_OBJECT, objectId)!;
      row.deleted = true;
      row.version += 1;
      records.bump(boardId);
    },
    collaboratorAddObject(boardId, object) {
      records.put({ entityType: CANVAS_OBJECT, id: object.id, version: 1, payload: object, deleted: false });
      records.bump(boardId);
    },
  };
  return server;
}
