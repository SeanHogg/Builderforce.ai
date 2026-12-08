/**
 * A workforce's state as data a caller that is not looking at the Agent World can read — what an agent's
 * `runtime.workforce_status` tool answers. Bounded: a summary, never the whole history or an approval's arguments.
 */
import { clip, type WorkforceEvent } from "./events.js";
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
}

const LIFECYCLE: ReadonlySet<string> = new Set(["workforce.started", "workforce.stopped", "runtime.recovered"]);

export function workforceStatus(org: WorkforceOrg, workforce: WorkforceStatusSource): WorkforceStatus {
  const history = workforce.events.history();
  const assignments = workforce.assignments();
  const latest = new Map<string, Assignment>();
  for (const assignment of assignments) latest.set(assignment.agentId, assignment);
  const cap = workforce.capMc;
  return {
    name: org.name,
    autonomy: org.autonomy,
    // A recovered checkpoint carries the last session's stop: only the latest lifecycle event counts.
    stopped: [...history].reverse().find((event) => LIFECYCLE.has(event.type))?.type === "workforce.stopped",
    agents: org.agents.map((agent) => {
      const current = latest.get(agent.id);
      return { id: agent.id, role: agent.role, department: agent.department ?? null, status: current?.status ?? "idle", task: current ? clip(current.task) : null };
    }),
    approvals: workforce.approvals().map((pending) => ({ id: pending.id, agentId: pending.agentId, tool: pending.tool, reason: clip(pending.reason) })),
    assignments: assignments.slice(-STATUS_RECENT).map((entry) => ({ id: entry.id, agentId: entry.agentId, status: entry.status, by: entry.by, task: clip(entry.task), ...(entry.error ? { error: clip(entry.error) } : {}) })),
    messages: history
      .filter((event): event is Extract<WorkforceEvent, { type: "message.sent" }> => event.type === "message.sent")
      .slice(-STATUS_RECENT)
      .map((event) => ({ from: event.from, to: event.to, event: event.event, summary: event.summary })),
    knowledge: new Set(history.flatMap((event) => (event.type === "knowledge.updated" ? [event.recordId] : []))).size,
    simulatedActions: history.filter((event) => event.type === "action.recorded" && !event.duplicate).length,
    spend: { usd: workforce.spentMc() / MC_PER_USD, capUsd: cap === undefined ? null : cap / MC_PER_USD },
    priceUnknown: history.some((event) => event.type === "run.event" && event.priceUnknown === true),
  };
}
