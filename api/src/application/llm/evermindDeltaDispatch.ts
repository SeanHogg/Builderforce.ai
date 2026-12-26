/**
 * Dispatch a PRE-DIFFED weight delta to a project's coordinator (the single writer).
 *
 * The transport half of the delta door; the contract (shape, size cap) is the engine's
 * `parseDeltaLearnPayload`, and the admission rule is {@link ./evermindDeltaLearn}. Kept out of `projectEvermind.ts` so
 * that file does not grow a second producer entry point — it already owns the text
 * door ({@link dispatchProjectEvermindLearnText}).
 *
 * Returns the coordinator's answer verbatim (status + body) so the gateway can hand a
 * producer exactly what it branches on: 200 queued, 409 + `headVersion` (stale base —
 * rebase), 409 unseeded, 423 frozen, 413 too large. No-op (503) when the coordinator
 * binding is unset.
 */
import type { Env } from '../../env';
import type { LearnDispatchResult } from './projectEvermind';
import { dispatchCoordinator } from './projectEvermind/coordinator';
import type { DeltaLearnPayload } from '@seanhogg/builderforce-memory-engine';

export async function dispatchProjectEvermindLearn(
  env: Env,
  tenantId: number,
  projectId: number,
  request: DeltaLearnPayload,
): Promise<LearnDispatchResult> {
  return dispatchCoordinator(env, tenantId, projectId, '/learn', {
    tenantId,
    projectId,
    diff: request.diff,
    baseVersion: request.baseVersion,
    ...(request.weight !== undefined ? { weight: request.weight } : {}),
    ...(request.label ? { label: request.label } : {}),
  });
}
