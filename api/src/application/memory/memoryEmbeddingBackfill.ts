/**
 * Re-embed the rows whose vector is STALE (migration 1256 columns, fingerprint column 1371).
 *
 * A row is stale when its embedding fingerprint is not the current embedder's: it has none (never
 * embedded — written before migration 1134, or its embed failed at write time — or written before
 * the fingerprint policy), or it names another model or recipe revision. Until a row is re-embedded
 * it is reachable only by the lexical arm, so the sweep is what makes semantic recall true of the
 * whole store rather than of recent writes. The fingerprint comparison is the memory package's
 * (`isFingerprintCurrent`); this module never names a model.
 *
 * BOUNDED and RESUMABLE: each run takes at most {@link BACKFILL_BATCHES} keyset batches per store
 * from a cursor persisted in KV, so a run costs a fixed number of Workers AI calls and a restart
 * picks up where the last one stopped. A short batch means the lap reached the end of the table, so
 * the cursor wraps to the start (rows written since, or whose embed failed, are picked up next lap).
 * It is idempotent — a row leaves the claim set the moment its vector and current fingerprint land.
 */

import { memoryEmbeddingText } from '@builderforce/agent-tools/recall';
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { agentMemory, projectFacts, runDeltaFindings } from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { peekCached, setCached } from '../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { knowledgeEmbeddingAvailable } from '../knowledge/knowledgeEmbedder';
import type { Env } from '../../env';
import {
  MEMORY_EMBEDDING_FINGERPRINT,
  embedMemoryTexts,
  toVectorLiteral,
} from './memoryEmbedding';
import { backfillDrainedKey, embeddedFields, type BackfillStore, type MemoryStore } from './memoryEmbeddingPolicy';
import { staleEmbeddings } from './memorySemanticRecall';

/** Rows embedded per store per batch. One Workers AI call per batch. */
export const BACKFILL_BATCH = 64;
/**
 * Batches per store per run. The embedder runs on the account's Workers AI quota, so a run drains
 * several batches; the bound keeps a run's subrequests and CPU fixed.
 */
export const BACKFILL_BATCHES = 8;

/** KV key of the sweep's keyset cursor, per store. */
export const backfillCursorKey = (store: BackfillStore): string => `mem:backfill:fp:cursor:${store}`;
const CURSOR_TTL_SECONDS = 30 * 24 * 3600;

export interface BackfillResult {
  /** `agent_memory` rows re-embedded this run. */
  memories: number;
  projectFacts: number;
  /** Run-delta findings embedded this run (PRD 41 §C14). */
  runDeltaFindings?: number;
  /** Set when the sweep could not run at all (no embedder configured). */
  skipped?: 'no_embedding_key';
}

type Row = { id: string; key: string; content: string };
type WriteVector = (id: string, vector: string, embeddedAt: Date) => Promise<unknown>;

/**
 * The sweep's descriptor of every {@link BackfillStore}: how a row is written, the text it is embedded as,
 * and whether its drained flag drives the catch-up cron's cadence. Adding a store is a row here, never a
 * branch in the sweep. The write is DECLARED cross-tenant: the claim set was gathered deployment-wide
 * (see `staleEmbeddings`), so the row's own id is the only thing there is to scope by — and it is stronger
 * than a tenant filter, naming exactly one row this pass already read.
 */
interface StoreDescriptor {
  write(db: Db): WriteVector;
  text(row: Row): string;
  /** Only the memory stores feed the catch-up cron's cadence. */
  tracksDrain: boolean;
}

const memoryText = (r: Row): string => memoryEmbeddingText(r.key, r.content);

const STORES: Readonly<Record<BackfillStore, StoreDescriptor>> = {
  agent_memory: {
    write: (db) => (id, vector, at) =>
      db.update(agentMemory).set(embeddedFields(vector, at)).where(acrossTenants(agentMemory, 'scheduled_sweep', eq(agentMemory.id, id))),
    text: memoryText,
    tracksDrain: true,
  },
  project_facts: {
    write: (db) => (id, vector, at) =>
      db.update(projectFacts).set(embeddedFields(vector, at)).where(acrossTenants(projectFacts, 'scheduled_sweep', eq(projectFacts.id, id))),
    text: memoryText,
    tracksDrain: true,
  },
  // PRD 41 §C14 (1344): its own column names (no `_1024` suffix); embedded as its card text alone,
  // which already leads with the rule id.
  run_delta_findings: {
    write: (db) => (id, vector, at) =>
      db.update(runDeltaFindings).set({ embedding: vector, embeddingFingerprint: MEMORY_EMBEDDING_FINGERPRINT, embeddedAt: at })
        .where(acrossTenants(runDeltaFindings, 'scheduled_sweep', eq(runDeltaFindings.id, id))),
    text: (r) => r.content,
    tracksDrain: false,
  },
};

/** Embed one store's slice and write the vectors back. Returns rows updated. */
async function embedSlice(env: Env, rows: ReadonlyArray<Row>, descriptor: StoreDescriptor, db: Db): Promise<number> {
  if (rows.length === 0) return 0;
  const vectors = await embedMemoryTexts(env, rows.map(descriptor.text));
  if (!vectors) return 0;
  const write = descriptor.write(db);
  const now = new Date();
  let written = 0;
  for (const [index, row] of rows.entries()) {
    const literal = toVectorLiteral(vectors[index] ?? []);
    if (!literal) continue;
    try {
      await write(row.id, literal, now);
      written += 1;
    } catch (error) {
      // One bad row must not abandon the batch — the rest are still worth writing,
      // and this row simply stays stale for the next lap.
      reportCaughtError(error, {
        source: 'application/memory/memoryEmbeddingBackfill.ts',
        operation: 'embedSlice',
        level: 'warning',
      });
    }
  }
  return written;
}

/**
 * One run of the sweep over one store: up to {@link BACKFILL_BATCHES} keyset batches from the persisted
 * cursor. Resumable across runs and isolates.
 */
async function backfillStore(env: Env, db: Db, store: BackfillStore, batch: number): Promise<number> {
  const descriptor = STORES[store];
  let cursor = (await peekCached<string>(env, backfillCursorKey(store))) ?? '';
  let written = 0;
  // Drained = a claim from the very start of the table found nothing; any row found clears it.
  // The catch-up cron reads this to stop running hourly once a store is fully current.
  let drained: boolean | null = null;
  for (let i = 0; i < BACKFILL_BATCHES; i++) {
    const fromStart = cursor === '';
    const rows = await staleEmbeddings(db, store, cursor, batch);
    if (rows.length === 0) {
      if (fromStart) drained = true;
      cursor = '';
      break;
    }
    drained = false;
    const n = await embedSlice(env, rows, descriptor, db);
    written += n;
    // The vendor answered nothing for a whole batch: stop without advancing, so the
    // next run retries these rows instead of walking the table against a dead endpoint.
    if (n === 0) break;
    cursor = rows.length < batch ? '' : rows[rows.length - 1]!.id;
    if (!cursor) break;
  }
  await setCached(env, backfillCursorKey(store), cursor, { kvTtlSeconds: CURSOR_TTL_SECONDS });
  if (drained !== null && descriptor.tracksDrain) {
    await setCached(env, backfillDrainedKey(store as MemoryStore), drained, { kvTtlSeconds: CURSOR_TTL_SECONDS });
  }
  return written;
}

/** Re-embed the next slice of stale rows across both memory stores and the run-delta findings. */
export async function runMemoryEmbeddingBackfill(env: Env, db: Db, batch = BACKFILL_BATCH): Promise<BackfillResult> {
  if (!knowledgeEmbeddingAvailable(env)) return { memories: 0, projectFacts: 0, skipped: 'no_embedding_key' };
  return {
    memories: await backfillStore(env, db, 'agent_memory', batch),
    projectFacts: await backfillStore(env, db, 'project_facts', batch),
    runDeltaFindings: await backfillStore(env, db, 'run_delta_findings', batch),
  };
}
