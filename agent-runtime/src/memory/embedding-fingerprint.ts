/**
 * The memory fingerprint of an agent-runtime memory index: ONE policy
 * (`@seanhogg/builderforce-memory/knowledge`), recorded with the index and checked on open.
 * A hosted provider's is its chain link's (`hostedEmbedderFingerprint`); `provider: "local"` on
 * the chain's own model is the declared Bonsai fingerprint; a user-supplied GGUF
 * (`modelPath`) has no declared link, so its fingerprint names the path the user chose. Both run on this machine's
 * engine, so both carry the revision that engine STATED (`embedding-revision.ts`), never one written here. A stored
 * fingerprint that is missing or not current is stale: the index is re-embedded, never compared.
 */

import { defaultEmbedderLink, engineVectorFingerprint } from "@builderforce/agent-tools/knowledge-index.js";
import {
  formatEmbeddingFingerprint,
  isFingerprintCurrent,
} from "@seanhogg/builderforce-memory/knowledge";
import { hostedEmbedderFingerprint } from "./embeddings-hosted.js";
import type { EmbeddingProvider } from "./embeddings.js";

/** The first embedding revision: what every index and key written before revisions were read from the engine holds. */
export const FIRST_EMBEDDING_REVISION = "r1";

/** What labels a provider's vectors; `revision` is the local engine's, absent for a provider without one. */
export type EmbeddingIdentity = Pick<EmbeddingProvider, "id" | "model"> & { revision?: string };

export function memoryEmbeddingFingerprint(provider: EmbeddingIdentity, dimension: number): string {
  const revision = provider.revision ?? FIRST_EMBEDDING_REVISION;
  if (provider.id === "openai" || provider.id === "gemini" || provider.id === "voyage") {
    return hostedEmbedderFingerprint(provider.id, provider.model, dimension);
  }
  if (provider.id === "local" && provider.model === defaultEmbedderLink().model) {
    // The chain's own model (Bonsai on bfi): the fingerprint every bfi host on this engine revision shares.
    return engineVectorFingerprint(defaultEmbedderLink(), dimension, revision);
  }
  return formatEmbeddingFingerprint({
    vendor: provider.id,
    model: provider.model,
    revision,
    dimension,
    pooling: "vendor",
    normalised: true,
  });
}

/**
 * Whether an index written under `stored` must be rebuilt for `provider` at `dimension`.
 * No provider (exact + lexical only) or no measured width ⇒ nothing to compare.
 */
export function memoryIndexFingerprintStale(
  stored: string | undefined,
  provider: EmbeddingIdentity | null | undefined,
  dimension: number | undefined,
): boolean {
  if (!provider || !dimension) {
    return false;
  }
  return !isFingerprintCurrent(stored, memoryEmbeddingFingerprint(provider, dimension));
}
