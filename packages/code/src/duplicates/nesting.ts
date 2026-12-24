/**
 * nesting.ts - one duplicated definition reports ONCE. When two identical classes are groups, their identical methods are
 * groups too, but they are the same finding: a group whose every member sits strictly inside a member of another group
 * is covered by that group and dropped. Exact, near and same-name groups cover any group. A `platform-alternative` group is
 * not a failing finding, so it covers only nested platform-alternative groups: the methods of two platform classes are part of
 * that one split, not splits of their own (the platform count counts real splits). An exact or near copy nested in two platform
 * classes (an identical helper with no platform split of its own) is never covered by it and stays its own (failing) group. Pure.
 */

import type { DuplicateGroup, DuplicateMember } from "./types.js";

/** `outer` strictly contains `inner`: the same file, a span that covers it and is not the same span. */
function contains(outer: DuplicateMember, inner: DuplicateMember): boolean {
  if (outer.path !== inner.path) return false;
  if (outer.startLine === inner.startLine && outer.endLine === inner.endLine) return false;
  return outer.startLine <= inner.startLine && outer.endLine >= inner.endLine;
}

const covers = (outer: DuplicateGroup, inner: DuplicateGroup): boolean =>
  outer !== inner && (outer.match !== "platform-alternative" || inner.match === "platform-alternative")
  && inner.members.every((m) => outer.members.some((o) => contains(o, m)));

/** The groups that no other group covers (a platform-alternative group covers only platform-alternative groups). */
export function suppressNested(groups: readonly DuplicateGroup[]): DuplicateGroup[] {
  return groups.filter((g) => !groups.some((other) => covers(other, g)));
}
