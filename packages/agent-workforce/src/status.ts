/**
 * A workforce's state as data a caller that is not looking at the Agent World can read — what an agent's
 * `runtime.workforce_status` tool answers. Bounded: a summary, never the whole history or an approval's arguments.
 */
import { clipText } from "@builderforce/spend-contract";
import type { WorkforceEvent } from "./events.js";
import type { WorkforceOrg } from "./org.js";
import { MC_PER_USD, type Assignment, type AssignmentStatus, type PendingApproval } from "./workforce.js";

/** The most recent messages and assignments a status carries. */
export const STATUS_RECENT = 10;

/** What a status reads from a workforce: the narrow view, so it is tested without one. */
export interface WorkforceStatusSource {
  events: { history(): readonly WorkforceEvent[] };
  assignments(): readonly Assignment[];
  approvals(): PendingApproval[];
  spentMc(): number;
  readonly capMc: number | undefined;
}

export interface WorkforceStatus {
  name: string;
  autonomy: string;
  stopped: boolean;
  agents: Array<{ id: string; role: string; department: string | null; status: AssignmentStatus | "idle"; task: string | null }>;
  /** Waiting for a person: decided in the Agent World, never by a tool. */
  approvals: Array<{ id: string; agentId: string; tool: string; reason: string }>;
  assignments: Array<{ id: string; agentId: string; status: AssignmentStatus; by: string; task: string; error?: string }>;
  messages: Array<{ from: string; to: string[]; event: string; summary: string }>;
  knowledge: number;
  simulatedActions: number;
  spend: { usd: number; capUsd: number | null };
  /** At least one turn's model had no known price and was counted at the conservative fallback: the spend is an estimate. */
  priceUnknown: boolean;
  /** The daily budget stopped the workforce (the latest stop was the budget's); `estimated` when an unpriced turn counted toward it. Null while it has not. */
  budgetReached: { estimated: boolean; cap: "day" | "month" } | null;
}

const LIFECYCLE: ReadonlySet<string> = new Set(["workforce.started", "workforce.stopped", "runtime.recovered"]);

/**
 * The latest budget stop (which cap, and whether an estimate counted toward it), when no later `budget.updated` shows that
 * cap's spend below it again (a new day or month resets its bucket).
 */
function budgetStop(history: readonly WorkforceEvent[]): { estimated: boolean; cap: "day" | "month" } | null {
  let latest: Extract<WorkforceEvent, { type: "budget.updated" }> | undefined;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const event = history[index]!;
    if (event.type === "budget.updated" && !latest) latest = event;
    if (event.type !== "budget.threshold.reached") continue;
    const cap = event.cap === "month" ? "month" : "day";
    const cleared = latest !== undefined && latest.stopped !== true && (cap === "month"
      ? latest.monthCapMc !== undefined && (latest.monthSpentMc ?? 0) < latest.monthCapMc
      : latest.capMc !== undefined && latest.spentMc < latest.capMc);
    return cleared ? null : { estimated: event.estimated === true, cap };
  }
  return null;
}

/** The part of a status that reads the workforce's LIVE state (its assignments and approvals), never the event history: O(agents + recent assignments). */
export type WorkforceLiveStatus = Pick<WorkforceStatus, "agents" | "approvals" | "assignments">;

/** What every agent is doing now, from the live assignments and approvals. A caller that sees every event and keeps its own indexes reads this per event instead of {@link workforceStatus}. */
export function workforceLiveStatus(org: WorkforceOrg, workforce: Pick<WorkforceStatusSource, "assignments" | "approvals">): WorkforceLiveStatus {
  const assignments = workforce.assignments();
  const latest = new Map<string, Assignment>();
  for (const assignment of assignments) latest.set(assignment.agentId, assignment);
  return {
    agents: org.agents.map((agent) => {
      const current = latest.get(agent.id);
      return { id: agent.id, role: agent.role, department: agent.department ?? null, status: current?.status ?? "idle", task: current ? clipText(current.task) : null };
    }),
    approvals: workforce.approvals().map((pending) => ({ id: pending.id, agentId: pending.agentId, tool: pending.tool, reason: clipText(pending.reason) })),
    assignments: assignments.slice(-STATUS_RECENT).map((entry) => ({ id: entry.id, agentId: entry.agentId, status: entry.status, by: entry.by, task: clipText(entry.task), ...(entry.error ? { error: clipText(entry.error) } : {}) })),
  };
}

export function workforceStatus(org: WorkforceOrg, workforce: WorkforceStatusSource): WorkforceStatus {
  const history = workforce.events.history();
  const cap = workforce.capMc;
  return {
    name: org.name,
    autonomy: org.autonomy,
    // A recovered checkpoint carries the last session's stop: only the latest lifecycle event counts.
    stopped: [...history].reverse().find((event) => LIFECYCLE.has(event.type))?.type === "workforce.stopped",
    ...workforceLiveStatus(org, workforce),
    messages: history
      .filter((event): event is Extract<WorkforceEvent, { type: "message.sent" }> => event.type === "message.sent")
      .slice(-STATUS_RECENT)
      .map((event) => ({ from: event.from, to: event.to, event: event.event, summary: event.summary })),
    knowledge: new Set(history.flatMap((event) => (event.type === "knowledge.updated" ? [event.recordId] : []))).size,
    simulatedActions: history.filter((event) => event.type === "action.recorded" && !event.duplicate).length,
    spend: { usd: workforce.spentMc() / MC_PER_USD, capUsd: cap === undefined ? null : cap / MC_PER_USD },
    priceUnknown: history.some((event) => event.type === "run.event" && event.priceUnknown === true),
    budgetReached: budgetStop(history),
  };
}
