import { destinationKey, type EntityDestination, type LocalRecord } from './records.js';
import type { LocalFirstStore } from './storeContract.js';
import { isProjectMemoryFactExpired, PROJECT_MEMORY_FACT_KIND, projectMemoryFactId, type ProjectMemoryFact } from './projectMemoryFact.js';

/** A live fact of one memory scope, as the device's journal holds it. */
export interface LocalScopedMemoryFact {
  readonly id: string;
  readonly key: string;
  readonly statement: string;
  readonly updatedAt: string;
  readonly version: number;
}

function liveFact(record: LocalRecord<ProjectMemoryFact> | undefined, scope: string, now: number): LocalScopedMemoryFact | undefined {
  if (!record || record.deletedAt || destinationKey(record.destination) !== scope) return undefined;
  const { key, statement } = record.payload;
  if (!statement || isProjectMemoryFactExpired(record.payload, now)) return undefined;
  return { id: record.id, key, statement, updatedAt: record.updatedAt, version: record.version };
}

/**
 * Every live fact of exactly one scope (project, tenant or ticket) in the local journal: the offline
 * recall every host reads, the editor and the browser alike. A fact of another scope, a tombstone
 * and an expired fact are never returned.
 */
export function readLocalScopedMemoryFacts(
  store: LocalFirstStore,
  destination: EntityDestination,
  now = Date.now(),
): Promise<LocalScopedMemoryFact[]> {
  const scope = destinationKey(destination);
  return store.read(async (tx) => {
    const facts: LocalScopedMemoryFact[] = [];
    await tx.scan<ProjectMemoryFact>(PROJECT_MEMORY_FACT_KIND, (record) => {
      const fact = liveFact(record, scope, now);
      if (fact) facts.push(fact);
    });
    return facts;
  });
}

/** The live fact a key names in exactly one scope, or undefined. */
export function readLocalScopedMemoryFact(
  store: LocalFirstStore,
  destination: EntityDestination,
  key: string,
  now = Date.now(),
): Promise<LocalScopedMemoryFact | undefined> {
  const scope = destinationKey(destination);
  return store.read(async (tx) => liveFact(
    await tx.get<ProjectMemoryFact>(PROJECT_MEMORY_FACT_KIND, projectMemoryFactId(destination, key)), scope, now,
  ));
}
