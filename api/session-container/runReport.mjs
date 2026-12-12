/**
 * What a finished workforce run reports (the plugin sets it on `window.__BF_SCHEDULED_RUN__`). Pure, so the container's
 * tests pin it. Mirrors the board's report (`frontend/src/lib/workspace/scheduledPlay.ts` `workforceReport`): a failed
 * assignment fails the run; a workforce still waiting for a person to accept its grants is a blocked run. A grant review
 * is accepted only through the owner's pre-approval (`reviewUnattended`, agent-workforce `grantApproval.ts`) — never
 * on a person's behalf without one.
 */
export function workforceRunReport({ grants, assignments }) {
  if (grants === 'pending') return { status: 'failed', detail: 'the workforce waits for a person to accept its grants; nothing ran' };
  if (grants === 'declined') return { status: 'failed', detail: "the workforce's grants were declined; nothing ran" };
  if (grants === 'failed') return { status: 'failed', detail: 'the workforce could not start after its grants were accepted; nothing ran' };
  const list = Array.isArray(assignments) ? assignments : [];
  const failed = list.filter((entry) => entry?.status === 'failed').length;
  if (failed > 0) return { status: 'failed', detail: `${failed} of ${list.length} assignments failed` };
  return { status: 'succeeded', detail: `the workforce finished ${list.length} assignment${list.length === 1 ? '' : 's'}` };
}

/** Say which objects' own schedules this wake was for (WC-G023), when it was for some. */
export function withRunScope(report, config) {
  const due = Array.isArray(config?.dueObjectIds) ? config.dueObjectIds.length : 0;
  if (due === 0) return report;
  const scope = config?.sessionDue === false ? 'a wake for' : 'the session run, with';
  return { ...report, detail: `${report.detail} (${scope} ${due} object${due === 1 ? '' : 's'} on their own schedule)` };
}
