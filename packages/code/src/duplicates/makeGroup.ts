/**
 * makeGroup.ts - builds one DuplicateGroup from its units. Its own module so group.ts (the whole-tree pass) and sameName.ts
 * can both use it without importing each other. Pure.
 */

import { compareUnits } from "./near.js";
import type { CodeUnit, DuplicateGroup, DuplicateMatch } from "./types.js";

/** The name a member reports: the qualified one where written so (`Box::total`), else the bare name. */
export const memberName = (u: Pick<CodeUnit, "name" | "qualifiedName">): string => u.qualifiedName ?? u.name;

/** Builds a group from its (>= 2) units: sorted members, the shared name if any, and the duplicated line count. */
export function makeGroup(match: DuplicateMatch, anchor: string, units: readonly CodeUnit[], name?: string): DuplicateGroup {
  const sorted = [...units].sort(compareUnits);
  const spans = sorted.map((u) => u.endLine - u.startLine + 1);
  const names = sorted.map(memberName);
  const shared = name ?? (names.every((n) => n === names[0]) ? names[0] : undefined);
  return {
    id: `${match}:${anchor}`,
    match,
    anchor,
    ...(shared !== undefined ? { name: shared } : {}),
    members: sorted.map((u, i) => ({ path: u.path, name: names[i]!, startLine: u.startLine, endLine: u.endLine })),
    lines: spans.reduce((a, b) => a + b, 0) - Math.max(...spans),
  };
}
