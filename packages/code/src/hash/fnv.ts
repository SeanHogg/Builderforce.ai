/**
 * The shared FNV-1a 32-bit hash that new code must use (other copies elsewhere in the repo predate it and are being
 * migrated, so this is not a claim to be the only one): deterministic, no crypto, no IO, runtime-neutral (Worker, browser, Node).
 * Over the UTF-16 code units of `text`, as an unsigned 32-bit integer. `seed` defaults to the FNV offset basis
 * (0x811c9dc5); a caller that needs a second independent lane passes its own. Compose to hex with
 * `.toString(16).padStart(8, "0")`.
 */

export { mulberry32 } from "./mulberry32.js";

export const FNV_OFFSET_BASIS = 2166136261;
export const FNV_PRIME = 16777619;

export function fnv1a32(text: string, seed: number = FNV_OFFSET_BASIS): number {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

/** The second lane every two-lane stamp in the repo uses unless it passes its own. */
export const FNV_SECOND_SEED = 0x9747b28c;

const hex8 = (value: number): string => value.toString(16).padStart(8, "0");

/**
 * A 64-bit tag as 16 hex characters: two independent 32-bit lanes, the offset basis then `secondSeed`. Not a security hash;
 * for stamps and keys where a collision is not a practical concern.
 */
export function fnv1a64Hex(text: string, secondSeed: number = FNV_SECOND_SEED): string {
  return hex8(fnv1a32(text)) + hex8(fnv1a32(text, secondSeed));
}

/**
 * The signed form the pre-shared inline hashes produced (`Math.abs` of it picks a bucket): the 32-bit hash read as a signed
 * integer, except an EMPTY input, whose loop never ran and so returned the unsigned offset basis. Kept only so migrated
 * bucket indexes stay byte-identical; new code uses {@link fnv1a32}.
 */
export function fnv1a32Bucket(text: string): number {
  return text.length === 0 ? FNV_OFFSET_BASIS : fnv1a32(text) | 0;
}
