import { and, eq } from 'drizzle-orm';
import { MEMORY_FACT_PREFIX } from '@builderforce/agent-tools';
import { destinationKey, PROJECT_MEMORY_FACT_KIND, projectMemoryFactId, readProjectMemoryFact, type EntityDestination, type LocalRecord } from '@builderforce/local-first';
import { hashSyncPayload } from '../../domain/sync/syncProtocol';
import type { Env } from '../../env';
import { inTransaction, type Db, type Tx } from '../../infrastructure/database/connection';
import { projectFacts } from '../../infrastructure/database/schema';
import { syncEntityMappings, syncRecords } from '../../infrastructure/database/schema/sync';
import { storeSetFor } from '../../infrastructure/repositories/SyncRepository';
import { drizzleLedger } from '../knowledge/knowledgeLedger';
import { bumpKnowledgeVersion } from '../knowledge/knowledgeVersion';

export function projectMemoryOwnerId(projectId: number, factKey: string): string {
  return `${projectId}:${factKey}`;
}

export function isImportedProjectMemoryKey(key: string): boolean {
  const digest = key.trim().slice(MEMORY_FACT_PREFIX.importedMemory.length);
  return key.trim().startsWith(MEMORY_FACT_PREFIX.importedMemory) && /^[a-f0-9]{64}$/.test(digest);
}

/** Shared Cloud owner for the regular fact routes. Ordinary project facts keep their existing path. */
export async function mutateProjectMemoryFact<T>(input: {
  db: Db; env: Env; tenantId: number; projectId: number; key: string; actorId: string | null;
}, mutate: (db: Db, inMemoryTransaction: boolean) => Promise<{ result: T; changed: boolean }>): Promise<T> {
  const { db, env, tenantId, projectId, actorId } = input;
  const key = input.key.trim();
  if (!isImportedProjectMemoryKey(key)) return (await mutate(db, false)).result;
  const outcome = await inTransaction(db, async (tx) => {
    const bound = tx as unknown as Db;
    await drizzleLedger(bound, tenantId, projectId).lock();
    const result = await mutate(bound, true);
    if (result.changed) {
      const [fact] = await tx.select({ content: projectFacts.content }).from(projectFacts).where(and(
        eq(projectFacts.tenantId, tenantId), eq(projectFacts.projectId, projectId), eq(projectFacts.key, key),
      )).limit(1);
      await publishProjectMemoryFactChange(tx, { tenantId, projectId, key, statement: fact?.content ?? null, actorId });
    }
    return result;
  });
  if (outcome.changed) await bumpKnowledgeVersion(env, tenantId, projectId);
  return outcome.result;
}

function projectDestination(key: string, tenantId: number, projectId: number): EntityDestination | undefined {
  const [platformInstance, accountId, tenant, project, repository, ...rest] = key.split(':').map(decodeURIComponent);
  if (accountId || repository || rest.length || tenant !== String(tenantId) || project !== String(projectId)) return undefined;
  const dest = { kind: 'bound' as const, platformInstance: platformInstance || undefined, tenantId: tenant, projectId: project };
  return destinationKey(dest) === key ? dest : undefined;
}

/** Cloud edits to an already-synced project fact advance its projection in the owner's transaction. */
export async function publishProjectMemoryFactChange(tx: Tx, input: {
  tenantId: number; projectId: number; key: string; statement: string | null; actorId: string | null;
}): Promise<void> {
  const { tenantId, projectId, key, statement, actorId } = input;
  const serverId = projectMemoryOwnerId(projectId, key);
  const mirrors = await tx.select({ row: syncRecords }).from(syncEntityMappings)
    .innerJoin(syncRecords, and(
      eq(syncRecords.tenantId, syncEntityMappings.tenantId), eq(syncRecords.entityType, syncEntityMappings.entityType),
      eq(syncRecords.clientEntityId, syncEntityMappings.clientEntityId),
    )).where(and(eq(syncEntityMappings.tenantId, tenantId), eq(syncEntityMappings.entityType, PROJECT_MEMORY_FACT_KIND), eq(syncEntityMappings.serverId, serverId)));
  const stores = storeSetFor(tx);
  const now = new Date();
  const deleted = statement === null;
  for (const { row } of mirrors) {
    const previous = readProjectMemoryFact(row.payload, row.deletedAt !== null);
    const destination = projectDestination(row.destinationKey, tenantId, projectId);
    const payload = previous && readProjectMemoryFact({ ...previous, statement }, deleted);
    if (!payload || !destination || row.clientEntityId !== projectMemoryFactId(destination, payload.key)) continue;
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
