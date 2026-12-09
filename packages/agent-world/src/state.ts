/**
 * The Agent World's model: a workforce's live state, folded from its event stream (`@builderforce/agent-workforce`
 * `WorkforceEvent`) and from nothing else. The office, the dashboard and the inspector all draw this one state; none of
 * them invents activity. Because it is a fold over plain JSON events, a view can be driven by a workforce in the same
 * page (the launcher), by a replayed checkpoint, or by a stream from a cloud runtime, and show the same thing.
 *
 * Pure: no DOM, no I/O. `reduceWorld` returns a new state and leaves the old one as it was.
 */
import type { WorkforceEvent, WorkforceOrg } from "@builderforce/agent-workforce";
import { usdToMillicents } from "@builderforce/spend-contract";
import { agentStateAfter, type AgentRunState } from "./runState.js";
import { createStreamTracker, streamOf } from "./stream.js";

export interface WorldAgent {
  id: string;
  role: string;
  department?: string;
  lead: boolean;
  executive: boolean;
  state: AgentRunState;
  /** The task it is working on, while it works. */
  task?: string;
  /** The tool its run called last. */
  tool?: string;
  /** What its last finished run answered. */
  output?: string;
  runs: number;
  tokens: number;
  spentMc: number;
  /** Simulated external actions it recorded. */
  actions: number;
}

export interface WorldDepartment {
  id: string;
  label: string;
  lead?: string;
}

export interface WorldMessage {
  seq: number;
  ts: number;
  from: string;
  to: string[];
  event: string;
  summary: string;
}

export interface WorldApproval {
  id: string;
  agentId: string;
  tool: string;
  summary: string;
  ts: number;
}

export interface WorldSource {
  id: string;
  /** Items kept from it so far (fresh ones only). */
  items: number;
  reads: number;
  fixture: boolean;
  /** Why its last read failed, until a read succeeds. */
  failed?: string;
}

export interface WorldState {
  name: string;
  autonomy: string;
  running: boolean;
  stoppedReason?: string;
  agents: WorldAgent[];
  departments: WorldDepartment[];
  /** The most recent messages on the bus, oldest first. */
  messages: WorldMessage[];
  /** Approvals waiting for a person, oldest first. */
  approvals: WorldApproval[];
  sources: WorldSource[];
  knowledge: number;
  actions: number;
  spentMc: number;
  capMc?: number;
  budgetReached: boolean;
  /** The budget stop counted an unpriced turn at an estimate (`budget.threshold.reached.estimated`). */
  budgetEstimated: boolean;
  /** Which cap the budget stop was (`budget.threshold.reached.cap`; the day's unless it says the month's). */
  budgetCap: "day" | "month";
  /** The running total counts a turn that had no known price (`budget.updated.estimated`): it is an estimate, not a measured spend. */
  spentEstimated: boolean;
  /** Whether any data the workforce read is a fixture: the view says so wherever it shows it. */
  fixture: boolean;
  /** The events a feed lists, newest last. */
  feed: WorkforceEvent[];
  /** The last event folded in. */
  seq: number;
  /** The last `seq` folded in per stream (`workforceId`, "" when unstamped): events are ordered by `(stream, seq)`, never by wall-clock `ts`. */
  streams: Record<string, number>;
}

/**
 * Which stream a store belongs to. Every workforce stamps `workforceId` (and `sessionId`, when its host has one) on each
 * event it emits (agent-workforce's event log), so an event that names another workforce or session is somebody else's
 * (another tenant's run, an earlier session) and changes nothing. An event that names none (an older checkpoint, a relay
 * that does not stamp) is trusted; `strict` (a remote stream) additionally drops it.
 */
export interface WorldScope {
  workforceId?: string;
  sessionId?: string;
  strict?: boolean;
}

/** Whether the event belongs to the scope's workforce and session. */
export function inScope(event: WorkforceEvent, scope: WorldScope | undefined): boolean {
  if (!scope) return true;
  const { workforceId, sessionId } = event;
  for (const [wanted, got] of [[scope.workforceId, workforceId], [scope.sessionId, sessionId]] as const) {
    if (wanted === undefined) continue;
    if (got === undefined ? scope.strict === true : got !== wanted) return false;
  }
  return true;
}

/** How much history the state keeps for its lists. */
export const WORLD_LIMITS = { messages: 12, feed: 60 } as const;

/** The event types an activity feed lists: what happened between agents, people and the outside, not every kernel step. */
export const FEED_TYPES: ReadonlySet<WorkforceEvent["type"]> = new Set<WorkforceEvent["type"]>([
  "workforce.started",
  "workforce.stopped",
  "task.assigned",
  "run.settled",
  "message.sent",
  "approval.requested",
  "approval.resolved",
  "action.recorded",
  "source.read",
  "source.failed",
  "knowledge.updated",
  "budget.threshold.reached",
  "runtime.recovered",
]);

const tail = <T>(list: readonly T[], limit: number): T[] => (list.length > limit ? list.slice(list.length - limit) : [...list]);

function newAgent(id: string, role: string, department?: string): WorldAgent {
  return { id, role, ...(department ? { department } : {}), lead: false, executive: false, state: "idle", runs: 0, tokens: 0, spentMc: 0, actions: 0 };
}

/** The world before anything ran. Given the organisation, it starts with every agent at its desk; without it, the stream builds it. */
export function initialWorld(org?: Pick<WorkforceOrg, "name" | "autonomy" | "agents" | "departments" | "budget">): WorldState {
  return {
    name: org?.name ?? "",
    autonomy: org?.autonomy ?? "supervised",
    running: false,
    agents: (org?.agents ?? []).map((agent) => ({ ...newAgent(agent.id, agent.role, agent.department), lead: agent.lead, executive: agent.executive })),
    departments: (org?.departments ?? []).map((department) => ({ id: department.id, label: department.label, ...(department.lead ? { lead: department.lead } : {}) })),
    messages: [],
    approvals: [],
    sources: [],
    knowledge: 0,
    actions: 0,
    spentMc: 0,
    ...(org?.budget.usdPerDay !== undefined ? { capMc: usdToMillicents(org.budget.usdPerDay) } : {}),
    budgetReached: false,
    budgetEstimated: false,
    budgetCap: "day",
    spentEstimated: false,
    fixture: false,
    feed: [],
    seq: 0,
    streams: {},
  };
}

/** Does this update show the bucket of the cap that stopped the workforce back under its cap? (The day's header figures, or the month's.) */
function underStoppedCap(cap: "day" | "month", event: Extract<WorkforceEvent, { type: "budget.updated" }>): boolean {
  return cap === "month"
    ? event.monthCapMc !== undefined && (event.monthSpentMc ?? 0) < event.monthCapMc
    : event.capMc !== undefined && event.spentMc < event.capMc;
}

function withAgent(state: WorldState, id: string, change: (agent: WorldAgent) => WorldAgent): WorldState {
  if (!state.agents.some((agent) => agent.id === id)) return state;
  return { ...state, agents: state.agents.map((agent) => (agent.id === id ? change(agent) : agent)) };
}

function withSource(state: WorldState, id: string, change: (source: WorldSource) => WorldSource): WorldState {
  const known = state.sources.some((source) => source.id === id);
  const sources = known ? state.sources : [...state.sources, { id, items: 0, reads: 0, fixture: false }];
  return { ...state, sources: sources.map((source) => (source.id === id ? change(source) : source)) };
}

/**
 * Fold one event in. Change nothing for: an event at or before the last `seq` folded for its stream (a replay overlapping a
 * live stream) and an event outside the `scope` (another workforce or session). Order is `(stream, seq)` only: `seq` is
 * monotonic per log, and a wall clock that steps back (a sleeping laptop, NTP) must never make an agent's newer event stale.
 */
export function reduceWorld(previous: WorldState, event: WorkforceEvent, scope?: WorldScope): WorldState {
  const stream = streamOf(event);
  if (event.seq <= (previous.streams[stream] ?? 0)) return previous;
  if (!inScope(event, scope)) return previous;
  let state: WorldState = {
    ...previous,
    seq: event.seq,
    streams: { ...previous.streams, [stream]: event.seq },
    ...(FEED_TYPES.has(event.type) ? { feed: tail([...previous.feed, event], WORLD_LIMITS.feed) } : {}),
  };
  switch (event.type) {
    case "workforce.started":
      return { ...state, name: event.name, autonomy: event.autonomy, running: true };
    case "workforce.stopped":
      return { ...state, running: false, stoppedReason: event.reason, approvals: [], agents: state.agents.map((agent) => ({ ...agent, state: "idle" as const, task: undefined })) };
    case "runtime.recovered":
      return { ...state, running: true };
    case "agent.provisioned":
      if (state.agents.some((agent) => agent.id === event.agentId)) return state;
      return { ...state, agents: [...state.agents, newAgent(event.agentId, event.role, event.department)] };
    case "agent.retired":
      return { ...state, agents: state.agents.filter((agent) => agent.id !== event.agentId) };
    case "task.assigned":
      return withAgent(state, event.agentId, (agent) => ({ ...agent, state: "thinking", task: event.task, runs: agent.runs + 1 }));
    case "run.event":
      return withAgent(state, event.agentId, (agent) => ({
        ...agent,
        // A run waiting on a person stays waiting until the person answers, whatever its stream says meanwhile.
        state: state.approvals.some((approval) => approval.agentId === agent.id) ? "waiting" : agentStateAfter(agent.state, event),
        ...(event.tool ? { tool: event.tool } : {}),
        tokens: agent.tokens + (event.tokens ?? 0),
        spentMc: agent.spentMc + (event.pricedMc ?? 0),
      }));
    case "run.settled": {
      const settled: AgentRunState = event.outcome === "failed" ? "failed" : "idle";
      return withAgent(state, event.agentId, (agent) => ({ ...agent, state: settled, task: undefined, ...(event.output ? { output: event.output } : {}) }));
    }
    case "message.sent":
      return { ...state, messages: tail([...state.messages, { seq: event.seq, ts: event.ts, from: event.from, to: event.to, event: event.event, summary: event.summary }], WORLD_LIMITS.messages) };
    case "approval.requested":
      state = { ...state, approvals: [...state.approvals, { id: event.approvalId, agentId: event.agentId, tool: event.tool, summary: event.summary, ts: event.ts }] };
      return withAgent(state, event.agentId, (agent) => ({ ...agent, state: "waiting" }));
    case "approval.resolved": {
      const resolved = state.approvals.find((approval) => approval.id === event.approvalId);
      state = { ...state, approvals: state.approvals.filter((approval) => approval.id !== event.approvalId) };
      if (!resolved || state.approvals.some((approval) => approval.agentId === resolved.agentId)) return state;
      return withAgent(state, resolved.agentId, (agent) => (agent.state === "waiting" ? { ...agent, state: "executing" } : agent));
    }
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
    case "budget.updated":
      return {
        ...state,
        spentMc: event.spentMc,
        ...(event.capMc !== undefined ? { capMc: event.capMc } : {}),
        spentEstimated: event.estimated === true,
        // A stop is over when a later update shows THAT cap's bucket back under it (a new day or month), never on a settlement that landed after the stop.
        ...(state.budgetReached && event.stopped !== true && underStoppedCap(state.budgetCap, event) ? { budgetReached: false, budgetEstimated: false } : {}),
      };
    case "budget.threshold.reached":
      // The header is the day's running total: a month stop keeps it as the last `budget.updated` set it (its figures are the month's).
      return event.cap === "month"
        ? { ...state, budgetReached: true, budgetEstimated: event.estimated === true, budgetCap: "month" }
        : { ...state, spentMc: event.spentMc, capMc: event.capMc, budgetReached: true, budgetEstimated: event.estimated === true, budgetCap: "day" };
    default:
      return state;
  }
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
