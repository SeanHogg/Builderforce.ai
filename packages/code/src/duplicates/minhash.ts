/**
 * minhash.ts - MinHash signatures over 5-gram token shingles and the LSH band keys that find near-duplicate candidates
 * without comparing every pair. Seeded and deterministic (no Math.random). Pure.
 */

import { fnv1a32 } from "../hash/fnv.js";
import { mix32 } from "./hash.js";

export const SIGNATURE_SIZE = 64;
export const SHINGLE_SIZE = 5;
/** Rows per LSH band: 16 bands of 4 rows catch a 0.8-Jaccard pair with probability above 0.999. */
export const BAND_ROWS = 4;

/** The MinHash signature of a token stream; the all-ones signature when it is shorter than one shingle. */
function signatureOf(tokens: readonly string[], seen?: Set<string>): number[] {
  const sig = new Array<number>(SIGNATURE_SIZE).fill(0xffffffff);
  for (let i = 0; i + SHINGLE_SIZE <= tokens.length; i += 1) {
    let base: number;
    if (seen) {
      const shingle = tokens.slice(i, i + SHINGLE_SIZE).join(" ");
      if (seen.has(shingle)) continue;
      seen.add(shingle);
      base = fnv1a32(shingle);
    } else {
      // Stream the same space-separated text without allocating a slice and string per window.
      base = fnv1a32(tokens[i]!);
      for (let offset = 1; offset < SHINGLE_SIZE; offset++) {
        base = fnv1a32(tokens[i + offset]!, fnv1a32(" ", base));
      }
    }
    for (let k = 0; k < SIGNATURE_SIZE; k += 1) {
      const h = mix32(base, k);
      if (h < sig[k]!) sig[k] = h;
    }
  }
  return sig;
}

export function minhashSignature(tokens: readonly string[]): number[] {
  return signatureOf(tokens);
}

/** Length of the identifier-bag signature (a coarse confirmation, so shorter than the shingle signature). */
export const BAG_SIGNATURE_SIZE = 32;

/** The MinHash signature of a SET of names (the identifier bag); the all-ones signature when empty. */
export function bagSignature(items: readonly string[], size: number = BAG_SIGNATURE_SIZE): number[] {
  const sig = new Array<number>(size).fill(0xffffffff);
  for (const item of items) {
    const base = fnv1a32(item);
    for (let k = 0; k < size; k += 1) {
      const h = mix32(base, k);
      if (h < sig[k]!) sig[k] = h;
    }
  }
  return sig;
}

/** Measure exact cardinality and the signature in one pass over the same shingles. */
export function nearSignature(tokens: readonly string[]) {
  const seen = new Set<string>();
  const signature = signatureOf(tokens, seen);
  return { signature, shingles: seen.size };
}

/** How many DISTINCT shingles a token stream has. */
export function distinctShingles(tokens: readonly string[]): number {
  const seen = new Set<string>();
  for (let i = 0; i + SHINGLE_SIZE <= tokens.length; i += 1) seen.add(tokens.slice(i, i + SHINGLE_SIZE).join(" "));
  return seen.size;
}

/** The fraction of signature positions that agree: the Jaccard estimate of the two shingle sets. */
export function estimateJaccard(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let same = 0;
  for (let i = 0; i < n; i += 1) if (a[i] === b[i]) same += 1;
  return same / n;
}

/** The LSH bucket keys of a signature, one per band; two units share a bucket when a whole band agrees. */
export function bandKeys(signature: readonly number[]): string[] {
  const keys: string[] = [];
  for (let start = 0; start + BAND_ROWS <= signature.length; start += BAND_ROWS) {
    keys.push(`${start / BAND_ROWS}:${signature.slice(start, start + BAND_ROWS).join(",")}`);
  }
  return keys;
}
