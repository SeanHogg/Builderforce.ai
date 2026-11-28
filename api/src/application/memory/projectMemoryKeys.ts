import { MEMORY_FACT_PREFIX } from '@builderforce/agent-tools';
import { sha256Hex } from '../../domain/shared/hash';

export const IMPORTED_PROJECT_MEMORY_SOURCE = 'memory-import';
export const IMPORTED_PROJECT_MEMORY_KEY_PATTERN = `^${MEMORY_FACT_PREFIX.importedMemory}[a-f0-9]{64}$`;
const IMPORTED_PROJECT_MEMORY_KEY = new RegExp(IMPORTED_PROJECT_MEMORY_KEY_PATTERN);

export async function importedProjectMemoryKey(key: string): Promise<string> {
  return MEMORY_FACT_PREFIX.importedMemory + await sha256Hex(key);
}

export function isImportedProjectMemoryKey(key: string): boolean {
  return IMPORTED_PROJECT_MEMORY_KEY.test(key.trim());
}

export function projectMemoryOwnerId(projectId: number, factKey: string): string {
  return `${projectId}:${factKey}`;
}
