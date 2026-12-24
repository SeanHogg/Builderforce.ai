/** Hand-built units and fingerprints for the grouping tests that need exact control over hashes, names and signatures. */

import { SIGNATURE_SIZE } from "./minhash.js";
import type { CodeUnit, FileFingerprint } from "./types.js";

/** A full-length signature: positions below `shared` agree across seeds, the rest are unique to `seed`. */
export const handSignature = (seed: number, shared = SIGNATURE_SIZE): number[] =>
  Array.from({ length: SIGNATURE_SIZE }, (_, i) => (i < shared ? 1_000_000 + i : seed * 1000 + i));

/** An exported function unit over the token floor, at lines 1-20 of `path`. */
export const handUnit = (path: string, name: string, over: Partial<CodeUnit> = {}): CodeUnit => ({
  path, name, kind: "function", exported: true, startLine: 1, endLine: 20, tokens: 80,
  hash: `h:${path}:${name}`, signature: handSignature(1), ...over,
});

/** A fingerprint holding `units`. */
export const handFile = (path: string, units: CodeUnit[], over: Partial<FileFingerprint> = {}): FileFingerprint => ({
  path, contentHash: `c:${path}`, units, ...over,
});
