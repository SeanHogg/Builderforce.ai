/**
 * Application — what one applied sync event writes, and how stored rows are
 * served back as `LocalRecord`s (G16/G18/G25).
 *
 * An accepted event writes, inside the push's unit of work: the mapping bump,
 * the projection row, the change-log row, and the journal receipt. A conflict,
 * or an event that changes nothing, writes only its receipt. The journal keeps the payload and hash the CLIENT
 * sent — that is what a replay is compared against — while the mapping and the
 * projection keep the importer's canonical payload.
 *
 * Client time is preserved as `occurredAt`; server time is `receivedAt`; the
 * evidence label is always client-reported.
 */

import { tombstonePayload } from './tombstone';
import { CANVAS_ENTITY_TYPES, shallowCopy } from '@builderforce/local-first';
import { CLIENT_REPORTED_EVIDENCE } from '../../domain/sync/occurredAtGate';
import { parseSyncId, type EntityDestination, type LocalEntityType, type LocalRecord, type SyncReceipt } from '../../domain/sync/syncProtocol';
import { receipt, type ParsedEvent } from './syncEnvelope';
import { syncIdOf } from './syncIds';
import type {
  StoredSyncEvent,
  SyncAuthContext,
  SyncEventRow,
  SyncImportMapping,
  SyncRecordRow,
  SyncStoreSet,
} from './syncPorts';

/** The identity of one apply: who, from which device, in which batch, to where, when. */
export interface ApplyScope {
  auth: SyncAuthContext;
  deviceId: string;
  batchId: string;
  destination: EntityDestination;
  now: Date;
}

function provenance(scope: ApplyScope): NonNullable<LocalRecord['provenance']> {
  return {
    actorId: scope.auth.userId,
    deviceId: scope.deviceId,
    source: 'imported',
    evidence: CLIENT_REPORTED_EVIDENCE,
  };
}

/** The delta-log snapshot other devices pull, carrying the entity's `syncId` / `serverId` when it has one. */
function changeRecord(event: ParsedEvent, scope: ApplyScope, outcome: SyncImportMapping & { payload: unknown }): PulledRecord {
  const { serverVersion, payload } = outcome;
  const record: LocalRecord = {
    id: event.clientEntityId,
    entityType: event.entityType as LocalEntityType,
    schemaVersion: event.schemaVersion,
    version: serverVersion,
    destination: { ...scope.destination },
    occurredAt: event.occurredAt,
    updatedAt: scope.now.toISOString(),
    payload,
    provenance: provenance(scope),
  };
  if (event.operation === 'delete') record.deletedAt = scope.now.toISOString();
  return withServerIds(record, outcome.serverId);
}

function journalRow(
  event: ParsedEvent,
  scope: ApplyScope,
  outcome: { status: 'accepted' | 'conflict'; serverId: string; serverVersion: number; detail: string | null },
): SyncEventRow {
  return {
    tenantId: scope.auth.tenantId,
    deviceId: scope.deviceId,
    eventId: event.eventId,
    batchId: scope.batchId,
    clientEntityId: event.clientEntityId,
    entityType: event.entityType as LocalEntityType,
    operation: event.operation,
    schemaVersion: event.schemaVersion,
    localSequence: event.localSequence,
    occurredAt: new Date(event.occurredAt),
    receivedAt: scope.now,
    baseVersion: event.baseVersion ?? null,
    dependsOn: [...event.dependsOn],
    destination: { ...scope.destination } as Record<string, unknown>,
    payload: event.payload,
    payloadHash: event.payloadHash,
    status: outcome.status,
    serverId: outcome.serverId,
    serverVersion: outcome.serverVersion,
    detail: outcome.detail,
  };
}

/** Mapping, projection, change row, receipt — all through the same unit of work. */
export async function persistAccepted(
  tx: SyncStoreSet,
  event: ParsedEvent,
  scope: ApplyScope,
  outcome: SyncImportMapping & { payload: unknown; unchanged?: true },
): Promise<void> {
  if (!outcome.unchanged) await persistChange(tx, event, scope, outcome);
  await tx.insertEvent(journalRow(event, scope, {
    status: 'accepted',
    serverId: outcome.serverId,
    serverVersion: outcome.serverVersion,
    detail: null,
  }));
}

/** The mapping bump, the projection row and the change other devices pull. */
async function persistChange(
  tx: SyncStoreSet,
  event: ParsedEvent,
  scope: ApplyScope,
  outcome: SyncImportMapping & { payload: unknown },
): Promise<void> {
  const tenantId = scope.auth.tenantId;
  const entityType = event.entityType as LocalEntityType;
  const occurredAt = new Date(event.occurredAt);
  await tx.upsertMapping({
    tenantId,
    entityType,
    clientEntityId: event.clientEntityId,
    serverId: outcome.serverId,
    syncId: syncIdOf(entityType, outcome.serverId),
    serverVersion: outcome.serverVersion,
    destinationKey: outcome.destinationKey,
    payloadHash: outcome.payloadHash,
    createdByDevice: scope.deviceId,
    now: scope.now,
  });
  await tx.upsertRecord({
    tenantId,
    entityType,
    clientEntityId: event.clientEntityId,
    serverId: outcome.serverId,
    schemaVersion: event.schemaVersion,
    version: outcome.serverVersion,
    destinationKey: outcome.destinationKey,
    occurredAt,
    updatedAt: scope.now,
    deletedAt: event.operation === 'delete' ? scope.now : null,
    payload: outcome.payload,
    payloadHash: outcome.payloadHash,
    provenance: { ...provenance(scope) },
    receivedAt: scope.now,
  });
  await tx.appendChange({
    tenantId,
    entityType,
    clientEntityId: event.clientEntityId,
    serverId: outcome.serverId,
    operation: event.operation,
    version: outcome.serverVersion,
    destinationKey: outcome.destinationKey,
    record: changeRecord(event, scope, outcome),
    occurredAt,
    deviceId: scope.deviceId,
    eventId: event.eventId,
  });
}

/** A conflict stores its receipt only — the mapping, projection and log are untouched. */
export async function persistConflict(
  tx: SyncStoreSet,
  event: ParsedEvent,
  scope: ApplyScope,
  outcome: { serverId: string; serverVersion: number; detail: string },
): Promise<void> {
  await tx.insertEvent(journalRow(event, scope, {
    status: 'conflict',
    serverId: outcome.serverId,
    serverVersion: outcome.serverVersion,
    detail: outcome.detail,
  }));
}

/**
 * The answer to a replayed (tenant, device, eventId). A replay must carry the
 * payload of the first delivery: a different payload under a used event id is
 * `event_payload_mismatch`, never a silent duplicate of the old one.
 */
export function replayReceipt(eventId: string, replayPayloadHash: string, existing: StoredSyncEvent): SyncReceipt {
  if (existing.payloadHash !== replayPayloadHash) {
    return receipt(eventId, 'rejected', existing.receivedAt.toISOString(), { detail: 'event_payload_mismatch' });
  }
  const status = existing.status === 'accepted' ? 'duplicate' : existing.status;
  return receipt(eventId, status, existing.receivedAt.toISOString(), {
    ...existing,
    syncId: syncIdOf(existing.entityType, existing.serverId),
  });
}

/**
 * A record as pull serves it: the `LocalRecord` plus, when its server id is an integer, the
 * `serverId` text and its `syncId` (pull never sent the id before 1339). `syncId: null` is
 * EXPLICIT for an integer server id that is not a SyncId (a run step), so the device does not
 * read it as an older server; a record with no integer server id carries neither field.
 */
export type PulledRecord = LocalRecord & { syncId?: number | null; serverId?: string };

function withServerIds(record: LocalRecord, serverId: string | null | undefined): PulledRecord {
  if (parseSyncId(serverId) === null) return record;
  return { ...record, serverId: serverId as string, syncId: syncIdOf(record.entityType, serverId) };
}

/** Apply the current deletion format to older snapshots and changes as they are read. */
function pulledPayload(row: LocalRecord | SyncRecordRow) {
  return row.deletedAt && (CANVAS_ENTITY_TYPES as readonly string[]).includes(row.entityType)
    ? tombstonePayload(row.entityType, row.payload)
    : shallowCopy(row.payload);
}

/**
 * A copy of a change-log record so callers cannot mutate the stored row. It carries
 * the `syncId` / `serverId` `changeRecord` stamped on it; a row written before 1339 has none.
 */
export function copyRecord(record: LocalRecord): PulledRecord {
  return {
    ...record,
    destination: { ...record.destination },
    payload: pulledPayload(record),
    ...(record.provenance ? { provenance: { ...record.provenance } } : {}),
  };
}

/** A projection row served as a snapshot record. A tombstone keeps its `deletedAt`. */
export function rowToRecord(row: SyncRecordRow, destination: EntityDestination): PulledRecord {
  const record: LocalRecord = {
    id: row.clientEntityId,
    entityType: row.entityType,
    schemaVersion: row.schemaVersion,
    version: row.version,
    destination: { ...destination },
    occurredAt: row.occurredAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    payload: pulledPayload(row),
  };
  if (row.deletedAt) record.deletedAt = row.deletedAt.toISOString();
  if (row.provenance && typeof row.provenance === 'object') {
    record.provenance = { ...row.provenance } as LocalRecord['provenance'];
  }
  return withServerIds(record, row.serverId);
}
