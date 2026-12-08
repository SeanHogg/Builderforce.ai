import type { RunEvent } from '@builderforce/agent-run';
import type { BrainRunActivity, BrainRunSnapshot, BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import { agentStateFromEvents, type AgentRunState } from '@builderforce/agent-world/run-state';

/**
 * WHAT AN AGENT IN THE ROOM IS DOING — one of six states, read off its run, never off
 * an animation.
 *
 * The state vocabulary and THE MAPPING from a run's events to a state are the one table
 * `@builderforce/agent-world/run-state` holds: the Agent World (the launcher page and the
 * Canvas) and these stations read the same table, so an agent never shows two states.
 * This module adds what only the room has: reading the Brain's live run snapshot.
 *
 * ── FROM THE LIVE SNAPSHOT ───────────────────────────────────────────────────────
 * A mounted station reads `useRunSnapshot`, whose `trace` is the settled past and whose
 * `activity` is the step in flight. {@link agentStateFromSnapshot} folds the trace back
 * into the events it records ({@link traceRunEvents}) and lets the in-flight step,
 * when there is one, speak for the present ({@link ACTIVITY_STATE}).
 *
 * Pure: no React, no I/O.
 */
export { AGENT_RUN_STATES, ATTENTION_STATES, agentStateFromEvents, isStateEvent, type AgentRunState } from '@builderforce/agent-world/run-state';

/** The in-flight step's state, while one is open. */
const ACTIVITY_STATE: Readonly<Record<BrainRunActivity['phase'], AgentRunState>> = {
  starting: 'thinking',
  thinking: 'thinking',
  writing: 'thinking',
  composing: 'thinking',
  finishing: 'thinking',
  tool: 'executing',
  awaiting: 'waiting',
};

/** Every category a settled trace step has — the history's labels. A Record, so a new category fails to compile until it is listed. */
const TRACE_CATEGORY_SET: Readonly<Record<BrainTraceEvent['category'], true>> = {
  llm: true, tool: true, message: true, error: true, recall: true, learn: true, reconcile: true,
};
export const TRACE_CATEGORIES = Object.keys(TRACE_CATEGORY_SET) as ReadonlyArray<BrainTraceEvent['category']>;

/** The trace's category for each settled step that stands for a RunEvent. */
const TRACE_CATEGORY_EVENT: Readonly<Partial<Record<BrainTraceEvent['category'], (row: BrainTraceEvent) => RunEvent>>> = {
  llm: () => ({ kind: 'model.completed', step: 0 }),
  tool: (row) => ({ kind: 'tool.dispatched', step: 0, tool: row.label, ok: !row.isError }),
};

/** Trace rows the event sink labels with the RunEvent's own kind (`traceStepFor`). */
const TRACE_LABEL_EVENT: Readonly<Record<string, (row: BrainTraceEvent) => RunEvent>> = {
  'run.recovered': (row) => ({ kind: 'run.recovered', step: stepOf(row), fromStep: numberArg(row, 'fromStep') }),
  'steer.applied': (row) => ({ kind: 'steer.applied', step: stepOf(row) }),
};

function numberArg(row: BrainTraceEvent, key: string): number {
  const value = (row.args as Record<string, unknown> | undefined)?.[key];
  return typeof value === 'number' ? value : 0;
}

function stepOf(row: BrainTraceEvent): number {
  return numberArg(row, 'step');
}

/** The RunEvents a settled trace records, in order. Rows that stand for none are skipped. */
export function traceRunEvents(trace: readonly BrainTraceEvent[]): RunEvent[] {
  return trace.flatMap((row) => {
    const make = TRACE_LABEL_EVENT[row.label] ?? TRACE_CATEGORY_EVENT[row.category];
    return make ? [make(row)] : [];
  });
}

export type AgentRunSnapshot = Pick<BrainRunSnapshot, 'running' | 'error' | 'pendingConfirm' | 'activity' | 'trace'>;

/**
 * The agent's state from its live run snapshot. Precedence, highest first: a confirm
 * the run is held on (waiting); a recovery nothing has settled after yet (recovering);
 * the step in flight; and, once the run is over, failed when it ended on an error,
 * otherwise idle.
 */
export function agentStateFromSnapshot(snapshot: AgentRunSnapshot): AgentRunState {
  const settled = agentStateFromEvents(traceRunEvents(snapshot.trace));
  if (!snapshot.running) return snapshot.error || settled === 'failed' ? 'failed' : 'idle';
  if (snapshot.pendingConfirm) return 'waiting';
  if (settled === 'recovering') return 'recovering';
  return ACTIVITY_STATE[snapshot.activity?.phase ?? 'starting'];
}

/** The run-store key an agent's run lives under — one cell per agent per session. */
export function agentRunKey(sessionId: string, agentId: string): string {
  return `agent:${sessionId}:${agentId}`;
}
