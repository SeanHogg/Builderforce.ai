import { describe, expect, it } from 'vitest';
import { DEFAULT_SHIP_POLICY, shipPolicyOf } from '@builderforce/agent-tools/run-guards';
import type { BrainRunContext } from '../runStore/brainRunContext';
import { makeCell } from '../runStore/runCell';
import { PendingCalls } from '../runStore/pendingCalls';
import { brainDeliveryLedger } from './brainDelivery';
import { FINISH_SKIPS_GATES_LABEL } from './finishSkipsGates';
import type { LastTurn } from './brainTurn';

// VS Code chat #128305: the run was FINISHING (its final turn offered no tools) and wrote a complete report, but the ship gate sent it
// back "verify, self-review, then git_commit" with zero tools on offer — the model repeated itself into a provider doom-loop.

const IDE = ['edit_file', 'run_command', 'git_status', 'git_diff', 'git_commit', 'git_push'];
const REPORT = 'Final report: src/a.ts changed; the commit is still open.';

/** A run that changed code and has not shipped it: the ship gate holds for any prose answer. */
function changedRun(): BrainRunContext {
  const c = makeCell();
  c.codeChanged = true;
  c.touchedFiles = ['src/a.ts'];
  c.trace = [{ ts: '', category: 'tool', label: 'edit_file', args: { path: 'src/a.ts' } }];
  return {
    c,
    req: { runTool: async () => ({ data: null }) },
    canAskUser: false,
    catalogToolNames: IDE,
    userRequest: 'fix the deep link',
    priorReply: null,
    publishHold: null,
    shipPolicy: DEFAULT_SHIP_POLICY,
    shipRecoveryUsed: false,
    reviewRecoveryUsed: false,
    delegationRecoveryUsed: false,
    restateRecoveryUsed: false,
    pendingNarrationRecoveryUsed: false,
    finishSkipNoted: false,
    stopHookRounds: 0,
    pending: new PendingCalls(),
    route: { input: { request: '' }, pipeline: null, start: { startPhase: 'plan' }, skipsVerify: false },
  } as unknown as BrainRunContext;
}

const skipSteps = (run: BrainRunContext) => run.c.trace.filter((s) => s.label === FINISH_SKIPS_GATES_LABEL);

describe('regression: chat #128305 — a finishing run is never sent back by a delivery gate', () => {
  it('control: a run that is not finishing owes the ship gate, and re-stating it marks the answer as sent back', async () => {
    const run = changedRun();
    const last: LastTurn = { step: 21 };
    const rungs = await brainDeliveryLedger(run, last).rungs({ content: REPORT });
    const ship = rungs.find((r) => r.id === 'brain.ship');
    expect(ship?.applies).toBe(true);
    ship?.onRestate?.(1);
    expect(last.sentBackAnswer).toEqual({ step: 21 });
    expect(skipSteps(run)).toEqual([]);
  });

  it('regression: the ledger leaves ONE trace step naming the gates a finishing run skipped, however often the agent reports it', async () => {
    // Whether a run is FINISHING is the agent's (`PolicyContext.finishing`, packages/agent-run policy/guards/forced, covered by its finishingKernel test):
    // it asks no rung of such a run and calls `finalAccepted`. The Brain's part is the trace step, written once.
    const run = changedRun();
    const last: LastTurn = { step: 21 };
    const ledger = brainDeliveryLedger(run, last);
    await ledger.finalAccepted?.({ step: 21, content: REPORT });
    await ledger.finalAccepted?.({ step: 21, content: REPORT });
    const steps = skipSteps(run);
    expect(steps).toHaveLength(1);
    expect(steps[0]!.args).toMatchObject({ step: 21, gates: ['brain.ship'], files: ['src/a.ts'] });
    expect(last.sentBackAnswer).toBeUndefined();
  });

  it('regression: the FINAL no-tools turn (which the ladder never judges) leaves the step through `finalAccepted`', async () => {
    const run = changedRun();
    const ledger = brainDeliveryLedger(run, { step: 21 });
    await ledger.finalAccepted?.({ step: 21, content: REPORT });
    expect(skipSteps(run)).toHaveLength(1);
    expect(skipSteps(run)[0]!.args).toMatchObject({ step: 21, gates: ['brain.ship'] });
  });

  it('a workspace stop hook that would have held the run is named among the skipped gates', async () => {
    const run = changedRun();
    (run.req as { onStop?: unknown }).onStop = async () => 'Update the README.';
    await brainDeliveryLedger(run, { step: 21 }).finalAccepted?.({ step: 21, content: REPORT });
    expect(skipSteps(run)[0]!.args).toMatchObject({ gates: ['brain.stop_hook', 'brain.ship'] });
  });

  it('regression: the finish path asks the stop hook as a PROBE (it only records the skipped gate, never acts on it)', async () => {
    const run = changedRun();
    const seen: Array<boolean | undefined> = [];
    (run.req as { onStop?: unknown }).onStop = async (input: { probe?: boolean }) => { seen.push(input.probe); return 'Update the README.'; };
    await brainDeliveryLedger(run, { step: 21 }).finalAccepted?.({ step: 21, content: REPORT });
    expect(seen).toEqual([true]);
  });

  it('a finishing run whose answer no gate would hold leaves no step', async () => {
    const run = changedRun();
    run.shipPolicy = shipPolicyOf('leave_uncommitted', 'project_settings');
    await brainDeliveryLedger(run, { step: 3 }).finalAccepted?.({ step: 3, content: REPORT });
    expect(skipSteps(run)).toEqual([]);
  });
});
