import { MEMORY_FACT_PREFIX } from '@builderforce/agent-tools';
import { memoryFactDestinationKind, type EntityDestination } from '@builderforce/local-first';
import { sha256Hex } from '../../domain/shared/hash';
import { parseSyncId } from '../../domain/sync/syncProtocol';

export const IMPORTED_PROJECT_MEMORY_SOURCE = 'memory-import';
export const IMPORTED_PROJECT_MEMORY_KEY_PATTERN = `^${MEMORY_FACT_PREFIX.importedMemory}[a-f0-9]{64}$`;
const IMPORTED_PROJECT_MEMORY_KEY = new RegExp(IMPORTED_PROJECT_MEMORY_KEY_PATTERN);

export async function importedProjectMemoryKey(key: string): Promise<string> {
  return MEMORY_FACT_PREFIX.importedMemory + await sha256Hex(key);
}

export function isImportedProjectMemoryKey(key: string): boolean {
  return IMPORTED_PROJECT_MEMORY_KEY.test(key.trim());
}

export type MemoryFactOwner =
  | { kind: 'project'; id: number }
  | { kind: 'ticket' | 'tenant'; id: number };

export function memoryFactOwnerId(scope: MemoryFactOwner, factKey: string): string {
  if (scope.kind === 'project') return `${scope.id}:${factKey}`; // Historical project mappings.
  return `${scope.kind}:${scope.id}:${factKey}`;
}

export function memoryFactDestinationOwner(destination: EntityDestination): MemoryFactOwner | undefined {
  if (destination.kind !== 'bound') return undefined;
  const kind = memoryFactDestinationKind(destination);
  if (!kind) return undefined;
  if (kind === 'tenant') return { kind, id: 0 };
  const id = parseSyncId(kind === 'ticket' ? destination.ticketId : destination.projectId);
  return id == null ? undefined : { kind, id };
}
