/**
 * The text lines check-duplicate-implementations prints for run-delta's duplication counts. Formatting only: which groups
 * survive, which fail and the summary line itself are run-delta's (`duplicationSummaryLine`, `failingSurvivors`).
 */

/**
 * THE one group line every listing prints: `  <head> — <members>`, plus ` (in <parent id>)` for a platform alternative folded
 * into its platform-alternative parent (listed, never counted).
 */
export const groupLine = (head, members, foldedInto) =>
  `  ${head} — ${members.join(', ')}${typeof foldedInto === 'string' ? ` (in ${foldedInto})` : ''}`;

/** One surviving group: `  [<lineage|grew>] <match> <name> — <members>`. */
export const survivorLine = (s) => groupLine(`[${s.grew ? 'grew' : s.lineage}] ${s.match}${s.name ? ` ${s.name}` : ''}`, s.members);

/** One platform alternative (a group of per-platform copies, reported apart from the survivors): `  [platform-alternative] <name> — <members>`. */
export const alternativeLine = (a) => groupLine(`[platform-alternative] ${a.name ?? a.match}`, a.members, a.foldedInto);

/** The lines under the summary: every survivor, then every platform alternative (when run-delta reports them). */
export function duplicationLines(duplication) {
  return [...duplication.survivors.map(survivorLine), ...(duplication.alternatives ?? []).map(alternativeLine)];
}

/**
 * The `--all` listing of the analyzer's after-side groups. A `platform-alternative` group names its platform
 * (`params.platform`) after the match. The header says how many of the groups are folded into a platform-alternative parent:
 * the summary counts those once, with their parent.
 */
export function allGroupLines(findings) {
  const folded = findings.filter((f) => typeof f.params.foldedInto === 'string').length;
  const foldedNote = folded > 0 ? ` (${folded} folded into a platform-alternative parent)` : '';
  return [
    `duplicate-implementations: all ${findings.length} duplicate group(s)${foldedNote} in the working tree:`,
    ...findings.map((f) => {
      const members = f.evidence.map((e) => `${e.path}:${e.line ?? '?'}${e.note ? ` ${e.note}` : ''}`);
      const platform = f.params.match === 'platform-alternative' && f.params.platform ? ` [${f.params.platform}]` : '';
      return groupLine(`${f.params.match}${platform}${f.params.name ? ` ${f.params.name}` : ''}`, members, f.params.foldedInto);
    }),
  ];
}
