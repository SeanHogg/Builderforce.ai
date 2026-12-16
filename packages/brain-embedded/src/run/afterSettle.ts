/**
 * The `afterSettle` port (PRD 51): a surface's own tail, called ONCE after the shared `settleBrainRun` with how the run ended. The
 * canvas stages or applies the turn's board proposals here; the VS Code panel and the web chat bind nothing and are unchanged.
 * The port never changes the run: a throw from it is traced as a failed step and swallowed, so a surface's bookkeeping can neither
 * mask the run's own error nor fail a run that settled.
 */

import type { RunOutcome } from '@builderforce/agent-run';
import { nowIso, pushTrace } from '../runStore/runCells';
import type { BrainRunContext } from '../runStore/brainRunContext';
import type { BrainRunSettled } from '../runStore/runTypes';

/** How a run ended, as the `afterSettle` port reads it. */
export function settledOf(outcome: RunOutcome, aborted: boolean, error?: unknown): BrainRunSettled {
  const answer = outcome.kind === 'finished' ? outcome.output : outcome.kind === 'paused' ? outcome.question : '';
  const kind = error !== undefined || outcome.kind === 'failed' ? (aborted ? 'stopped' : 'failed') : outcome.kind;
  return { kind, answer, aborted, ...(error !== undefined ? { error } : {}) };
}

/** Run `settle` (the shared settle), then hand the request's `afterSettle` port how it ended - whether `settle` threw or not. */
export async function settleThenPort(run: BrainRunContext, outcome: RunOutcome, settle: () => Promise<void>): Promise<void> {
  const port = run.req.afterSettle;
  let error: unknown;
  try {
    await settle();
  } catch (e) {
    error = e;
    throw e;
  } finally {
    if (port) {
      try {
        await port(settledOf(outcome, run.c.abort?.signal.aborted ?? false, error));
      } catch (e) {
        pushTrace(run.c, {
          ts: nowIso(), category: 'message', label: 'run.after_settle_failed', isError: true,
          result: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }
}
