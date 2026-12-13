/**
 * The ONE pure mapper from a workforce's `WorkforceEvent` onto Protocol v1. The reducer folds the mapped bodies for the
 * kinds that describe agents, asks, messages and the running budget; the workforce-only facts (the run starting and
 * stopping, sources, simulated actions, knowledge, a budget stop) stay `state.ts`'s own, and map to nothing.
 *
 * The launcher page's `agents` plugin calls this same function and the host hub relays its bodies
 * (`clients/vscode/src/agentWorld/agentWorldSources.ts`), so what a webview folds and what the launcher's store folds can never differ.
 *
 * Pure: no DOM, no I/O.
 */
import type { WorkforceEvent } from "@builderforce/agent-workforce";
import type { ProtocolBody } from "./protocol.js";
import { agentStateAfter, isStateEvent } from "./runState.js";

/** The Protocol v1 bodies one workforce event stands for (none for a workforce-only kind). */
export function mapWorkforceEvent(event: WorkforceEvent): ProtocolBody[] {
  switch (event.type) {
    case "agent.provisioned":
      return [{ type: "agent.joined", agentId: event.agentId, role: event.role, ...(event.department ? { department: event.department } : {}), source: "workforce" }];
    case "agent.retired":
      return [{ type: "agent.left", agentId: event.agentId, reason: event.reason }];
    case "task.assigned":
      return [{ type: "agent.status", agentId: event.agentId, state: "thinking", task: event.task, newRun: true }];
    case "run.event": {
      const bodies: ProtocolBody[] = [
        {
          type: "agent.status",
          agentId: event.agentId,
          ...(isStateEvent(event) ? { state: agentStateAfter("idle", event) } : {}),
          ...(event.tokens ? { tokens: event.tokens } : {}),
          ...(event.pricedMc ? { pricedMc: event.pricedMc } : {}),
        },
      ];
      if (event.tool) bodies.push({ type: "agent.tool", agentId: event.agentId, tool: event.tool, phase: event.kind === "tool.dispatched" ? "start" : "end", ...(event.ok !== undefined ? { ok: event.ok } : {}) });
      return bodies;
    }
    case "run.settled":
      return [{ type: "agent.status", agentId: event.agentId, state: event.outcome === "failed" ? "failed" : "idle", settled: true, ...(event.output ? { output: event.output } : {}) }];
    case "message.sent":
      return [{ type: "agent.message", from: event.from, to: event.to, event: event.event, summary: event.summary }];
    case "approval.requested":
      return [{ type: "agent.waiting", agentId: event.agentId, askId: event.approvalId, kind: "approval", question: event.summary, options: [], tool: event.tool }];
    case "approval.resolved":
      return [{ type: "agent.approved", askId: event.approvalId, approved: event.approved, by: event.by }];
    case "budget.updated":
      return [{ type: "budget.updated", spentMc: event.spentMc, ...(event.capMc !== undefined ? { capMc: event.capMc } : {}), ...(event.estimated ? { estimated: true as const } : {}), ...(event.monthSpentMc !== undefined ? { monthSpentMc: event.monthSpentMc } : {}), ...(event.monthCapMc !== undefined ? { monthCapMc: event.monthCapMc } : {}), ...(event.stopped ? { stopped: true as const } : {}) }];
    default:
      return [];
  }
}
