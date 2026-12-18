/**
 * The recall eval's deterministic embedder: a hashed bag of words. Lowercase, split on
 * non-alphanumerics, FNV-1a each token into one of {@link FIXTURE_EMBEDDING_DIMS} buckets,
 * L2-normalise. No network, no model — the same text gives the same vector on every
 * machine, so the "combined" system's scores are reproducible in CI.
 *
 * It is a STAND-IN for the production embedder, not a model of it: it only proves the
 * vector arm's plumbing (filters, limits, fusion) and moves when ranking moves. Its
 * version string is recorded with every baseline so a change to it is attributable.
 */

export const FIXTURE_EMBEDDER_VERSION = 'fixture-bow-v1';
export const FIXTURE_EMBEDDING_DIMS = 256;

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** 32-bit FNV-1a over the token's UTF-16 code units. */
function fnv1a(token: string): number {
  let hash = FNV_OFFSET;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

/** The tokens the embedder counts: lowercase alphanumeric runs. */
export function fixtureTokens(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 0);
}

/** Embed `text` as an L2-normalised hashed bag of words. Empty text → the zero vector. */
export function fixtureEmbed(text: string): Float64Array {
  const vector = new Float64Array(FIXTURE_EMBEDDING_DIMS);
  for (const token of fixtureTokens(text)) {
    const bucket = fnv1a(token) % FIXTURE_EMBEDDING_DIMS;
    vector[bucket] = (vector[bucket] ?? 0) + 1;
  }
  let norm = 0;
  for (const v of vector) norm += v * v;
  if (norm === 0) return vector;
  const inv = 1 / Math.sqrt(norm);
  return vector.map((v) => v * inv);
}

/** Cosine similarity of two embedder outputs (both normalised, so the dot product). */
export function fixtureCosine(a: Float64Array, b: Float64Array): number {
  let dot = 0;
  a.forEach((v, i) => { dot += v * (b[i] ?? 0); });
  return dot;
}
