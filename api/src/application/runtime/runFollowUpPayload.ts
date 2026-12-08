/**
 * runFollowUpPayload — the one-shot blocks a re-run's payload carries: the user's follow-up
 * directive (a "Send" on a terminal run) and the build-failure remediation an auto-fix run is
 * dispatched with.
 */
import { payloadObject, readPayload, trimmedString } from './runPayloadReaders';
import { SERVER_STAMPED_KEYS } from './runServerStamps';

interface FollowUpContext { directive: string; priorExecutionId: number | null }

/**
 * Parse a follow-up directive off a re-run's payload. A "Send" on a TERMINAL run
 * starts a NEW execution carrying `{ followUp: { directive, priorExecutionId } }`;
 * prepareCloudRun surfaces the directive as the headline instruction so the new
 * run treats the user's message as the goal (on top of the task + evolved PRD).
 */
export function parseFollowUp(payload: string | undefined): FollowUpContext | null {
  return readPayload(payload, (p) => {
    const f = p.followUp as { directive?: unknown; priorExecutionId?: unknown } | undefined;
    const directive = trimmedString(f?.directive);
    if (!directive) return null;
    const prior = typeof f?.priorExecutionId === 'number' && Number.isFinite(f.priorExecutionId) ? f.priorExecutionId : null;
    return { directive, priorExecutionId: prior };
  }, null);
}

/**
 * Build the payload for a follow-up run started from a terminal run's "Send": keep
 * the prior run's agent/model/repo pin so the re-run executes AS the same agent,
 * drop any stale one-shot blocks (a prior remediation/follow-up), and attach the
 * new directive. The directive becomes the headline instruction in prepareCloudRun.
 */
export function buildFollowUpPayload(priorPayload: string | null | undefined, followUp: { directive: string; priorExecutionId: number }): string {
  const obj = payloadObject(priorPayload);
  delete obj.remediation; // a re-run is not the prior run's auto-fix attempt
  delete obj.policyGates; // the prior run's snapshot of policy: `submit` re-resolves the CURRENT tenant gates for the new run
  for (const key of SERVER_STAMPED_KEYS) delete obj[key]; // where the PRIOR run landed; dispatch stamps this run's own
  obj.followUp = { directive: followUp.directive, priorExecutionId: followUp.priorExecutionId };
  return JSON.stringify(obj);
}

interface RemediationContext { attempt: number; maxAttempts: number; buildError: string; runUrl: string | null; phase: 'pre_merge' | 'post_merge' }

/** Parse a build-failure remediation block off an auto-fix run's payload. `phase`
 *  distinguishes a PR-branch (pre-merge) failure from a deploy-branch (post-merge)
 *  one; absent/garbage → 'post_merge' for back-compat with older payloads. */
export function parseRemediation(payload: string | undefined): RemediationContext | null {
  return readPayload(payload, (p) => {
    const r = p.remediation as Record<string, unknown> | undefined;
    if (!r || r.kind !== 'build_failure' || typeof r.buildError !== 'string') return null;
    return {
      attempt: typeof r.attempt === 'number' ? r.attempt : 1,
      maxAttempts: typeof r.maxAttempts === 'number' ? r.maxAttempts : 2,
      buildError: r.buildError,
      runUrl: typeof r.runUrl === 'string' ? r.runUrl : null,
      phase: r.phase === 'pre_merge' ? 'pre_merge' : 'post_merge',
    };
  }, null);
}
