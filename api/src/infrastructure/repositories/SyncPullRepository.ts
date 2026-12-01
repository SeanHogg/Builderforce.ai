/**
 * Infrastructure — the READ side of sync pull (`SyncPullStore`, G18, migration 1304).
 *
 * Committed reads on the request handle; none of them writes. Every statement is
 * tenant-scoped, and the delta reads are destination-scoped too.
 *
 * The delta order is the commit-ordered watermark `(txid, seq)` (see
 * `domain/sync/deltaWatermark`): a page only reads rows with
 * `txid < pg_snapshot_xmin(pg_current_snapshot())`, and returns that `xmin` from the SAME
 * statement, so the caller advances its cursor against the snapshot the rows were read in.
 * `minChangeWatermark` / `changesAfter` are served by
 * `idx_sync_changes_destination_txid (tenant_id, destination_key, txid, seq)`.
 *
 * A board-scoped pull (`readableBoardIds`, `canvasBoardRecordsAfter`) names at most 50 boards; every
 * id is a bound parameter (`inArray` / `sql` placeholders), never interpolated text.
 */

import type { SQL } from 'drizzle-orm';
import { and, asc, eq, gt, inArray, notInArray, or, sql } from 'drizzle-orm';
import type { SyncChangeRow, SyncPullStore, SyncRecordRow } from '../../application/sync/syncPorts';
import { readableBoardIdsSql } from '../../application/creation/sessionMemberSql';
import { redactCanvasPullResources } from '../../application/creation/resourceAccess';
import { CANVAS_ENTITY_TYPES, type LocalEntityType, type LocalRecord } from '../../domain/sync/syncProtocol';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import type { Db } from '../database/connection';
import { syncChanges, syncRecords } from '../database/schema/sync';
import { scopedToTenant } from '../database/tenantScope';

const toSeq = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) ? n : null;
};

export const RECORD_COLUMNS = {
  entityType: syncRecords.entityType,
  clientEntityId: syncRecords.clientEntityId,
  serverId: syncRecords.serverId,
  schemaVersion: syncRecords.schemaVersion,
  version: syncRecords.version,
  destinationKey: syncRecords.destinationKey,
  occurredAt: syncRecords.occurredAt,
  updatedAt: syncRecords.updatedAt,
  deletedAt: syncRecords.deletedAt,
  payload: syncRecords.payload,
  provenance: syncRecords.provenance,
};

/** Transactions the oldest open one may lag the next xid before pull reports it (delivery is delayed, not lost). */
const XMIN_AGE_WARN_XIDS = 10_000;

/**
 * The threshold above counts XIDS (transactions begun since the oldest open one), NOT time: a busy
 * database can cross it in seconds, a quiet one never. The report is throttled to once per isolate per
 * 60 s so a held-back xmin does not log on every pull. The module-level timestamp is a log throttle,
 * not a data cache.
 */
const XMIN_REPORT_INTERVAL_MS = 60_000;
let lastXminReportAt = 0;

/**
 * A Canvas row is only for the people who may READ its board (the tenant is not enough: a board is
 * shared by explicit membership). The board is the row's own id for a board and `payload.boardId` for
 * its children; a Canvas row naming no board reads as nobody's. Every other entity passes through.
 * With no reader the filter is absent (a caller that has no person, such as a migration).
 */
function canvasReadableRecords(tenantId: number, readerUserId: string | undefined): SQL | undefined {
  if (!readerUserId) return undefined;
  return or(
    notInArray(syncRecords.entityType, [...CANVAS_ENTITY_TYPES]),
    sql`${recordBoardIdSql()} IN ${readableBoardIdsSql(tenantId, readerUserId)}`,
  );
}

/** The board a Canvas `sync_records` row belongs to: its own id for a board, `payload.boardId` for a child. */
function recordBoardIdSql(): SQL {
  return sql`CASE WHEN ${syncRecords.entityType} = 'canvas-board' THEN ${syncRecords.clientEntityId}::text ELSE ${syncRecords.payload} ->> 'boardId' END`;
}

/** Strictly after the last served (entityType, clientEntityId) pair; nothing on the first page. */
function snapshotKeyset(after: { entityType: string; clientEntityId: string } | null): SQL | undefined {
  return after
    ? or(
      gt(syncRecords.entityType, after.entityType),
      and(eq(syncRecords.entityType, after.entityType), gt(syncRecords.clientEntityId, after.clientEntityId)),
    )
    : undefined;
}

function toRecordRow<R extends { entityType: string; provenance: unknown }>(row: R): Omit<R, 'entityType' | 'provenance'> & Pick<SyncRecordRow, 'entityType' | 'provenance'> {
  return {
    ...row,
    entityType: row.entityType as LocalEntityType,
    provenance: (row.provenance ?? {}) as Record<string, unknown>,
  };
}

/** One keyset page of `sync_records` in (entityType, clientEntityId) order. */
function selectRecords(db: Db, tenantId: number, limit: number, ...conditions: Array<SQL | undefined>) {
  return db
    .select(RECORD_COLUMNS)
    .from(syncRecords)
    .where(scopedToTenant(syncRecords, tenantId, ...conditions))
    .orderBy(asc(syncRecords.entityType), asc(syncRecords.clientEntityId))
    .limit(limit);
}

/** The same gate over `sync_changes`, whose board lives in the stored record's payload. */
function canvasReadableChanges(tenantId: number, readerUserId: string | undefined): SQL {
  if (!readerUserId) return sql`TRUE`;
  return sql`(${syncChanges.entityType} NOT IN (${sql.join(CANVAS_ENTITY_TYPES.map((type) => sql`${type}`), sql`, `)}) OR CASE WHEN ${syncChanges.entityType} = 'canvas-board' THEN ${syncChanges.clientEntityId}::text ELSE ${syncChanges.record} -> 'payload' ->> 'boardId' END IN ${readableBoardIdsSql(tenantId, readerUserId)})`;
}

interface DeltaRow {
  xmin: string;
  xmin_age?: string | number | null;
  txid: string | null;
  seq: string | number | null;
  record: unknown;
}

export function createSyncPullStore(db: Db, options: { xminWarnAge?: number } = {}): SyncPullStore {
  const xminWarnAge = options.xminWarnAge ?? XMIN_AGE_WARN_XIDS;
  return {
    async databaseXmin() {
      const result = await db.execute(sql`SELECT pg_snapshot_xmin(pg_current_snapshot())::text AS xmin`);
      return String((result.rows[0] as { xmin: string }).xmin);
    },

    async minChangeWatermark(tenantId, destinationKey) {
      const [row] = await db
        .select({ txid: sql<string>`${syncChanges.txid}::text`, seq: syncChanges.seq })
        .from(syncChanges)
        .where(scopedToTenant(syncChanges, tenantId, eq(syncChanges.destinationKey, destinationKey)))
        .orderBy(asc(syncChanges.txid), asc(syncChanges.seq))
        .limit(1);
      const seq = toSeq(row?.seq);
      return row && seq !== null ? { txid: String(row.txid), seq } : null;
    },

    async changesAfter(tenantId, destinationKey, after, limit, readerUserId) {
      // ONE statement: the xmin row is always returned (the LEFT JOIN keeps it when the page is
      // empty) and `txid < x.xmin` is evaluated against that very snapshot.
      const result = await db.execute(sql`
        SELECT x.xmin::text AS xmin,
               (pg_snapshot_xmax(pg_current_snapshot())::text::numeric - x.xmin::text::numeric)::text AS xmin_age,
               c.txid::text AS txid, c.seq AS seq, c.record AS record
        FROM (SELECT pg_snapshot_xmin(pg_current_snapshot()) AS xmin) x
        LEFT JOIN LATERAL (
          SELECT ${syncChanges.txid} AS txid, ${syncChanges.seq} AS seq, ${syncChanges.record} AS record
          FROM ${syncChanges}
          WHERE ${syncChanges.tenantId} = ${tenantId}
            AND ${syncChanges.destinationKey} = ${destinationKey}
            AND (${syncChanges.txid}, ${syncChanges.seq}) > (${after.txid}::xid8, ${after.seq}::bigint)
            AND ${syncChanges.txid} < x.xmin
            AND ${canvasReadableChanges(tenantId, readerUserId)}
          ORDER BY ${syncChanges.txid}, ${syncChanges.seq}
          LIMIT ${limit}
        ) c ON true
      `);
      const delta = result.rows as unknown as DeltaRow[];
      const xmin = String(delta[0]?.xmin ?? '0');
      const age = Number(delta[0]?.xmin_age ?? 0);
      if (age > xminWarnAge && Date.now() - lastXminReportAt >= XMIN_REPORT_INTERVAL_MS) {
        lastXminReportAt = Date.now();
        // Any long-held transaction anywhere in the database delays delivery (rows are withheld, never lost).
        reportCaughtError(new Error(`sync pull: database xmin is ${age} transactions behind`), {
          source: 'infrastructure/repositories/SyncPullRepository.ts',
          operation: 'syncPull:xminHeldBack',
          level: 'warning',
          context: { xmin, xminAge: age, tenantId },
        });
      }
      const rows: SyncChangeRow[] = [];
      for (const row of delta) {
        if (row.txid === null || row.seq === null) continue;
        rows.push({ txid: String(row.txid), seq: Number(row.seq), record: row.record as unknown as LocalRecord });
      }
      const records = await redactCanvasPullResources(db, tenantId, readerUserId, rows.map(({ record }) => record));
      return { rows: rows.map((row, index) => ({ ...row, record: records[index]! })), xmin };
    },

    async snapshotAfter(tenantId, destinationKey, after, limit, readerUserId): Promise<SyncRecordRow[]> {
      const rows = await selectRecords(
        db,
        tenantId,
        limit,
        eq(syncRecords.destinationKey, destinationKey),
        snapshotKeyset(after),
        canvasReadableRecords(tenantId, readerUserId),
      );
      return redactCanvasPullResources(db, tenantId, readerUserId, rows.map(toRecordRow));
    },

    async readableBoardIds(tenantId, userId, boardIds): Promise<string[]> {
      if (boardIds.length === 0) return [];
      const result = await db.execute(sql`
        SELECT readable.board_id AS board_id
        FROM ${readableBoardIdsSql(tenantId, userId)} AS readable(board_id)
        WHERE readable.board_id IN (${sql.join(boardIds.map((id) => sql`${id}`), sql`, `)})
      `);
      return (result.rows as Array<{ board_id: unknown }>).map((row) => String(row.board_id));
    },

    async canvasBoardRecordsAfter(tenantId, destinationKey, boardIds, after, limit, readerUserId): Promise<SyncRecordRow[]> {
      if (boardIds.length === 0) return [];
      const rows = await selectRecords(
        db,
        tenantId,
        limit,
        eq(syncRecords.destinationKey, destinationKey),
        inArray(syncRecords.entityType, [...CANVAS_ENTITY_TYPES]),
        sql`${recordBoardIdSql()} IN (${sql.join(boardIds.map((id) => sql`${id}`), sql`, `)})`,
        snapshotKeyset(after),
        canvasReadableRecords(tenantId, readerUserId),
      );
      return redactCanvasPullResources(db, tenantId, readerUserId, rows.map(toRecordRow));
    },
  };
}
