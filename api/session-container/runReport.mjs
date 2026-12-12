/**
 * What a finished workforce run reports (the plugin sets it on `window.__BF_SCHEDULED_RUN__`). Pure, so the container's
 * tests pin it. Mirrors the board's report (`frontend/src/lib/workspace/scheduledPlay.ts` `workforceReport`): a failed
 * assignment fails the run; a workforce still waiting for a person to accept its grants is a blocked run, never accepted
 * on a person's behalf.
 */
export function workforceRunReport({ grants, assignments }) {
  if (grants === 'pending') return { status: 'failed', detail: 'the workforce waits for a person to accept its grants; nothing ran' };
  const list = Array.isArray(assignments) ? assignments : [];
  const failed = list.filter((entry) => entry?.status === 'failed').length;
  if (failed > 0) return { status: 'failed', detail: `${failed} of ${list.length} assignments failed` };
  return { status: 'succeeded', detail: `the workforce finished ${list.length} assignment${list.length === 1 ? '' : 's'}` };
}
