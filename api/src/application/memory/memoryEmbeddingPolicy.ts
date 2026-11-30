/**
 * What a memory write stores and what a recall query searches with (migration 1256, fingerprint
 * column 1371).
 *
 * `memoryEmbedding` owns the text, the width, the literal and the current fingerprint; this module
 * owns the ONE decision of which columns a write sets, so the two writers (`memoryService.remember`,
 * `projectFactsWrite`), the sweep and the two recall paths cannot drift:
 *
 *   write  → `embedding_1024` + its fingerprint + the time, from the chain's cloud embedder. Every
 *            column is set (or cleared) together, so a rewrite never keeps a vector of the OLD
 *            content under a current stamp.
 *   recall → one query vector from the same embedder; the ANN read compares it only with rows
 *            whose fingerprint is current (`memorySemanticRecall`). A stale row is reachable by the
 *            lexical arm until the backfill re-embeds it.
 */
import type { Env } from '../../env';
import { peekCached } from '../../infrastructure/cache/readThroughCache';
import {
  MEMORY_EMBEDDING_FINGERPRINT,
  embedMemoryText,
  toVectorLiteral,
} from './memoryEmbedding';

/** The embedding columns a write sets — all of them, so a rewrite never keeps a stale vector. */
export interface MemoryEmbeddingFields {
  embedding1024: string | null;
  embedding1024Fingerprint: string | null;
  embedded1024At: Date | null;
}

/** No vector — what a write stores when nothing could embed it. The row reads as stale and the sweep fills it. */
export const NO_MEMORY_EMBEDDING: Readonly<MemoryEmbeddingFields> = {
  embedding1024: null,
  embedding1024Fingerprint: null,
  embedded1024At: null,
};

/** The columns of a row freshly embedded at `at` — what both the write path and the backfill set. */
export function embeddedFields(literal: string, at: Date): MemoryEmbeddingFields {
  return { embedding1024: literal, embedding1024Fingerprint: MEMORY_EMBEDDING_FINGERPRINT, embedded1024At: at };
}

/**
 * Embed `text` for a write and return the full column set. Best-effort by contract: no vector
 * (no credentials, vendor down) returns all-null columns and the write proceeds — the lexical arm
 * still recalls the row and the backfill vectorises it later.
 */
export async function memoryEmbeddingFieldsFor(env: Env, text: string, now: Date = new Date()): Promise<MemoryEmbeddingFields> {
  const literal = toVectorLiteral((await embedMemoryText(env, text)) ?? []);
  return literal ? embeddedFields(literal, now) : { ...NO_MEMORY_EMBEDDING };
}

/** The pgvector literal a recall query is compared with, or `null` (no credentials, vendor down) ⇒ lexical recall alone. */
export async function memoryQueryVector(env: Env, query: string): Promise<string | null> {
  const q = query.trim();
  if (!q) return null;
  return toVectorLiteral((await embedMemoryText(env, q)) ?? []);
}

export type MemoryStore = 'agent_memory' | 'project_facts';
/**
 * Every relation the embedding sweep fills: the memory stores recall reads, plus the run-delta findings
 * (PRD 41 §C14, 1344), registered here as one more row of the ONE sweep rather than a copy of it.
 */
export type BackfillStore = MemoryStore | 'run_delta_findings';

/**
 * Set by the backfill when a full lap over `store` found no stale row, cleared when one finds any.
 * KV only — the catch-up cron reads it to pick the sweep's cadence without touching Postgres.
 */
export const backfillDrainedKey = (store: MemoryStore): string => `mem:backfill:fp:drained:${store}`;

/** True when the backfill's last lap over EVERY store in `stores` found nothing to embed. */
export async function allDrained(env: Env, stores: readonly MemoryStore[]): Promise<boolean> {
  const flags = await Promise.all(stores.map((store) => peekCached<boolean>(env, backfillDrainedKey(store))));
  return flags.every((flag) => flag === true);
}
