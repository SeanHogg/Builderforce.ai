/**
 * near.ts - the exact and near partitions of a set of units. Exact = equal normalized hash. Near = MinHash estimate at
 * or above the threshold, candidates found through LSH buckets (never all pairs) and merged with union-find. Units that
 * share a hash join a near group through ONE representative, so an exact copy is never counted twice. Pure.
 */

import { bandKeys, estimateJaccard } from "./minhash.js";
import { BODY_CONFIRMATION, MIN_UNIT_TOKENS, MIN_NEAR_SHINGLES, NEAR_IDENTIFIER_JACCARD, type CodeUnit } from "./types.js";
import { UnionFind } from "./unionFind.js";

/** Compared per bucket member at most; bounds a bucket of generated near-identical variants. */
const MAX_BUCKET_COMPARES = 16;

export const unitKey = (u: Pick<CodeUnit, "path" | "startLine">): string => `${u.path}:${u.startLine}`;

/** Compare units in (path, startLine) order everywhere, so groups never depend on input order. */
export const compareUnits = (a: CodeUnit, b: CodeUnit): number =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : a.startLine - b.startLine;

/** One of the two units contains the other in the same file (a method and its class). */
export function isNested(a: CodeUnit, b: CodeUnit): boolean {
  if (a.path !== b.path) return false;
  return (a.startLine <= b.startLine && a.endLine >= b.endLine) || (b.startLine <= a.startLine && b.endLine >= a.endLine);
}

/** Units bucketed by normalized hash, each bucket sorted; the map iterates in first-seen (sorted) order. */
export function byHash(units: readonly CodeUnit[]): Map<string, CodeUnit[]> {
  const map = new Map<string, CodeUnit[]>();
  for (const u of [...units].sort(compareUnits)) {
    const list = map.get(u.hash);
    if (list) list.push(u); else map.set(u.hash, [u]);
  }
  return map;
}

/** A unit with enough DISTINCT shingles to be compared as near. A hand-built unit that never counted them passes. */
const hasNearShingles = (u: CodeUnit): boolean => u.shingles === undefined || u.shingles >= MIN_NEAR_SHINGLES;

/**
 * Keep the exact-copy path for short functions. Statistical matches need enough
 * implementation to compare: shared type signatures can otherwise supply most
 * of the shingles for unrelated adapters and even inverse expressions.
 */
export function bodiesMatch(a: CodeUnit, b: CodeUnit): boolean {
  if (!a.bodySignature || !b.bodySignature) return true;
  const score = estimateJaccard(a.bodySignature, b.bodySignature);
  if (score === 1) return true;
  return Math.min(a.bodyTokens ?? a.tokens, b.bodyTokens ?? b.tokens) >= MIN_UNIT_TOKENS && score >= BODY_CONFIRMATION;
}

/** The identifier-bag confirmation: two near candidates must also name roughly the same things. Absent bags confirm. */
const sharesIdentifiers = (a: CodeUnit, b: CodeUnit): boolean =>
  !a.idSignature || !b.idSignature || estimateJaccard(a.idSignature, b.idSignature) >= NEAR_IDENTIFIER_JACCARD;

/**
 * The near components over the hash buckets: each result lists the hashes that merged (two or more).
 * `buckets` come from {@link byHash}; the first unit of each stands for its hash.
 */
export function nearComponents(buckets: ReadonlyMap<string, CodeUnit[]>, threshold: number): string[][] {
  const hashes = [...buckets.keys()];
  const reps = hashes.map((h) => buckets.get(h)![0]!);
  const lsh = new Map<string, number[]>();
  reps.forEach((rep, i) => {
    if (!hasNearShingles(rep)) return; // too repetitive to be near anything (an exact copy is still exact)
    for (const key of bandKeys(rep.signature)) {
      const list = lsh.get(key);
      if (list) list.push(i); else lsh.set(key, [i]);
    }
  });
  const sets = new UnionFind(reps.length);
  for (const members of lsh.values()) {
    for (let j = 1; j < members.length; j += 1) {
      const b = members[j]!;
      for (let k = 0; k < j && k < MAX_BUCKET_COMPARES; k += 1) {
        const a = members[k]!;
        if (sets.find(a) === sets.find(b) || isNested(reps[a]!, reps[b]!)) continue;
        const left = reps[a]!, right = reps[b]!;
        if (estimateJaccard(left.signature, right.signature) >= threshold && sharesIdentifiers(left, right)
          && bodiesMatch(left, right)) sets.union(a, b);
      }
    }
  }
  const components = new Map<number, string[]>();
  hashes.forEach((h, i) => {
    const root = sets.find(i);
    const list = components.get(root);
    if (list) list.push(h); else components.set(root, [h]);
  });
  return [...components.values()].filter((c) => c.length >= 2);
}
