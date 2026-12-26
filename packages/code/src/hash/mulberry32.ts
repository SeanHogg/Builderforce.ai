/**
 * The seeded uniform generator (mulberry32): each call returns the next number in [0, 1). Integer-only state, so every
 * runtime draws the same sequence from the same seed (read as an unsigned 32-bit integer). Not for security.
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
