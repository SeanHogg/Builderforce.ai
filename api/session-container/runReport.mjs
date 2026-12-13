/**
 * The container's one report helper that is the container's own: which objects a wake was for (WC-G023). What a finished
 * workforce reports (`workforceRunReport`) and how due work is folded into it (`foldDueWork`) are agent-workforce's
 * (`packages/agent-workforce/src/runReport.ts`), shared with the board's scheduled Play — the plugin imports them there.
 */

/** Say which objects' own schedules this wake was for (WC-G023), when it was for some. */
export function withRunScope(report, config) {
  const due = Array.isArray(config?.dueObjectIds) ? config.dueObjectIds.length : 0;
  if (due === 0) return report;
  const scope = config?.sessionDue === false ? 'a wake for' : 'the session run, with';
  return { ...report, detail: `${report.detail} (${scope} ${due} object${due === 1 ? '' : 's'} on their own schedule)` };
}
