/**
 * A CANVAS CALL MADE INSIDE A RUN — checked against the run, then recorded in it.
 *
 * A call that names a run is served only while that run is running, for the agent it was started for, by the person who started
 * it: a cancelled run stops changing the board at once, whatever its runtime is still doing. What the call did is written down
 * by the server, which is what makes it evidence rather than a claim.
 */
import { canvasAgentToolOf } from '@builderforce/creation-canvas-contract';
import type { Db } from '../../../../infrastructure/database/connection';
import type { Env } from '../../../../env';
import { createSessionAgentRunStore } from '../../../../infrastructure/repositories/SessionAgentRunRepository';
import { refusedRoomsIn } from '../../../creation/storedRoomGuard';
import { runAgentCanvasTool, type AgentCanvasToolRunResult, type RunAgentCanvasToolInput } from '../../runAgentCanvasTool';
import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import { canonicalAgentRef } from '../builtinAgentSpelling';
import { agentRefsOf } from '../sessionAgentIdentity';
import { RUN_STEPS_MAX, boundedStep } from './sessionAgentRunModel';
import type { SessionAgentRunStore } from './sessionAgentRunPorts';

const OVER: AgentCanvasToolRunResult = {
  status: 'refused', code: 'run_not_active',
  reason: 'This run is over or is not yours, so its canvas calls are no longer served. Nothing changed. Stop working.',
};

const FULL: AgentCanvasToolRunResult = {
  status: 'refused', code: 'run_full',
  reason: 'This run has recorded as many steps as it can hold, so it may not change the board any more. Nothing changed. Finish the run; a person can start another.',
};

/** Report what could not be written about a call that is already done: its outcome stands. */
const reportUnrecorded = (runId: number, operation: string) => (error: unknown): void =>
  reportCaughtError(error, { source: 'application/canvas/agents/runs/canvasToolInRun.ts', operation, context: { runId } });

/** Write one canvas call into its run. Never rejects: the call has happened, so a failure to record it is reported. */
export async function recordCanvasStep(
  db: Db, tenantId: number, runId: number, call: Pick<RunAgentCanvasToolInput, 'tool' | 'args'>, outcome: AgentCanvasToolRunResult,
  store: SessionAgentRunStore = createSessionAgentRunStore(db), now: Date = new Date(),
): Promise<void> {
  await addCanvasStep(store, { tenantId, runId, call, outcome, now }).catch(reportUnrecorded(runId, 'recordCanvasStep'));
}

/** One canvas call, what came of it, and the run it was made in. */
interface CanvasStep {
  tenantId: number;
  runId: number;
  call: Pick<RunAgentCanvasToolInput, 'tool' | 'args'>;
  outcome: AgentCanvasToolRunResult;
  now: Date;
}

async function addCanvasStep(store: SessionAgentRunStore, { tenantId, runId, call, outcome, now }: CanvasStep): Promise<void> {
  if (await store.countSteps(tenantId, runId) >= RUN_STEPS_MAX) {
    // An approved change is not checked against the run first, so it can land with no room left for its step.
    if (outcome.status === 'ok' && outcome.written) throw new Error(`run_full: \`${call.tool}\` changed the board and its step was not recorded`);
    return;
  }
  // The tool can turn a call down after it was allowed (a missing field, no such object), and the board can keep a room's stored
  // design: that is a call that did not work.
  const error = outcome.status === 'ok' ? refusedRoomsIn(outcome.result)[0]?.error ?? (outcome.result.ok === false ? String(outcome.result.error ?? '') : null) : null;
  const ok = outcome.status === 'ok' && error === null;
  await store.addSteps(tenantId, runId, [{
    ok,
    input: boundedStep({
      eventId: `canvas:${crypto.randomUUID()}`, type: 'canvas', tool: call.tool, title: call.tool,
      detail: outcome.status === 'refused' ? outcome.reason : error ?? JSON.stringify(call.args),
      objectIds: outcome.status === 'ok' ? outcome.changedIds ?? [] : [],
      wrote: ok && outcome.status === 'ok' && outcome.written && outcome.result.pending !== true,
    }),
  }], now);
}

export async function runCanvasToolInRun(
  db: Db, env: Env, input: RunAgentCanvasToolInput,
  store: SessionAgentRunStore = createSessionAgentRunStore(db),
): Promise<AgentCanvasToolRunResult> {
  const runId = input.agent?.runId;
  if (!input.agent || runId === undefined) return runAgentCanvasTool(db, env, input);

  const run = await store.find(input.tenantId, runId);
  const canonical = (ref: string) => canonicalAgentRef(input.tenantId, ref);
  const mine = run?.status === 'running'
    && run.input.startedBy === input.userId
    && run.input.sessionId === input.sessionId.toLowerCase()
    && agentRefsOf(input.agent.id).map(canonical).includes(canonical(run.input.agentRef));
  if (!mine) return OVER;

  // A change is made only while it can also be recorded.
  if (canvasAgentToolOf(input.tool)?.mutates && await store.countSteps(input.tenantId, runId) >= RUN_STEPS_MAX) return FULL;

  const outcome = await runAgentCanvasTool(db, env, input);
  const at = new Date();
  await recordCanvasStep(db, input.tenantId, runId, input, outcome, store, at);
  await store.touch(input.tenantId, runId, at).catch(reportUnrecorded(runId, 'touch'));
  return outcome;
}
