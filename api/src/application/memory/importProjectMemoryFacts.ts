import { MEMORY_FACT_PREFIX } from '@builderforce/agent-tools';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { sha256Hex } from '../../domain/shared/hash';
import { knowledgeWritePortsFor } from '../knowledge/knowledgeWritePorts';
import { writeKnowledge } from '../knowledge/writeKnowledge';

export const IMPORTED_PROJECT_MEMORY_SOURCE = 'memory-import';

export async function importedProjectMemoryKey(key: string): Promise<string> {
  return MEMORY_FACT_PREFIX.importedMemory + await sha256Hex(key);
}

/** Store explicitly imported memories under deterministic keys in the selected project. */
export async function importProjectMemoryFacts(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  entries: readonly { key: string; text: string }[],
): Promise<number> {
  const byKey = new Map(entries.map(({ key, text }) => [key, text]));
  if (byKey.size === 0) return 0;
  const { store, extracted } = knowledgeWritePortsFor(env, db, tenantId, projectId);
  const facts = await Promise.all([...byKey].map(async ([key, content]) => ({
    key: await importedProjectMemoryKey(key),
    content,
    source: IMPORTED_PROJECT_MEMORY_SOURCE,
    fileAnchors: [],
  })));
  const result = await writeKnowledge({ env, db, tenantId, projectId, store, blobs: extracted, userId: null, embedFacts: false }, { facts });
  return result.factsWritten;
}
