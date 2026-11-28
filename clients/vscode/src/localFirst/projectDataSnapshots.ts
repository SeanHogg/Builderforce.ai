import { createHash } from "node:crypto";
import { destinationKey, isProjectMemoryFactExpired, newLocalRecord, PROJECT_MEMORY_FACT_KIND, type EntityDestination, type LocalFirstStore, type ProjectMemoryFact } from "@builderforce/local-first";
import { MEMORY_FACT_PREFIX } from "@builderforce/agent-tools";

const ENTITY_TYPE = "project-data-snapshot";
const SCHEMA_VERSION = 1;

export interface ProjectDataScope {
  platform: string;
  credential: string;
  workspace: number | undefined;
  projectId: number;
}

/** The persisted index must never contain the credential itself. */
export function projectDataSnapshotKey(scope: ProjectDataScope): string {
  return createHash("sha256").update(JSON.stringify([
    scope.platform, scope.credential, scope.workspace, scope.projectId,
  ])).digest("hex");
}

export interface ProjectDataSnapshots {
  read<T>(key: string, name: string): Promise<T | undefined>;
  update<T>(key: string, name: string, merge: (value: T | undefined) => T): Promise<void>;
  syncedFacts?(destination: EntityDestination): Promise<Array<{ key: string; content: string | null }>>;
}

/** An atomic receipt makes re-finalizing a completed run safe across windows and restarts. */
export async function claimProjectRunLearning(store: LocalFirstStore, deviceId: string, runId: string, policy: string): Promise<boolean> {
  const id = JSON.stringify(["run-learning", runId, policy]);
  return store.transact(async (tx) => {
    if (await tx.get(ENTITY_TYPE, id)) return false;
    await tx.put(newLocalRecord({
      id, entityType: ENTITY_TYPE, deviceId, schemaVersion: SCHEMA_VERSION, payload: { runId, policy },
    }));
    return true;
  });
}

export function createProjectDataSnapshots(store: LocalFirstStore, deviceId: string): ProjectDataSnapshots {
  return {
    async syncedFacts(destination) {
      const scope = destinationKey(destination);
      return store.read(async (tx) => {
        const facts: Array<{ key: string; content: string | null }> = [];
        await tx.scan<ProjectMemoryFact>(PROJECT_MEMORY_FACT_KIND, (row) => {
          if (destinationKey(row.destination) !== scope) return;
          const { key, statement } = row.payload;
          if (!row.deletedAt && !statement) return;
          facts.push({
            key: MEMORY_FACT_PREFIX.importedMemory + createHash("sha256").update(key).digest("hex"),
            content: row.deletedAt || isProjectMemoryFactExpired(row.payload) ? null : statement!,
          });
        });
        return facts;
      });
    },
    async read<T>(key: string, name: string) {
      const record = await store.read((tx) => tx.get<T>(ENTITY_TYPE, `${key}:${name}`));
      return record?.schemaVersion === SCHEMA_VERSION ? record.payload : undefined;
    },
    async update<T>(key: string, name: string, merge: (value: T | undefined) => T) {
      const id = `${key}:${name}`;
      await store.transact(async (tx) => {
        const existing = await tx.get<T>(ENTITY_TYPE, id);
        const occurredAt = new Date().toISOString();
        const payload = merge(existing?.schemaVersion === SCHEMA_VERSION ? existing.payload : undefined);
        if (existing?.schemaVersion === SCHEMA_VERSION && payload === existing.payload) return;
        const record = newLocalRecord({ id, entityType: ENTITY_TYPE, payload, deviceId, occurredAt, schemaVersion: SCHEMA_VERSION });
        await tx.put(existing ? {
          ...record, version: existing.version + 1, occurredAt: existing.occurredAt, updatedAt: occurredAt,
        } : record, existing?.version);
      });
    },
  };
}
