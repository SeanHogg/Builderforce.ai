import type { AgentRunState } from "./activityModel.js";
export type { AgentRunState } from "./activityModel.js";
import type { RunEvent } from "@builderforce/agent-run";

/**
 * WHAT AN AGENT IS DOING — one of six states, read off its run, never off an animation. The ONE table every view of an
 * agent reads: the Agent World (launcher page and Canvas) and the Canvas room's stations
 * (`frontend/src/lib/canvas/agentRunState.ts` re-exports it). Its own entry (`@builderforce/agent-world/run-state`)
 * imports nothing but agent-run's types, so a consumer of the table compiles nothing else.
 *
 * The vocabulary is W12's `AgentRunState` (webcontainers core `agents/contract.ts`), restated here once.
 *
 * ── THE MAPPING (one table, {@link EVENT_STATE}) ─────────────────────────────────
 * A run's typed trace is folded left to right; the LAST event the table names decides:
 *  • `run.started`, `turn.started`, `model.*`, `steer.applied`, `turn.finished`  → thinking
 *    (a model call is open, or the next one is about to be);
 *  • `tool.dispatched`                                                         → executing;
 *  • `finish.blocked`, `policy.blocked`                                        → waiting
 *    (the run cannot go on until someone signs off or changes the rules);
 *  • `run.recovered`, `stall.recovered`                                        → recovering
 *    (a resumed run picking up, or a stalled turn sent back);
 *  • `run.finished` by outcome: `failed` → failed, `paused` → waiting,
 *    `finished` / `yielded` → idle;
 *  • no events at all                                                          → idle.
 * Every other event (context, budget, routing notes) says nothing about the state and leaves it where it was.
 *
 * Pure: no DOM, no I/O.
 */
/** Every state, in the order a legend lists them. */
export const AGENT_RUN_STATES: readonly AgentRunState[] = ["idle", "thinking", "executing", "waiting", "failed", "recovering"];

/** States a view shows as needing someone's attention. */
export const ATTENTION_STATES: ReadonlySet<AgentRunState> = new Set<AgentRunState>(["waiting", "failed"]);

/** What the table reads of an event: its kind and, for `run.finished`, its outcome. A `RunEvent` is one. */
export interface StateEvent {
  kind: string;
  outcome?: string;
}

type RunOutcomeKind = Extract<RunEvent, { kind: "run.finished" }>["outcome"];

const OUTCOME_STATE: Readonly<Record<RunOutcomeKind, AgentRunState>> = {
  finished: "idle",
  yielded: "idle",
  paused: "waiting",
  failed: "failed",
};

/** The one table: what each state-bearing event says the agent is doing. Keyed by `RunEvent` kinds, so a renamed kind fails to compile. */
const EVENT_STATE: Readonly<Partial<Record<RunEvent["kind"], AgentRunState | ((event: StateEvent) => AgentRunState)>>> = {
  "run.started": "thinking",
  "turn.started": "thinking",
  "model.completed": "thinking",
  "model.cascade": "thinking",
  "model.coder_reask": "thinking",
  "steer.applied": "thinking",
  "turn.finished": "thinking",
  "tool.dispatched": "executing",
  "finish.blocked": "waiting",
  "policy.blocked": "waiting",
  "run.recovered": "recovering",
  "stall.recovered": "recovering",
  "run.finished": (event) => OUTCOME_STATE[event.outcome as RunOutcomeKind] ?? "idle",
};

/** Whether the table names this event: a state-bearing event decides the state, any other leaves it where it was. */
export function isStateEvent(event: StateEvent): boolean {
  return EVENT_STATE[event.kind as RunEvent["kind"]] !== undefined;
}

/** The agent's state after one more event. */
export function agentStateAfter(state: AgentRunState, event: StateEvent): AgentRunState {
  const mapped = EVENT_STATE[event.kind as RunEvent["kind"]];
  if (mapped === undefined) return state;
  return typeof mapped === "function" ? mapped(event) : mapped;
}

/** The agent's state after `events`, in order. */
export function agentStateFromEvents<E extends StateEvent>(events: readonly E[]): AgentRunState {
  return events.reduce<AgentRunState>(agentStateAfter, "idle");
}
