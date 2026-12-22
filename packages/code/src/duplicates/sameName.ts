/**
 * sameName.ts - one EXPORTED name implemented in two or more non-test modules ("two formatCurrency"). Conventional
 * per-module names (SAME_NAME_IGNORE) are not duplication. Only units of one family count together: a class and a
 * component that share a name (a host class and its webview component) are different things. Homonyms are not duplicates
 * either: two copies count together only when their bodies are alike (near-stream Jaccard >= SAME_NAME_BODY_JACCARD, or
 * equal arity and >= SAME_NAME_ARITY_JACCARD), and a unit whose own file imports its name (a wrapper or decorator over the
 * imported one) is left out. A name whose copies are already all in one exact or near group is not reported a second time.
 * Pure.
 */

import { isTestSourcePath } from "../parse/testPaths.js";
import { estimateJaccard } from "./minhash.js";
import { makeGroup } from "./makeGroup.js";
import { bodiesMatch, isNested, unitKey } from "./near.js";
import {
  SAME_NAME_ARITY_JACCARD, SAME_NAME_BODY_JACCARD, SAME_NAME_IGNORE, unitFamily,
  type CodeUnit, type DuplicateGroup,
} from "./types.js";

/** A name with more copies than this is compared against only its first copies (bounds a name defined everywhere). */
const MAX_COMPARES_PER_UNIT = 50;

/** Whether two same-named copies in different files are alike enough to be one implementation duplicated. */
function alike(a: CodeUnit, b: CodeUnit): boolean {
  // A matching name and arity are cheap candidate signals. Require most body shingles
  // to agree before treating distinct exported contracts as a single implementation.
  if (!bodiesMatch(a, b)) return false;
  const similarity = estimateJaccard(a.signature, b.signature);
  if (similarity >= SAME_NAME_BODY_JACCARD) return true;
  return a.arity !== undefined && a.arity === b.arity && similarity >= SAME_NAME_ARITY_JACCARD;
}

/** The copies of `list` that are alike another copy in a different file. */
function alikeCopies(list: readonly CodeUnit[]): CodeUnit[] {
  const keep = new Set<number>();
  list.forEach((b, j) => {
    for (let k = 0; k < j && k < MAX_COMPARES_PER_UNIT; k += 1) {
      const a = list[k]!;
      if (a.path === b.path || isNested(a, b) || !alike(a, b)) continue;
      keep.add(j);
      keep.add(k);
    }
  });
  return list.filter((_, i) => keep.has(i));
}

/** `units` are already filtered to the minimum token count; `existing` are the exact and near groups found so far. */
export function sameNameGroups(units: readonly CodeUnit[], existing: readonly DuplicateGroup[]): DuplicateGroup[] {
  const groupOf = new Map<string, string>();
  for (const g of existing) for (const m of g.members) groupOf.set(unitKey(m), g.id);

  // Callable units keep the bare `name:<symbol>` anchor; a class family carries a `:class` suffix so ids never collide.
  const byName = new Map<string, CodeUnit[]>();
  for (const u of units) {
    if (!u.exported || u.importsOwnName || SAME_NAME_IGNORE.has(u.name) || isTestSourcePath(u.path)) continue;
    const key = unitFamily(u.kind) === "class" ? `${u.name}:class` : u.name;
    const list = byName.get(key);
    if (list) list.push(u); else byName.set(key, [u]);
  }
  const out: DuplicateGroup[] = [];
  for (const [key, all] of byName) {
    if (new Set(all.map((u) => u.path)).size < 2) continue;
    const list = alikeCopies(all);
    if (new Set(list.map((u) => u.path)).size < 2) continue;
    const ids = new Set(list.map((u) => groupOf.get(unitKey(u))));
    if (ids.size === 1 && !ids.has(undefined)) continue; // all the same exact/near group already
    out.push(makeGroup("same-name", `name:${key}`, list, list[0]!.name));
  }
  return out;
}
