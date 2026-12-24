/**
 * The text lines check-duplicate-implementations prints for run-delta's duplication counts. Formatting only: which groups
 * survive, which fail and the summary line itself are run-delta's (`duplicationSummaryLine`, `failingSurvivors`).
 */

/** One surviving group: `  [<lineage|grew>] <match> <name> — <members>`. */
export const survivorLine = (s) => `  [${s.grew ? 'grew' : s.lineage}] ${s.match}${s.name ? ` ${s.name}` : ''} — ${s.members.join(', ')}`;

/**
 * One platform alternative (a group of per-platform copies, reported apart from the survivors):
 * `  [platform-alternative] <name> — <members>`, plus ` (in <parent id>)` for one folded into its platform-alternative parent.
 */
export const alternativeLine = (a) =>
  `  [platform-alternative] ${a.name ?? a.match} — ${a.members.join(', ')}${a.foldedInto ? ` (in ${a.foldedInto})` : ''}`;

/** The lines under the summary: every survivor, then every platform alternative (when run-delta reports them). */
export function duplicationLines(duplication) {
  return [...duplication.survivors.map(survivorLine), ...(duplication.alternatives ?? []).map(alternativeLine)];
}

/**
 * The `--all` listing of the analyzer's after-side groups. A `platform-alternative` group names its platform
 * (`params.platform`) after the match.
 */
export function allGroupLines(findings) {
  return [
    `duplicate-implementations: all ${findings.length} duplicate group(s) in the working tree:`,
    ...findings.map((f) => {
      const members = f.evidence.map((e) => `${e.path}:${e.line ?? '?'}${e.note ? ` ${e.note}` : ''}`);
      const platform = f.params.match === 'platform-alternative' && f.params.platform ? ` [${f.params.platform}]` : '';
      return `  ${f.params.match}${platform}${f.params.name ? ` ${f.params.name}` : ''} — ${members.join(', ')}`;
    }),
  ];
}
