import { describe, expect, it } from "vitest";
import type { WorkforceEvent, WorkforceEventBody } from "@builderforce/agent-workforce";
import { mapWorkforceEvent } from "./mapWorkforce.js";

const at = (body: WorkforceEventBody): WorkforceEvent => ({ ...body, seq: 1, ts: 1000 }) as WorkforceEvent;

describe("mapWorkforceEvent", () => {
  it("maps a provisioned agent to a join and a retired one to a leave", () => {
    expect(mapWorkforceEvent(at({ type: "agent.provisioned", agentId: "a", role: "writer", department: "growth", reason: "manifest" }))).toEqual([
      { type: "agent.joined", agentId: "a", role: "writer", department: "growth", source: "workforce" },
    ]);
    expect(mapWorkforceEvent(at({ type: "agent.retired", agentId: "a", reason: "done" }))).toEqual([{ type: "agent.left", agentId: "a", reason: "done" }]);
  });

  it("maps a task to a thinking status that counts a run", () => {
    expect(mapWorkforceEvent(at({ type: "task.assigned", agentId: "a", runId: "r", task: "write", by: "host" }))).toEqual([
      { type: "agent.status", agentId: "a", state: "thinking", task: "write", newRun: true },
    ]);
  });

  it("maps a state-bearing run event to a status, a tool run event to a tool start, and carries tokens and price", () => {
    const [status, tool] = mapWorkforceEvent(at({ type: "run.event", agentId: "a", runId: "r", kind: "tool.dispatched", step: 1, tool: "write_file", tokens: 5, pricedMc: 7 }));
    expect(status).toEqual({ type: "agent.status", agentId: "a", state: "executing", tokens: 5, pricedMc: 7 });
    expect(tool).toEqual({ type: "agent.tool", agentId: "a", tool: "write_file", phase: "start" });
  });

  it("maps a run event the state table does not name to a status with no state", () => {
    expect(mapWorkforceEvent(at({ type: "run.event", agentId: "a", runId: "r", kind: "context.built", step: 1 }))).toEqual([{ type: "agent.status", agentId: "a" }]);
  });

  it("maps a finished tool event to a tool end carrying ok", () => {
    const bodies = mapWorkforceEvent(at({ type: "run.event", agentId: "a", runId: "r", kind: "tool.finished", step: 2, tool: "read_file", ok: false }));
    expect(bodies[1]).toEqual({ type: "agent.tool", agentId: "a", tool: "read_file", phase: "end", ok: false });
  });

  it("maps a settled run to a settled status (failed only when it failed) and keeps the output", () => {
    expect(mapWorkforceEvent(at({ type: "run.settled", agentId: "a", runId: "r", outcome: "finished", output: "done" }))).toEqual([
      { type: "agent.status", agentId: "a", state: "idle", settled: true, output: "done" },
    ]);
    expect(mapWorkforceEvent(at({ type: "run.settled", agentId: "a", runId: "r", outcome: "failed" }))[0]).toMatchObject({ state: "failed", settled: true });
  });

  it("maps a bus message, an approval request and its resolution", () => {
    expect(mapWorkforceEvent(at({ type: "message.sent", from: "a", to: ["b"], event: "lead.found", eventId: "e", summary: "one lead" }))).toEqual([
      { type: "agent.message", from: "a", to: ["b"], event: "lead.found", summary: "one lead" },
    ]);
    expect(mapWorkforceEvent(at({ type: "approval.requested", approvalId: "p1", agentId: "a", tool: "send_email", summary: "email 3 leads" }))).toEqual([
      { type: "agent.waiting", agentId: "a", askId: "p1", kind: "approval", question: "email 3 leads", options: [], tool: "send_email" },
    ]);
    expect(mapWorkforceEvent(at({ type: "approval.resolved", approvalId: "p1", approved: true, by: "person" }))).toEqual([
      { type: "agent.approved", askId: "p1", approved: true, by: "person" },
    ]);
  });

  it("maps a budget update one to one, leaving absent fields absent", () => {
    expect(mapWorkforceEvent(at({ type: "budget.updated", spentMc: 100, capMc: 500 }))).toEqual([{ type: "budget.updated", spentMc: 100, capMc: 500 }]);
    expect(mapWorkforceEvent(at({ type: "budget.updated", spentMc: 1, estimated: true, stopped: true, monthSpentMc: 2, monthCapMc: 3 }))).toEqual([
      { type: "budget.updated", spentMc: 1, estimated: true, monthSpentMc: 2, monthCapMc: 3, stopped: true },
    ]);
  });

  it("maps the workforce-only kinds to nothing", () => {
    for (const body of [
      { type: "workforce.started", name: "w", autonomy: "supervised", agents: [] },
      { type: "workforce.stopped", reason: "done" },
      { type: "knowledge.updated", recordId: "k", agentId: "a", kind: "note", title: "t", sources: 1 },
      { type: "source.failed", sourceId: "s", reason: "down" },
    ] as WorkforceEventBody[]) expect(mapWorkforceEvent(at(body))).toEqual([]);
  });
});
