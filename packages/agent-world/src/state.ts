/**
 * The Agent World's one reducer: the world's live state, folded from ONE stream that carries two vocabularies, a
 * workforce's `WorkforceEvent`s (`@builderforce/agent-workforce`) and Protocol v1 events (`protocol.ts`: chat agents, ACP
 * agents, sub-agents, approvals). The office, the dashboard and the inspector all draw this one state; none of them
 * invents activity. A workforce event is mapped onto the protocol by `mapWorkforce.ts` and folded by `reduceAgents.ts`, so
 * a chat agent and a workforce agent are one kind of thing in the state. Because it is a fold over plain JSON events, a
 * view can be driven by a workforce in the same page (the launcher), by a replayed checkpoint, or by a stream from a
 * cloud runtime or the VS Code host's hub, and show the same thing.
 *
 * What stays here: the order guard, and the facts only a workforce has (it started and stopped, the sources it read,
 * the simulated actions it recorded, its knowledge, a budget stop). Pure: no DOM, no I/O.
 */
import type { WorkforceEvent } from "@builderforce/agent-workforce";
import { isProtocolEvent, type ProtocolEvent } from "./protocol.js";
import { mapWorkforceEvent } from "./mapWorkforce.js";
import { foldProtocol } from "./reduceAgents.js";
import { withAsks } from "./reduceAsks.js";
import type { AgentRunState } from "./runState.js";
import { createStreamTracker, streamOf } from "./stream.js";
import { FEED_TYPES, WORLD_LIMITS, initialWorld, inScope, tail, withAgent, type WorldScope, type WorldSource, type WorldState } from "./worldModel.js";

// The model lives in `worldModel.ts`; these re-exports keep the names this module has always answered to.
export { FEED_TYPES, WORLD_LIMITS, initialWorld, inScope } from "./worldModel.js";
export type { WorldAgent, WorldApproval, WorldAsk, WorldDepartment, WorldFileChange, WorldMessage, WorldSaid, WorldScope, WorldSource, WorldState } from "./worldModel.js";

/** What the one reducer folds: a workforce's event, or a Protocol v1 event. */
export type WorldEvent = WorkforceEvent | ProtocolEvent;

function withSource(state: WorldState, id: string, change: (source: WorldSource) => WorldSource): WorldState {
  const known = state.sources.some((source) => source.id === id);
  const sources = known ? state.sources : [...state.sources, { id, items: 0, reads: 0, fixture: false }];
  return { ...state, sources: sources.map((source) => (source.id === id ? change(source) : source)) };
}

/** The facts only a workforce has: not part of the protocol, folded here. */
function reduceWorkforceOnly(state: WorldState, event: WorkforceEvent): WorldState {
  switch (event.type) {
    case "workforce.started":
      return { ...state, name: event.name, autonomy: event.autonomy, running: true };
    case "workforce.stopped":
      return { ...withAsks(state, []), running: false, stoppedReason: event.reason, agents: state.agents.map((agent) => ({ ...agent, state: "idle" as const, task: undefined })) };
    case "runtime.recovered":
      return { ...state, running: true };
    case "action.recorded":
      if (event.duplicate) return state;
      state = { ...state, actions: state.actions + 1 };
      return withAgent(state, event.agentId, (agent) => ({ ...agent, actions: agent.actions + 1 }));
    case "source.read":
      state = withSource(state, event.sourceId, (source) => ({ id: source.id, items: source.items + event.fresh, reads: source.reads + 1, fixture: source.fixture || event.fixture }));
      return event.fixture ? { ...state, fixture: true } : state;
    case "source.failed":
      return withSource(state, event.sourceId, (source) => ({ ...source, reads: source.reads + 1, failed: event.reason }));
    case "knowledge.updated":
      return { ...state, knowledge: state.knowledge + 1 };
    case "budget.threshold.reached":
      // The header is the day's running total: a month stop keeps it as the last `budget.updated` set it (its figures are the month's).
      return event.cap === "month"
        ? { ...state, budgetReached: true, budgetEstimated: event.estimated === true, budgetCap: "month" }
        : { ...state, spentMc: event.spentMc, capMc: event.capMc, budgetReached: true, budgetEstimated: event.estimated === true, budgetCap: "day" };
    default:
      return state;
  }
}

/**
 * Fold one event in. Change nothing for: an event at or before the last `seq` folded for its stream (a replay overlapping a
 * live stream) and a workforce event outside the `scope` (another workforce or session). Order is `(stream, seq)` only: `seq`
 * is monotonic per log, and a wall clock that steps back (a sleeping laptop, NTP) must never make an agent's newer event stale.
 */
export function reduceWorld(previous: WorldState, event: WorldEvent, scope?: WorldScope): WorldState {
  const protocol = isProtocolEvent(event);
  const stream = protocol ? (event.stream ?? "") : streamOf(event as WorkforceEvent);
  if (event.seq <= (previous.streams[stream] ?? 0)) return previous;
  if (!protocol && !inScope(event as WorkforceEvent, scope)) return previous;
  const state: WorldState = {
    ...previous,
    seq: event.seq,
    streams: { ...previous.streams, [stream]: event.seq },
    ...(!protocol && FEED_TYPES.has((event as WorkforceEvent).type) ? { feed: tail([...previous.feed, event as WorkforceEvent], WORLD_LIMITS.feed) } : {}),
  };
  const stamp = { seq: event.seq, ts: event.ts };
  if (protocol) return foldProtocol(state, event, stamp);
  const workforce = event as WorkforceEvent;
  return mapWorkforceEvent(workforce).reduce((next, body) => foldProtocol(next, body, stamp), reduceWorkforceOnly(state, workforce));
}

/** The tallies a status line shows. */
export function worldCounts(state: Pick<WorldState, "agents">): Record<AgentRunState, number> & { working: number } {
  const counts = { idle: 0, thinking: 0, executing: 0, waiting: 0, failed: 0, recovering: 0, working: 0 };
  for (const agent of state.agents) {
    counts[agent.state] += 1;
    if (agent.state === "thinking" || agent.state === "executing" || agent.state === "recovering") counts.working += 1;
  }
  return counts;
}

/** Where a view reads the stream: a workforce, a replay, or a remote runtime's relay. */
export interface WorldEventSource {
  history(): readonly WorkforceEvent[];
  subscribe(listener: (event: WorkforceEvent) => void): () => void;
  /** Told when the source's history was replaced without a notice per event (a checkpoint restored): the store folds it again. */
  onRestore?(listener: () => void): () => void;
}

/** The state, kept current with a source: its history first, then every new event. */
export function createWorldStore(source: WorldEventSource, org?: Parameters<typeof initialWorld>[0], scope?: WorldScope) {
  const fold = (events: readonly WorkforceEvent[]): WorldState => events.reduce((world, event) => reduceWorld(world, event, scope), initialWorld(org));
  const tracker = createStreamTracker();
  tracker.seed(source.history());
  let state = fold(source.history());
  const listeners = new Set<(state: WorldState) => void>();
  const publish = (next: WorldState) => {
    if (next === state) return;
    state = next;
    for (const listener of [...listeners]) listener(state);
  };
  const off = source.subscribe((event) => {
    // Not redundant with `reduceWorld`'s own check: a foreign event must not reach the tracker, whose per-stream seqs it would corrupt.
    if (!inScope(event, scope)) return;
    // The tracker says whether the stream skipped numbers (or still has a hole the history may have filled): fold the history
    // again rather than draw a world that skipped them. It includes the live event when the history lags its own stream.
    const plan = tracker.observe(event, () => source.history());
    publish(plan.rebuild ? fold(plan.events) : reduceWorld(state, event, scope));
  });
  const offRestore = source.onRestore?.(() => {
    const history = source.history();
    tracker.seed(history);
    publish(fold(history));
  });
  return {
    get: (): WorldState => state,
    subscribe(listener: (state: WorldState) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => {
      off();
      offRestore?.();
      listeners.clear();
    },
  };
}

export type WorldStore = ReturnType<typeof createWorldStore>;
