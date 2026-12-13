/**
 * hash.ts - the detector's own hashes on top of the repo's one FNV-1a (`@builderforce/code/hash`): a 64-bit hex form of it
 * for unit keys, and a 32-bit mixer for the MinHash family. Pure; no randomness.
 */

import { fnv1a64Hex } from "../hash/fnv.js";

const SECOND_SEED = 0x9e3779b9;

/** The detector's 64-bit unit key: {@link fnv1a64Hex} on the detector's own second lane (its keys are stored, so the seed stays). */
export const hash64 = (text: string): string => fnv1a64Hex(text, SECOND_SEED);

/** Mixes `value` with `seed` into a well-spread unsigned 32-bit integer (the murmur3 finalizer). */
export function mix32(value: number, seed: number): number {
  let x = (value ^ Math.imul(seed + 1, SECOND_SEED)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}
