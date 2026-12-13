/**
 * DIRECT, STEER AND CANCEL a WORKFORCE agent — the ONE control the room's station, the canvas Chat, a scheduled object's run
 * and the Brain's turn share. A workforce runs in the page (or the cloud container), not in the server's run store, so a
 * station's server tools never reach it; these controls go to the workforce itself:
 * - `directWorkforceAgent` hands an agent a person's request: `assign` when it is idle, a steer when it is busy (the same
 *   `assign`, which a busy agent takes after what it is doing).
 * - `runWorkforceAgentControl` is a station's Steer (→ `directWorkforceAgent`) and Cancel (`cancelAgent`).
 */
import type { Workforce } from "./workforce.js";

export type WorkforceControlResult = { ok: true } | { ok: false; error: string };

/** What directing reads of a workforce: its assign, and its assignments (to tell a busy agent from an idle one). */
export type DirectableWorkforce = Pick<Workforce, "assign" | "assignments">;

/** One directed agent: `assign` (it was idle) or `steer` (it was busy and takes this next), or why it refused. */
export type DirectedWorkforceAgent =
  | { agentId: string; ok: true; mode: "assign" | "steer" }
  | { agentId: string; ok: false; reason: string };

/** Whether the agent has work queued or running. */
export function workforceAgentBusy(workforce: Pick<Workforce, "assignments">, agentId: string): boolean {
  return workforce.assignments().some((entry) => entry.agentId === agentId && (entry.status === "queued" || entry.status === "running"));
}

/** Hand one agent a person's request: assigned when idle, a steer (taken after its current work) when busy. */
export function directWorkforceAgent(agentId: string, text: string, workforce: DirectableWorkforce): DirectedWorkforceAgent {
  const request = text.trim();
  if (!request) return { agentId, ok: false, reason: "A direction is needed." };
  const mode = workforceAgentBusy(workforce, agentId) ? "steer" : "assign";
  const assigned = workforce.assign(agentId, request, "person");
  return assigned.ok ? { agentId, ok: true, mode } : { agentId, ok: false, reason: assigned.error };
}

/** A station's Steer (direct the agent) or Cancel (its queued and running work). */
export function runWorkforceAgentControl(
  control: "steer" | "cancel",
  args: { agentId: string; message?: string },
  workforce: DirectableWorkforce & Pick<Workforce, "cancelAgent">,
): WorkforceControlResult {
  if (control === "steer") {
    const directed = directWorkforceAgent(args.agentId, args.message ?? "", workforce);
    return directed.ok ? { ok: true } : { ok: false, error: directed.reason };
  }
  return workforce.cancelAgent(args.agentId) ? { ok: true } : { ok: false, error: "Nothing of this agent is running or queued." };
}
