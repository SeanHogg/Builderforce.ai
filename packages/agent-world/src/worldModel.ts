/**
 * The Agent World's model: the shapes of the state every view draws, the limits of its lists, and the state before
 * anything ran. Split from `state.ts` (which folds events into it) so the reducers (`reduceAgents.ts`, `reduceAsks.ts`)
 * and the views import the model without importing each other.
 *
 * Pure: no DOM, no I/O.
 */
import type { WorkforceEvent, WorkforceOrg } from "@builderforce/agent-workforce";
import { usdToMillicents } from "@builderforce/spend-contract";
import type { AgentRunState } from "./runState.js";
import type { AgentSource, AskKind, LineRange } from "./protocol.js";

export interface WorldAgent {
  id: string;
  role: string;
  /** What to call it, when that differs from its role (a chat's agent, a sub-agent's handle). */
  name?: string;
  department?: string;
  /** Which adapter reported it (absent for an agent the organisation declared). */
  source?: AgentSource;
  /** The agent that started it (a sub-agent's owner). */
  parentId?: string;
  lead: boolean;
  executive: boolean;
  state: AgentRunState;
  /** The task it is working on, while it works. */
  task?: string;
  /** The tool its run called last. */
  tool?: string;
  /** The file its last tool call or change named: where the agent stands in the code. */
  focus?: string;
  /** What it said last (clipped). */
  said?: string;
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

/** A question an agent put to a person, until it is answered: the ONE ask record (an approval is an ask of kind `approval`). */
export interface WorldAsk {
  id: string;
  agentId: string;
  kind: AskKind;
  question: string;
  options: string[];
  /** The tool call an approval is about. */
  tool?: string;
  ts: number;
}

/** An approval waiting for a person: the projection of an ask of kind `approval` that the office view lists. */
export interface WorldApproval {
  id: string;
  agentId: string;
  tool: string;
  summary: string;
  ts: number;
}

/** A line someone said in the world, oldest first: an agent's (`from` is its id) or the person's (`from` is `"user"`). */
export interface WorldSaid {
  seq: number;
  ts: number;
  from: string;
  text: string;
}

/** A file an agent changed: a path and, when known, the lines. Never the contents. */
export interface WorldFileChange {
  seq: number;
  ts: number;
  agentId: string;
  path: string;
  /** The tool call that wrote it. */
  tool?: string;
  change?: "edit" | "delete" | "move";
  range?: LineRange;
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
  /** Everything waiting for a person, oldest first: approvals and questions. */
  asks: WorldAsk[];
  /** The approvals among `asks`, in the office view's shape. Written only by `withAsks`, so the two never disagree. */
  approvals: WorldApproval[];
  /** What was said in the world, newest last. */
  said: WorldSaid[];
  /** The files agents changed, newest last. */
  files: WorldFileChange[];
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
export const WORLD_LIMITS = { messages: 12, feed: 60, said: 40, files: 100 } as const;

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

export const tail = <T>(list: readonly T[], limit: number): T[] => (list.length > limit ? list.slice(list.length - limit) : [...list]);

export function newAgent(id: string, role: string, department?: string): WorldAgent {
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
    asks: [],
    approvals: [],
    said: [],
    files: [],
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

/** Change one agent (nothing when it is not in the world). */
export function withAgent(state: WorldState, id: string, change: (agent: WorldAgent) => WorldAgent): WorldState {
  if (!state.agents.some((agent) => agent.id === id)) return state;
  return { ...state, agents: state.agents.map((agent) => (agent.id === id ? change(agent) : agent)) };
}
