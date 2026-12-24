/**
 * nesting.ts - one duplicated definition reports ONCE. When two identical classes are groups, their identical methods are
 * groups too, but they are the same finding: a group whose every member sits strictly inside a member of another group
 * is nested in it. An exact, near or same-name group covers any group nested in it: the nested group is dropped. A
 * `platform-alternative` group is not a failing finding and drops nothing: a platform-alternative group nested in one is KEPT
 * (still listed, as every nested pair was before) but marked `foldedInto` the outermost platform-alternative group containing
 * it, so it is not counted as a split of its own (the platform count counts real splits). An exact or near copy nested in two
 * platform classes (an identical helper with no platform split of its own) is never covered by them and stays its own (failing)
 * group. Pure.
 */

import type { DuplicateGroup, DuplicateMember } from "./types.js";

/** `outer` strictly contains `inner`: the same file, a span that covers it and is not the same span. */
function contains(outer: DuplicateMember, inner: DuplicateMember): boolean {
  if (outer.path !== inner.path) return false;
  if (outer.startLine === inner.startLine && outer.endLine === inner.endLine) return false;
  return outer.startLine <= inner.startLine && outer.endLine >= inner.endLine;
}

/** Every member of `inner` sits strictly inside a member of `outer`. */
const nestedIn = (outer: DuplicateGroup, inner: DuplicateGroup): boolean =>
  outer !== inner && inner.members.every((m) => outer.members.some((o) => contains(o, m)));

const isPlatform = (g: DuplicateGroup): boolean => g.match === "platform-alternative";

/**
 * The groups no exact / near / same-name group covers. A kept platform-alternative group nested in kept platform-alternative
 * groups carries `foldedInto`: the id of the outermost of them (the smallest id when several are).
 */
export function suppressNested(groups: readonly DuplicateGroup[]): DuplicateGroup[] {
  const kept = groups.filter((g) => !groups.some((other) => !isPlatform(other) && nestedIn(other, g)));
  const platforms = kept.filter(isPlatform);
  return kept.map((g) => {
    if (!isPlatform(g)) return g;
    const parents = platforms.filter((p) => nestedIn(p, g));
    const roots = parents.filter((p) => !platforms.some((q) => nestedIn(q, p))).map((p) => p.id).sort();
    return roots.length > 0 ? { ...g, foldedInto: roots[0]! } : g;
  });
}
