/**
 * knowledgeEmbedder — the cloud embedder: the DECLARED FAILOVER link of the embedder chain
 * (`EMBEDDER_CHAIN`, `@seanhogg/builderforce-memory/knowledge`) on the `api` surface, and the ONE
 * place the Worker embeds text. The default model of the chain (Bonsai 4B on `bfi`) cannot load in
 * a Cloudflare Worker — no native addon, no 0.6 GB model in 128 MB — so the Worker embeds with the
 * account's free Workers AI model that the chain declares for it (operator decision: the cloud
 * embedder stays the Workers AI one). Its fingerprint carries the vendor, the model, the recipe revision, the
 * width and the vendor's own pooling, so a vector of this link is never compared with a Bonsai one.
 *
 * Everything the Worker stores or searches goes through this module: the project graph's cards, the
 * repo definitions behind `semantic_search`, the `agent_memory` / `project_facts` / run-delta
 * pgvector columns (`application/memory/memoryEmbedding.ts` is a thin text-and-literal layer over
 * {@link embedCloudTexts}) and the semantic chat cache. The model id is the declaration's alone —
 * the vendor-dispatch id, the width and the fingerprint below are derived from it, never spelled.
 *
 * `known` lets a caller that already holds vectors (the repository's stored definition
 * vectors, `repoSymbolVectors.ts`) answer those texts without a Workers AI call; only the
 * rest are sent, in batches.
 */
import { declaredEmbedderFingerprint, embedderChainFor, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import { dispatchEmbeddingVendor } from '../llm/embeddingVendors/registry';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { Env } from '../../env';

/** The credentials an embedding call reads. */
export type EmbeddingEnv = Pick<Env, 'CLOUDFLARE_AI_API_TOKEN' | 'CLOUDFLARE_ACCOUNT_ID'>;

/** The chain's link for this surface — the cloud failover. */
export const KNOWLEDGE_EMBED_LINK = embedderChainFor('api')[0]!;
/** The fingerprint every vector of this link carries — what a stored row is compared against. */
export const CLOUD_EMBEDDER_FINGERPRINT = declaredEmbedderFingerprint(KNOWLEDGE_EMBED_LINK);
/** The link's width — the `vector(N)` of every pgvector column that stores its vectors. */
export const CLOUD_EMBEDDER_DIMS: number = KNOWLEDGE_EMBED_LINK.dimension!;
/** The vendor-prefixed id the embedding dispatcher takes; the prefix pins the vendor, so the cascade cannot answer from another model. */
const CLOUD_EMBEDDER_DISPATCH_ID = `${KNOWLEDGE_EMBED_LINK.vendor}/${KNOWLEDGE_EMBED_LINK.model}`;
/** Texts per Workers AI call. */
export const KNOWLEDGE_EMBED_BATCH = 96;

/** True when this deployment can embed at all (no Workers AI credentials ⇒ lexical retrieval only). */
export function knowledgeEmbeddingAvailable(env: EmbeddingEnv): boolean {
  return Boolean(env.CLOUDFLARE_AI_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID);
}

/**
 * Embed `input` with the chain's cloud link. Returns `null` — never throws — when embedding is
 * unavailable or the vendor failed, so every caller can treat "no vector" as an ordinary outcome and
 * fall back to lexical retrieval. A wrong count or width means the pin did not hold; writing such a
 * vector would poison the index, so the whole batch is refused.
 */
export async function embedCloudTexts(env: EmbeddingEnv, input: readonly string[]): Promise<number[][] | null> {
  const texts = input.filter((t) => t.trim().length > 0);
  if (texts.length === 0 || !knowledgeEmbeddingAvailable(env)) return null;
  try {
    const result = await dispatchEmbeddingVendor({
      env: {
        CLOUDFLARE_AI_API_TOKEN: env.CLOUDFLARE_AI_API_TOKEN,
        CLOUDFLARE_ACCOUNT_ID: env.CLOUDFLARE_ACCOUNT_ID,
      },
      model: CLOUD_EMBEDDER_DISPATCH_ID,
      input: [...texts],
    });
    const vectors = [...result.data].sort((a, b) => a.index - b.index).map((row) => row.embedding);
    if (vectors.length !== texts.length) return null;
    if (vectors.some((v) => v.length !== CLOUD_EMBEDDER_DIMS)) return null;
    return vectors;
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/knowledge/knowledgeEmbedder.ts',
      operation: 'embedCloudTexts',
      level: 'warning',
      context: { embedder: KNOWLEDGE_EMBED_LINK.id },
    });
    return null;
  }
}

export function cloudFailoverEmbedder(
  env: EmbeddingEnv,
  known?: (text: string) => Float32Array | undefined,
): EmbedderPort {
  return {
    fingerprint: CLOUD_EMBEDDER_FINGERPRINT,
    dims: CLOUD_EMBEDDER_DIMS,
    async embed(texts: string[]): Promise<Float32Array[]> {
      const out: Array<Float32Array | undefined> = texts.map((t) => known?.(t));
      const missing = texts.map((t, i) => [t, i] as const).filter(([, i]) => !out[i]);
      for (let start = 0; start < missing.length; start += KNOWLEDGE_EMBED_BATCH) {
        const batch = missing.slice(start, start + KNOWLEDGE_EMBED_BATCH);
        const vectors = await embedCloudTexts(env, batch.map(([t]) => t));
        if (!vectors || vectors.length !== batch.length) throw new Error('knowledge embedder: Workers AI returned no vectors');
        batch.forEach(([, i], j) => { out[i] = Float32Array.from(vectors[j]!); });
      }
      return out as Float32Array[];
    },
  };
}
