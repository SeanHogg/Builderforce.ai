/**
 * WILL THIS RUN DRAW CONTAINER MINUTES, AND MAY IT? — the one pair of questions both the dispatch
 * choke point (so the person sees the plan-limit wall at once) and the durable runner's prep tick
 * (the backstop, once the run is live) ask, so the two cannot disagree.
 *
 *   • {@link needsContainerShell} — the run needs a shell ({@link shellNeedsOf}), a container is
 *     bound, and the run is not an Actions run (that has its own runner).
 *   • {@link containerShellRefusal} — the container-minutes gate's verdict for such a run. A lookup
 *     that throws admits the run (the gate bounds spend, it is not a second point of failure) and
 *     is reported.
 */
import type { PlanLimitRefusalInput } from '@builderforce/spend-contract';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { containerMinutesGate } from '../../credits/containerMinutesGate';
import { shellNeedsOf } from './runNeedsShell';

/** What a refused shell run is told — the one sentence the dispatch refusal and the runner's refusal share. */
export const SHELL_MINUTES_EXHAUSTED_MESSAGE =
  'This run needs a shell, but the workspace has used its container minutes and has no credits to cover more. Upgrade or buy credits to run it.';

export interface ContainerShellFacts {
  /** Where the run executes: an Actions run never draws a container. */
  executor: 'durable' | 'github_actions';
  /** The AGENT_CONTAINER binding exists. */
  containerBound: boolean;
  /** The ticket and dispatch payload; all three undefined = a caller that cannot say what the run is for. */
  title?: string | null;
  description?: string | null;
  payload?: string | null;
}

/**
 * Whether this run gets a container. A caller that cannot say what the run is for (no ticket text, no
 * payload) keeps the previous behaviour and gets the sandbox; a real run is decided by {@link shellNeedsOf}.
 */
export function needsContainerShell(facts: ContainerShellFacts): boolean {
  if (facts.executor === 'github_actions' || !facts.containerBound) return false;
  const planKnown = facts.title !== undefined || facts.description !== undefined || facts.payload !== undefined;
  return !planKnown || shellNeedsOf(facts).length > 0;
}

/** The refusal for a run that needs a container, or null (allowed, or the lookup failed). */
export async function containerShellRefusal(
  db: Db, env: Env, run: { tenantId: number; executionId?: number },
): Promise<PlanLimitRefusalInput | null> {
  try {
    return await containerMinutesGate.check(db, env, run.tenantId);
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/runtime/sandbox/containerShellGate.ts', operation: 'containerMinutesGate',
      context: { executionId: run.executionId, tenantId: run.tenantId },
    });
    return null;
  }
}
