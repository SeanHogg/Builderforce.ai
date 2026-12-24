/**
 * group.ts - the whole-tree duplicate groups of a set of file fingerprints: exact (equal hash), near (rewritten copy) and
 * same-name (one exported name implemented in several modules). Near-linear: LSH buckets, never all pairs. Pure and
 * deterministic: every list is sorted and every id is `${match}:${anchor}`. A near or same-name group of one implementation
 * per platform (`platforms.ts`; the `os` axis only for OS-bound languages) becomes `platform-alternative`; that happens per
 * language part, BEFORE `suppressNested`. There an exact, near or same-name group drops the groups nested in its members, while a
 * platform-alternative group drops none: a platform-alternative group nested in it is still listed but marked `foldedInto` it (one
 * split, counted once), and an exact or near group nested inside stays a real finding. An exact bucket merged
 * into a near component is not emitted on its own; `asPlatformAlternative` keeps such a group near (failing).
 */

import { isTestSourcePath } from "../parse/testPaths.js";
import { languageGroup, unitLanguage } from "./languages.js";
import { makeGroup } from "./makeGroup.js";
import { asPlatformAlternative } from "./platforms.js";
import { slashPath, testModuleFiles } from "./testModules.js";
import { byHash, compareUnits, nearComponents, unitKey } from "./near.js";
import { suppressNested } from "./nesting.js";
import { sameNameGroups } from "./sameName.js";
import {
  MIN_UNIT_TOKENS, NEAR_THRESHOLD,
  type CodeUnit, type DuplicateGroup, type DuplicateOptions, type FileFingerprint,
} from "./types.js";

/**
 * The units grouping measures. Without `includeTests`, a test file is left out: a test path, or a file some fingerprint in the
 * set declares as a Rust test module (`#[cfg(test)] mod test_blocks;` in `types/mod.rs` → `types/test_blocks.rs`).
 */
function eligibleUnits(files: readonly FileFingerprint[], minTokens: number, includeTests: boolean): CodeUnit[] {
  const seen = new Set<string>();
  const out: CodeUnit[] = [];
  const testModules = includeTests ? new Set<string>() : testModuleFiles(files);
  for (const f of files) {
    if (!includeTests && (isTestSourcePath(f.path) || testModules.has(slashPath(f.path)))) continue;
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
  // Each group with its member units (by unit key: the names are needed, not only the paths) may be platform alternatives.
  const byKey = new Map(units.map((u) => [unitKey(u), u]));
  return groups.map((g) => asPlatformAlternative(g, g.members.map((m) => byKey.get(unitKey(m))!)));
}

/** The units split by language family, each list still sorted: a JS unit and a Rust unit are never compared; a C and a C++ unit are. */
function byLanguage(units: readonly CodeUnit[]): CodeUnit[][] {
  const parts = new Map<string, CodeUnit[]>();
  for (const u of units) {
    const list = parts.get(languageGroup(unitLanguage(u)));
    if (list) list.push(u); else parts.set(languageGroup(unitLanguage(u)), [u]);
  }
  return [...parts.values()];
}

export function findDuplicateGroups(files: readonly FileFingerprint[], opts: DuplicateOptions = {}): DuplicateGroup[] {
  const units = eligibleUnits(files, Math.max(opts.minTokens ?? MIN_UNIT_TOKENS, MIN_UNIT_TOKENS), opts.includeTests ?? false);
  const groups = byLanguage(units).flatMap((part) => groupsOf(part, opts.nearThreshold ?? NEAR_THRESHOLD));
  return suppressNested(groups).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
