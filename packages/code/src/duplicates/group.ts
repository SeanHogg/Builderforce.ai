/**
 * group.ts - the whole-tree duplicate groups of a set of file fingerprints: exact (equal hash), near (rewritten copy) and
 * same-name (one exported name implemented in several modules). Near-linear: LSH buckets, never all pairs. Pure and
 * deterministic: every list is sorted and every id is `${match}:${anchor}`.
 */

import { isTestSourcePath } from "../parse/testPaths.js";
import { unitLanguage } from "./languages.js";
import { makeGroup } from "./makeGroup.js";
import { byHash, compareUnits, nearComponents, unitKey } from "./near.js";
import { suppressNested } from "./nesting.js";
import { sameNameGroups } from "./sameName.js";
import {
  MIN_UNIT_TOKENS, NEAR_THRESHOLD,
  type CodeUnit, type DuplicateGroup, type DuplicateOptions, type FileFingerprint,
} from "./types.js";

function eligibleUnits(files: readonly FileFingerprint[], minTokens: number, includeTests: boolean): CodeUnit[] {
  const seen = new Set<string>();
  const out: CodeUnit[] = [];
  for (const f of files) {
    if (!includeTests && isTestSourcePath(f.path)) continue;
    for (const u of f.units) {
      if (u.tokens < minTokens || (u.test && !includeTests) || seen.has(unitKey(u))) continue;
      seen.add(unitKey(u));
      out.push(u);
    }
  }
  return out.sort(compareUnits);
}

/** One language's units (sorted) as exact, near and same-name groups. */
function groupsOf(units: readonly CodeUnit[], nearThreshold: number): DuplicateGroup[] {
  const buckets = byHash(units);
  const groups: DuplicateGroup[] = [];
  const inNear = new Set<string>();
  for (const hashes of nearComponents(buckets, nearThreshold)) {
    const members = hashes.flatMap((h) => buckets.get(h)!);
    const first = [...members].sort(compareUnits)[0]!;
    groups.push(makeGroup("near", first.hash, members));
    hashes.forEach((h) => inNear.add(h));
  }
  for (const [hash, bucket] of buckets) {
    if (bucket.length >= 2 && !inNear.has(hash)) groups.push(makeGroup("exact", hash, bucket));
  }
  groups.push(...sameNameGroups(units, groups));
  return groups;
}

/** The units split by language, each list still sorted: a JS unit and a Rust unit are never compared. */
function byLanguage(units: readonly CodeUnit[]): CodeUnit[][] {
  const parts = new Map<string, CodeUnit[]>();
  for (const u of units) {
    const list = parts.get(unitLanguage(u));
    if (list) list.push(u); else parts.set(unitLanguage(u), [u]);
  }
  return [...parts.values()];
}

export function findDuplicateGroups(files: readonly FileFingerprint[], opts: DuplicateOptions = {}): DuplicateGroup[] {
  const units = eligibleUnits(files, Math.max(opts.minTokens ?? MIN_UNIT_TOKENS, MIN_UNIT_TOKENS), opts.includeTests ?? false);
  const groups = byLanguage(units).flatMap((part) => groupsOf(part, opts.nearThreshold ?? NEAR_THRESHOLD));
  return suppressNested(groups).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
