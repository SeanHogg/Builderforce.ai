import { stableEntityId } from './stableEntityId.js';
import { destinationKey, type EntityDestination } from './records.js';
import { newLocalRecord } from './store.js';
import type { LocalFirstStore } from './storeContract.js';
import { selectPendingOf } from './pendingQueries.js';

export const PROJECT_MEMORY_FACT_KIND = 'project-memory-fact' as const;
export const MAX_PROJECT_MEMORY_STATEMENT_CHARS = 16_000;

/** The historical record kind is shared across the three governed fact scopes. */
export function memoryFactDestinationKind(destination: EntityDestination): 'tenant' | 'project' | 'ticket' | undefined {
  if (destination.kind !== 'bound' || !destination.tenantId || destination.accountId || destination.repository) return undefined;
  if (destination.ticketId !== undefined) return destination.ticketId && destination.projectId === undefined ? 'ticket' : undefined;
  if (destination.projectId !== undefined) return destination.projectId ? 'project' : undefined;
  return 'tenant';
}

export type ProjectMemoryFact = {
  readonly kind: typeof PROJECT_MEMORY_FACT_KIND;
  readonly key: string;
  readonly statement?: string;
  readonly expiresAt?: string;
};

/** Scope identity is immutable. The same key in another scope gets a separate record. */
export function projectMemoryFactId(destination: EntityDestination, key: string): string {
  return stableEntityId(JSON.stringify([PROJECT_MEMORY_FACT_KIND, destinationKey(destination), key]));
}

function isProjectMemoryFactPayload(payload: unknown): boolean {
  return !!payload && typeof payload === 'object' && 'kind' in payload && payload.kind === PROJECT_MEMORY_FACT_KIND;
}

/** An absent statement is reserved for a tombstone. */
export function readProjectMemoryFact(payload: unknown, deleted: boolean): ProjectMemoryFact | undefined {
  if (!isProjectMemoryFactPayload(payload)) return undefined;
  const { key, statement, expiresAt } = payload as Record<string, unknown>;
  if (typeof key !== 'string' || !key.trim() || key !== key.trim() || key.length > 255) return undefined;
  if (deleted) return { kind: PROJECT_MEMORY_FACT_KIND, key };
  if (typeof statement !== 'string' || !statement.trim() || statement.length > MAX_PROJECT_MEMORY_STATEMENT_CHARS) return undefined;
  if (expiresAt !== undefined && (typeof expiresAt !== 'string' || !Number.isFinite(Date.parse(expiresAt)))) return undefined;
  return { kind: PROJECT_MEMORY_FACT_KIND, key, statement: statement.trim(), ...(typeof expiresAt === 'string' ? { expiresAt } : {}) };
}

export function isProjectMemoryFactExpired(fact: ProjectMemoryFact, now = Date.now()): boolean {
  return fact.expiresAt !== undefined && Date.parse(fact.expiresAt) <= now;
}

/** Journal an explicit project import or edit with its original destination. */
export async function writeLocalProjectMemoryFacts(store: LocalFirstStore, input: LocalScopedMemoryWrite): Promise<void> {
  if (memoryFactDestinationKind(input.destination) !== 'project') throw new Error('project_destination_required');
  await writeLocalScopedMemoryFacts(store, input);
}

interface LocalScopedMemoryWrite {
  destination: EntityDestination;
  deviceId: string;
  changes: readonly { key: string; statement?: string }[];
  occurredAt: string;
}

/** Journal a fact only under the explicitly supplied, resolved memory destination. */
export async function writeLocalScopedMemoryFacts(store: LocalFirstStore, input: LocalScopedMemoryWrite): Promise<void> {
  const { destination, deviceId, occurredAt } = input;
  if (!memoryFactDestinationKind(destination)) throw new Error('memory_destination_required');
  await store.transact(async (tx) => {
    for (const change of input.changes) {
      const deleting = change.statement === undefined;
      const fact = readProjectMemoryFact({ ...change, kind: PROJECT_MEMORY_FACT_KIND }, deleting);
      if (!fact) throw new Error('project_memory_fact_invalid');
      const id = projectMemoryFactId(destination, fact.key);
      const current = await tx.get<ProjectMemoryFact>(PROJECT_MEMORY_FACT_KIND, id);
      if (current && destinationKey(current.destination) !== destinationKey(destination)) throw new Error('destination_mismatch');
      if (deleting ? !current || current.deletedAt : current && !current.deletedAt
        && current.payload.expiresAt === undefined && current.payload.statement === fact.statement) continue;
      const mapping = await tx.mapping(PROJECT_MEMORY_FACT_KIND, id, destination);
      const writes = await selectPendingOf(tx, PROJECT_MEMORY_FACT_KIND, id, undefined, destination);
      const previous = writes.at(-1);
      const version = Math.max(current?.version ?? 0, mapping?.serverVersion ?? 0) + 1;
      const record = newLocalRecord({ id, entityType: PROJECT_MEMORY_FACT_KIND, destination, deviceId, occurredAt, payload: fact });
      const knownServerVersion = Math.max(current?.baseVersion ?? 0, mapping?.serverVersion ?? 0);
      await tx.put({
        ...record, version,
        ...(knownServerVersion ? { baseVersion: knownServerVersion } : {}),
        ...(deleting ? { deletedAt: occurredAt } : {}),
      });
      await tx.append({
        idempotencyKey: `${PROJECT_MEMORY_FACT_KIND}:${id}:${version}`,
        entityType: PROJECT_MEMORY_FACT_KIND,
        clientEntityId: id,
        operation: deleting ? 'delete' : version === 1 ? 'import' : 'update',
        schemaVersion: record.schemaVersion,
        occurredAt,
        ...(version > 1 ? { baseVersion: version - 1 } : {}),
        dependsOn: previous ? [previous.eventId] : [],
        destination,
        payload: fact,
      });
    }
  });
}
