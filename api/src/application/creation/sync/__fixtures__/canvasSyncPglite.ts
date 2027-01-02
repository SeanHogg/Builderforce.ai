/**
 * The canvas sync push and pull against REAL Postgres (PGlite): the real `handleSyncPush` /
 * `handleSyncPull`, the real sync repository and the real canvas and chat importers, over tables
 * drizzle-kit generates from the schema, so every NOT NULL and unique constraint is the product's.
 * The in-memory stores accept rows Postgres refuses; what a push really writes is proved here.
 *
 * Foreign keys are left out: they point at tables (tenants, segments) no canvas statement touches.
 *
 * PGlite is ONE session. A read production makes on its committed connection while the push
 * transaction is open would wait for that transaction for ever, so those reads run on it. True
 * cross-connection concurrency is not exercised.
 */

import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import * as schema from '../../../../infrastructure/database/schema';
import type { Db, Tx } from '../../../../infrastructure/database/connection';
import { createSyncRepository, storeSetFor } from '../../../../infrastructure/repositories/SyncRepository';
import { SYNC_PROTOCOL_VERSION, hashSyncPayload } from '../../../../domain/sync/syncProtocol';
import { applyStatements } from '../../../../test/pgliteSchema';
import { pgliteCompatibleSql } from '../../../../test/pgliteCompatibleSql';
import { handleSyncPull } from '../../../sync/handleSyncPull';
import { handleSyncPush } from '../../../sync/handleSyncPush';
import { importSyncedChat } from '../../../sync/importers';
import type { SyncNamedImporters, SyncReferenceReader, SyncStores } from '../../../sync/syncPorts';
import type { CanvasSyncPorts } from '../canvasSyncPorts';
import { canvasProjectionScope, reconcileCanvasBoardSetProjection } from '../canvasSyncProjection';
import { importSyncedCanvasBoard } from '../importSyncedCanvasBoard';
import { importSyncedCanvasEdge } from '../importSyncedCanvasEdge';
import { importSyncedCanvasMedia } from '../importSyncedCanvasMedia';
import { importSyncedCanvasObject } from '../importSyncedCanvasObject';
import { importSyncedCanvasTimeline } from '../importSyncedCanvasTimeline';

export const TENANT = 7;
export const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const SEGMENT = uuid(99);

const TABLES = {
  creationSessions: schema.creationSessions,
  creationSessionObjects: schema.creationSessionObjects,
  creationSessionConnections: schema.creationSessionConnections,
  creationSessionTimeline: schema.creationSessionTimeline,
  creationSessionEvents: schema.creationSessionEvents,
  creationSessionSnapshots: schema.creationSessionSnapshots,
  creationSessionPresence: schema.creationSessionPresence,
  creationSessionFolders: schema.creationSessionFolders,
  objects: schema.objects,
  memberships: schema.memberships,
  users: schema.users,
  annotations: schema.annotations,
  agentAssignments: schema.agentAssignments,
  brainChats: schema.brainChats,
  syncEvents: schema.syncEvents,
  syncEntityMappings: schema.syncEntityMappings,
  syncRecords: schema.syncRecords,
  syncChanges: schema.syncChanges,
};

/** One change as a test names it: what, which record, how, with which payload, over which version. */
export type Change = [entityType: string, id: string, operation: 'create' | 'update' | 'delete', payload: unknown, baseVersion?: number];

export interface StoredRecord {
  version: number;
  deleted: boolean;
  payload: Record<string, unknown> | null;
  destination: string;
  actor: string;
}

export interface PushOptions {
  /** Push to this project's destination instead of the workspace's own. */
  projectId?: string;
  occurredAt?: string;
}

const ports: CanvasSyncPorts = {
  sessionQuota: async () => ({ used: 0, limit: -1, allowed: true, currentPlan: 'free' as never }),
  scheduleSnapshot: () => async () => undefined,
};

const notUnderTest = async () => { throw new Error('This importer is not under test'); };

function importersOn(tx: Tx): SyncNamedImporters {
  return {
    importSyncedTicket: notUnderTest,
    importSyncedProject: notUnderTest,
    importSyncedMessage: notUnderTest,
    importSyncedUsage: notUnderTest,
    importSyncedChatTicketLink: notUnderTest,
    importMirrorRecord: notUnderTest,
    importSyncedChat: (e, c, s) => importSyncedChat(e, c, s, tx),
    importSyncedCanvasBoard: (e, c, s) => importSyncedCanvasBoard(e, c, s, tx, ports),
    importSyncedCanvasObject: (e, c, s) => importSyncedCanvasObject(e, c, s, tx, ports),
    importSyncedCanvasEdge: (e, c, s) => importSyncedCanvasEdge(e, c, s, tx, ports),
    importSyncedCanvasTimeline: (e, c, s) => importSyncedCanvasTimeline(e, c, s, tx),
    importSyncedCanvasMedia: (e, c, s) => importSyncedCanvasMedia(e, c, s, tx),
  };
}

const references: SyncReferenceReader = {
  projectInTenant: async () => true,
  taskProjectInTenant: async () => null,
  tenantMember: async () => true,
  chatOwnedBy: async () => false,
};

async function schemaStatements(more: Record<string, unknown>): Promise<string[]> {
  const generated = await generateMigration(generateDrizzleJson({}), generateDrizzleJson({ ...TABLES, ...more }));
  return generated.filter((statement) => !statement.includes('FOREIGN KEY')).map(pgliteCompatibleSql);
}

export interface CanvasSyncDatabase {
  pg: PGlite;
  db: Db;
  reset(): Promise<void>;
  close(): Promise<void>;
  /** Push `changes` as `who`: each receipt as `status` or `status:detail`. A failed push throws. */
  push(who: string, changes: readonly Change[], options?: PushOptions): Promise<string[]>;
  /** Statements (reads and writes, not savepoints) the last push sent to the database. */
  lastPushStatements(): number;
  /** What `who` pulls for one board, tombstones included. */
  pull(who: string, boardId: string): Promise<Array<{ entityType: string; id: string; deleted: boolean; payload: unknown }>>;
  record(entityType: string, id: string): Promise<StoredRecord | undefined>;
  /** Put `who` on a board with this role. */
  join(who: string, boardId: string, role: string): Promise<void>;
}

/** `more`: tables (and their enums) a test needs beside the canvas's own. */
export async function canvasSyncDatabase(more: Record<string, unknown> = {}): Promise<CanvasSyncDatabase> {
  const pg = new PGlite();
  await applyStatements(pg, await schemaStatements(more));
  let statements = 0;
  const logger = { logQuery: (query: string) => { if (/^\s*(select|insert|update|delete|with)\b/i.test(query)) statements += 1; } };
  const db = drizzle(pg, { logger }) as unknown as Db;
  let sequence = 0;
  let lastPush = 0;
  let open: Tx | null = null;

  const committed = () => storeSetFor(open ?? (db as unknown as Tx));
  // `transact` binds the reference reader to the transaction it just opened: that is the handle to note.
  const repository = createSyncRepository(db, importersOn, references, (tx) => { open = tx; return references; });
  const stores: SyncStores = {
    ...repository,
    findEvent: (...args) => committed().findEvent(...args),
    acceptedEventIds: (...args) => committed().acceptedEventIds(...args),
    findMapping: (...args) => committed().findMapping(...args),
    // The repository's own transaction, noting which handle is open while its work runs.
    transact: async (work, boards) => {
      try {
        return await repository.transact(work, boards);
      } finally {
        open = null;
      }
    },
    projectCanvasBoards: async (tenantId, boardIds) => {
      await reconcileCanvasBoardSetProjection(db, canvasProjectionScope(tenantId), [...boardIds]);
    },
  };
  const deps = (userId: string) => ({ auth: { tenantId: TENANT, userId, role: 'developer', segmentId: SEGMENT }, now: new Date(), stores });

  return {
    pg,
    db,
    async reset() {
      const { rows } = await pg.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
      await pg.exec(`TRUNCATE ${rows.map((row) => `"${row.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
    },
    close: () => pg.close(),
    async push(who, changes, options = {}) {
      const destination = { kind: 'bound' as const, tenantId: String(TENANT), ...(options.projectId ? { projectId: options.projectId } : {}) };
      const events = changes.map(([entityType, clientEntityId, operation, payload, baseVersion]) => {
        sequence += 1;
        return {
          eventId: uuid(10_000 + sequence),
          clientEntityId,
          entityType,
          operation,
          schemaVersion: 1,
          localSequence: sequence,
          occurredAt: options.occurredAt ?? new Date(Date.now() - 1_000).toISOString(),
          ...(baseVersion === undefined ? {} : { baseVersion }),
          dependsOn: [],
          destination,
          payload,
          payloadHash: hashSyncPayload(payload),
        };
      });
      const before = statements;
      const response = await handleSyncPush(
        { batchId: `batch-${sequence}`, protocolVersion: SYNC_PROTOCOL_VERSION, deviceId: `device-${who}`, destination, events },
        deps(who),
      );
      lastPush = statements - before;
      if (!response.ok) throw new Error(`push refused: ${response.code}`);
      return response.receipts.map(({ status, detail }) => (detail ? `${status}:${detail}` : status));
    },
    lastPushStatements: () => lastPush,
    async pull(who, boardId) {
      const response = await handleSyncPull({ destination: { kind: 'bound', tenantId: String(TENANT) }, limit: 100, boardIds: [boardId] }, deps(who));
      if (!response.ok) throw new Error(`pull refused: ${response.code}`);
      return response.result.records.map(({ entityType, id, deletedAt, payload }) => ({ entityType, id, deleted: Boolean(deletedAt), payload }));
    },
    async record(entityType, id) {
      const { rows } = await pg.query<StoredRecord>(
        `SELECT version, deleted_at IS NOT NULL AS deleted, payload, destination_key AS destination, provenance ->> 'actorId' AS actor
         FROM sync_records WHERE entity_type = $1 AND client_entity_id = $2`, [entityType, id]);
      return rows[0];
    },
    async join(who, boardId, role) {
      await pg.query(
        `INSERT INTO memberships (tenant_id, object_id, member_kind, member_ref, state, role)
         SELECT ${TENANT}, id, 'user', $1, 'active', $2 FROM objects WHERE ref_id = $3`, [who, role, boardId]);
    },
  };
}
