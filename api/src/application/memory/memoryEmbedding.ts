/**
 * Embeddings for the memory stores — how a memory's text is composed, how a vector crosses into
 * SQL, and which stored vectors are still current.
 *
 * There is ONE embedder (the embedder chain's declared cloud link, owned by
 * `application/knowledge/knowledgeEmbedder.ts`) and ONE fingerprint policy (memory's
 * `fingerprint.ts`). `agent_memory`, `project_facts` and the run-delta findings keep their vector in
 * a `vector(1024)` column — the chain link's width — beside a single `*_fingerprint` text column
 * recording what produced it. A row's vector is compared only while that fingerprint is the current
 * embedder's; any other fingerprint (a model change, a recipe revision, a legacy row that recorded
 * none) is STALE and the backfill sweep (`memoryEmbeddingBackfill`) re-embeds it in place.
 *
 * Nothing here names a model. A failed or unavailable embed is an ordinary outcome (`null`): the
 * write proceeds, the lexical arm still recalls the row, and the sweep vectorises it later.
 */

import { isFingerprintCurrent } from '@seanhogg/builderforce-memory/knowledge';
import {
  CLOUD_EMBEDDER_DIMS,
  CLOUD_EMBEDDER_FINGERPRINT,
  embedCloudTexts,
  type EmbeddingEnv,
} from '../knowledge/knowledgeEmbedder';

export type { EmbeddingEnv };

/** Width of the memory vector columns — the embedder chain link's, must match `vector(N)` in migration 1256. */
export const MEMORY_EMBEDDING_DIMS = CLOUD_EMBEDDER_DIMS;

/** The fingerprint a freshly embedded row is stamped with. */
export const MEMORY_EMBEDDING_FINGERPRINT = CLOUD_EMBEDDER_FINGERPRINT;

/** True only when a row stamped `stored` may be compared with a query vector of the current embedder. A missing or legacy stamp is stale. */
export function isMemoryEmbeddingCurrent(stored: string | null | undefined): boolean {
  return isFingerprintCurrent(stored, MEMORY_EMBEDDING_FINGERPRINT);
}

/**
 * The text a memory is embedded as. Key and content together, because a memory's
 * key carries meaning the content often assumes ("deploy-command" + "pnpm deploy").
 * The query side embeds the raw question, so this must stay the ONE doc-side
 * composition — a change here without a re-embed silently misaligns the two sides.
 */
export function memoryEmbeddingText(key: string, content: string): string {
  return `${key}\n${content}`;
}

/** A pgvector literal (`[1,2,3]`) for the driver. Rejects a wrong-width vector. */
export function toVectorLiteral(vector: readonly number[]): string | null {
  if (vector.length !== MEMORY_EMBEDDING_DIMS) return null;
  return `[${vector.map((n) => (Number.isFinite(n) ? n : 0)).join(',')}]`;
}

/** Embed one or more texts with the chain's cloud embedder. `null` on any failure — never throws. */
export async function embedMemoryTexts(env: EmbeddingEnv, input: readonly string[]): Promise<number[][] | null> {
  return embedCloudTexts(env, input);
}

/** Embed a single text. `null` on any failure, same contract as the batch form. */
export async function embedMemoryText(env: EmbeddingEnv, text: string): Promise<number[] | null> {
  const vectors = await embedMemoryTexts(env, [text]);
  return vectors?.[0] ?? null;
}
