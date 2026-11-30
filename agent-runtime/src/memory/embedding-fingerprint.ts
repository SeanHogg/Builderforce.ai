/**
 * The memory fingerprint of an agent-runtime memory index: ONE policy
 * (`@seanhogg/builderforce-memory/knowledge`), recorded with the index and checked on open.
 * A hosted provider's is its chain link's (`hostedEmbedderFingerprint`); `provider: "local"` on
 * the chain's own model is the declared Bonsai fingerprint; a user-supplied GGUF
 * (`modelPath`) has no declared link, so its fingerprint names the path the user chose. A stored fingerprint that is missing or not current is stale: the
 * index is re-embedded, never compared.
 */

import { defaultEmbedderLink } from "@builderforce/agent-tools/knowledge-index.js";
import {
  declaredEmbedderFingerprint,
  formatEmbeddingFingerprint,
  isFingerprintCurrent,
} from "@seanhogg/builderforce-memory/knowledge";
import { hostedEmbedderFingerprint } from "./embeddings-hosted.js";
import type { EmbeddingProvider } from "./embeddings.js";

export function memoryEmbeddingFingerprint(
  provider: Pick<EmbeddingProvider, "id" | "model">,
  dimension: number,
): string {
  if (provider.id === "openai" || provider.id === "gemini" || provider.id === "voyage") {
    return hostedEmbedderFingerprint(provider.id, provider.model, dimension);
  }
  if (provider.id === "local" && provider.model === defaultEmbedderLink().model) {
    // The chain's own model (Bonsai on bfi): the declared fingerprint every bfi host shares.
    return declaredEmbedderFingerprint(defaultEmbedderLink(), dimension);
  }
  return formatEmbeddingFingerprint({
    vendor: provider.id,
    model: provider.model,
    revision: "r1",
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
  provider: Pick<EmbeddingProvider, "id" | "model"> | null | undefined,
  dimension: number | undefined,
): boolean {
  if (!provider || !dimension) {
    return false;
  }
  return !isFingerprintCurrent(stored, memoryEmbeddingFingerprint(provider, dimension));
}
