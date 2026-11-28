import { and, eq, inArray } from 'drizzle-orm';
import { destinationKey, PROJECT_MEMORY_FACT_KIND, projectMemoryFactId, readProjectMemoryFact, type EntityDestination, type LocalRecord } from '@builderforce/local-first';
import { hashSyncPayload } from '../../domain/sync/syncProtocol';
import type { Env } from '../../env';
import { inTransaction, type Db, type Tx } from '../../infrastructure/database/connection';
import { projectFacts } from '../../infrastructure/database/schema';
import { syncEntityMappings, syncRecords } from '../../infrastructure/database/schema/sync';
import { storeSetFor } from '../../infrastructure/repositories/SyncRepository';
import { drizzleLedger } from '../knowledge/knowledgeLedger';
import { bumpKnowledgeVersion } from '../knowledge/knowledgeVersion';
import { KnowledgeWriteError } from '../knowledge/knowledgeWriteError';
import { isImportedProjectMemoryKey, memoryFactDestinationOwner, memoryFactOwnerId, type MemoryFactOwner } from './projectMemoryKeys';

/** Keep canonical fact changes and device projections in one transaction. */
export async function mutateProjectMemoryFacts<T>(input: {
  db: Db; env: Env; tenantId: number; projectId: number; keys: readonly string[]; actorId: string | null;
  skipVersionBump?: boolean;
}, mutate: (db: Db, inMemoryTransaction: boolean) => Promise<{ result: T; changed: boolean }>): Promise<T> {
  const { db, env, tenantId, projectId, actorId } = input;
  const keys = [...new Set(input.keys.map((key) => key.trim().slice(0, 255)).filter(isImportedProjectMemoryKey))];
  if (keys.length === 0) return (await mutate(db, false)).result;
  const outcome = await inTransaction(db, async (tx) => {
    const bound = tx as unknown as Db;
    await drizzleLedger(bound, tenantId, projectId).lock();
    const result = await mutate(bound, true);
    if (result.changed) {
      const facts = await tx.select({ key: projectFacts.key, content: projectFacts.content, expiresAt: projectFacts.expiresAt, supersededBy: projectFacts.supersededBy }).from(projectFacts).where(and(
        eq(projectFacts.tenantId, tenantId), eq(projectFacts.projectId, projectId), inArray(projectFacts.key, keys),
      ));
      const live = new Map(facts.filter((fact) => fact.supersededBy == null).map((fact) => [fact.key, fact]));
      await publishProjectMemoryFactChanges(tx, {
        tenantId, projectId, actorId, changes: keys.map((key) => ({
          key, statement: live.get(key)?.content ?? null, expiresAt: live.get(key)?.expiresAt?.toISOString(),
        })),
      });
    }
    return result;
  });
  if (outcome.changed && !input.skipVersionBump) await bumpKnowledgeVersion(env, tenantId, projectId);
  return outcome.result;
}

function scopedDestination(key: string, tenantId: number, scope: MemoryFactOwner): EntityDestination | undefined {
  const [platformInstance, accountId, tenant, projectId, repository, ticketId, ...rest] = key.split(':').map(decodeURIComponent);
  if (accountId || repository || rest.length || tenant !== String(tenantId)) return undefined;
  const dest: EntityDestination = { kind: 'bound', platformInstance: platformInstance || undefined, tenantId: tenant,
    ...(projectId ? { projectId } : {}), ...(ticketId !== undefined ? { ticketId } : {}) };
  const owner = memoryFactDestinationOwner(dest);
  if (owner?.kind !== scope.kind || owner?.id !== scope.id) return undefined;
  return destinationKey(dest) === key ? dest : undefined;
}

/** Cloud edits to an already-synced project fact advance its projection in the owner's transaction. */
export async function publishProjectMemoryFactChange(tx: Tx, input: {
  tenantId: number; projectId: number; key: string; statement: string | null; actorId: string | null;
}): Promise<void> {
  await publishProjectMemoryFactChanges(tx, { ...input, changes: [input] });
}

export function publishProjectMemoryFactChanges(tx: Tx, input: {
  tenantId: number; projectId: number; actorId: string | null;
  changes: readonly { key: string; statement: string | null; expiresAt?: string }[];
}): Promise<void> {
  return publishMemoryFactChanges(tx, { ...input, scope: { kind: 'project', id: input.projectId } });
}

export async function publishMemoryFactChanges(tx: Tx, input: {
  tenantId: number; scope: MemoryFactOwner; actorId: string | null;
  changes: readonly { key: string; statement: string | null; expiresAt?: string }[];
  excludeClientEntityId?: string;
}): Promise<void> {
  const { tenantId, scope, actorId, changes } = input;
  if (changes.length === 0) return;
  const values = new Map(changes.map((change) => [memoryFactOwnerId(scope, change.key), change]));
  const mirrors = await tx.select({ row: syncRecords }).from(syncEntityMappings)
    .innerJoin(syncRecords, and(
      eq(syncRecords.tenantId, syncEntityMappings.tenantId), eq(syncRecords.entityType, syncEntityMappings.entityType),
      eq(syncRecords.clientEntityId, syncEntityMappings.clientEntityId),
    )).where(and(eq(syncEntityMappings.tenantId, tenantId), eq(syncEntityMappings.entityType, PROJECT_MEMORY_FACT_KIND), inArray(syncEntityMappings.serverId, [...values.keys()])));
  const stores = storeSetFor(tx);
  const now = new Date();
  for (const { row } of mirrors) {
    if (row.clientEntityId === input.excludeClientEntityId) continue;
    const serverId = row.serverId;
    const change = values.get(serverId);
    if (change === undefined) continue;
    const { statement, expiresAt } = change;
    const deleted = statement === null;
    const previous = readProjectMemoryFact(row.payload, row.deletedAt !== null);
    const destination = scopedDestination(row.destinationKey, tenantId, scope);
    if (!previous || !destination || row.clientEntityId !== projectMemoryFactId(destination, previous.key)) continue;
    const payload = readProjectMemoryFact({ kind: PROJECT_MEMORY_FACT_KIND, key: previous.key, statement, expiresAt }, deleted);
    if (!payload) throw new KnowledgeWriteError(400, 'project_memory_fact_invalid', 'The fact cannot be represented in project memory sync.');
    const payloadHash = hashSyncPayload(payload);
    if (payloadHash === row.payloadHash && deleted === (row.deletedAt !== null)) continue;
    const version = row.version + 1;
    const deviceId = 'project-memory-owner';
    const provenance = { source: 'imported' as const, deviceId, evidence: 'server-observed' as const, ...(actorId ? { actorId } : {}) };
    const record: LocalRecord = {
      id: row.clientEntityId, entityType: PROJECT_MEMORY_FACT_KIND, destination, schemaVersion: row.schemaVersion,
      version, occurredAt: now.toISOString(), updatedAt: now.toISOString(), provenance, payload,
      ...(deleted ? { deletedAt: now.toISOString() } : {}),
    };
    await stores.upsertMapping({
      tenantId, entityType: PROJECT_MEMORY_FACT_KIND, clientEntityId: row.clientEntityId, serverId, serverVersion: version,
      destinationKey: row.destinationKey, payloadHash, createdByDevice: deviceId, now,
    });
    await stores.upsertRecord({
      tenantId, entityType: PROJECT_MEMORY_FACT_KIND, clientEntityId: row.clientEntityId, serverId, schemaVersion: row.schemaVersion,
      version, destinationKey: row.destinationKey, occurredAt: now, receivedAt: now, updatedAt: now,
      deletedAt: deleted ? now : null, payload, payloadHash, provenance,
    });
    await stores.appendChange({
      tenantId, entityType: PROJECT_MEMORY_FACT_KIND, clientEntityId: row.clientEntityId, serverId, destinationKey: row.destinationKey,
      version, operation: deleted ? 'delete' : 'update', record, occurredAt: now, deviceId, eventId: crypto.randomUUID(),
    });
  }
}
