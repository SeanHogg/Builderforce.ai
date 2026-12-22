/**
 * ONE reducer for chat agents and workforce agents: a recorded chat run (Protocol v1) and a workforce's own events fold
 * through the same `reduceWorld` to the state a view draws, alone or interleaved.
 */
import { describe, expect, it } from "vitest";
import type { WorkforceEvent, WorkforceEventBody } from "@builderforce/agent-workforce";
import { PROTOCOL_VERSION, type ProtocolBody, type ProtocolEvent } from "./protocol.js";
import { initialWorld, reduceWorld } from "./state.js";

const protocol = (bodies: ProtocolBody[]): ProtocolEvent[] => bodies.map((body, i) => ({ ...body, v: PROTOCOL_VERSION, seq: i + 1, ts: 1000 + i, stream: "host" }) as ProtocolEvent);
const workforce = (bodies: WorkforceEventBody[]): WorkforceEvent[] => bodies.map((body, i) => ({ ...body, workforceId: "wf", seq: i + 1, ts: 5000 + i }) as WorkforceEvent);

/** A recorded chat run: it works, edits a file, asks to run a command, is answered, says it is done. */
const CHAT_RUN = protocol([
  { type: "agent.joined", agentId: "chat:1", role: "chat", source: "chat" },
  { type: "agent.status", agentId: "chat:1", state: "thinking", newRun: true },
  { type: "agent.status", agentId: "chat:1", state: "executing" },
  { type: "agent.tool", agentId: "chat:1", tool: "edit_file", phase: "end", ok: true, mutating: true, path: "src/a.ts" },
  { type: "file.changed", agentId: "chat:1", path: "src/a.ts", change: "edit", range: { start: 3, end: 8 } },
  { type: "agent.waiting", agentId: "chat:1", askId: "chat:1:confirm", kind: "approval", question: "run_command", options: [], tool: "run_command" },
  { type: "agent.answered", askId: "chat:1:confirm" },
  { type: "agent.said", agentId: "chat:1", text: "Fixed." },
  { type: "agent.status", agentId: "chat:1", state: "idle", settled: true },
]);

/** The same shape of work done by a workforce agent. */
const WORKFORCE_RUN = workforce([
  { type: "workforce.started", name: "Growth", autonomy: "supervised", agents: ["writer"] },
  { type: "agent.provisioned", agentId: "writer", role: "writer", reason: "manifest" },
  { type: "task.assigned", agentId: "writer", runId: "r1", task: "draft the post", by: "host" },
  { type: "run.event", agentId: "writer", runId: "r1", kind: "tool.dispatched", step: 1, tool: "write_file", tokens: 12, pricedMc: 3 },
  { type: "approval.requested", approvalId: "p1", agentId: "writer", tool: "publish", summary: "publish the post" },
  { type: "run.event", agentId: "writer", runId: "r1", kind: "turn.started", step: 2 },
  { type: "approval.resolved", approvalId: "p1", approved: true, by: "person" },
  { type: "run.settled", agentId: "writer", runId: "r1", outcome: "finished", output: "posted" },
  { type: "budget.updated", spentMc: 40, capMc: 100 },
]);

describe("one reducer for chat and workforce agents", () => {
  it("folds a recorded chat run to the world a view draws", () => {
    const world = CHAT_RUN.reduce((state, event) => reduceWorld(state, event), initialWorld());
    expect(world.agents).toEqual([
      expect.objectContaining({ id: "chat:1", role: "chat", source: "chat", state: "idle", task: undefined, tool: "edit_file", said: "Fixed.", runs: 1 }),
    ]);
    // The settled run's status cleared its focus (M:1324); the file it wrote stays in `files` below.
    expect(world.agents[0]?.focus).toBeUndefined();
    expect(world.asks).toEqual([]);
    expect(world.approvals).toEqual([]);
    expect(world.files).toEqual([expect.objectContaining({ agentId: "chat:1", path: "src/a.ts", range: { start: 3, end: 8 } })]);
    expect(world.said.map((line) => [line.from, line.text])).toEqual([["chat:1", "Fixed."]]);
    expect(world.streams).toEqual({ host: CHAT_RUN.length });
    expect(world.feed).toEqual([]);
  });

  it("folds a workforce sequence through the same reducer to the world the office draws", () => {
    const world = WORKFORCE_RUN.reduce((state, event) => reduceWorld(state, event), initialWorld());
    expect(world.running).toBe(true);
    expect(world.agents).toEqual([
      expect.objectContaining({ id: "writer", role: "writer", source: "workforce", state: "idle", task: undefined, tool: "write_file", output: "posted", runs: 1, tokens: 12, spentMc: 3 }),
    ]);
    expect(world.asks).toEqual([]);
    expect(world.spentMc).toBe(40);
    expect(world.capMc).toBe(100);
    expect(world.streams).toEqual({ wf: WORKFORCE_RUN.length });
    expect(world.feed.map((event) => event.type)).toEqual(["workforce.started", "task.assigned", "approval.requested", "approval.resolved", "run.settled"]);
  });

  it("holds a workforce agent waiting on its approval, whatever its run says, and releases it on the answer", () => {
    const upToApproval = WORKFORCE_RUN.slice(0, 6).reduce((state, event) => reduceWorld(state, event), initialWorld());
    expect(upToApproval.agents[0]!.state).toBe("waiting");
    expect(upToApproval.approvals).toEqual([{ id: "p1", agentId: "writer", tool: "publish", summary: "publish the post", ts: 5004 }]);
    const answered = reduceWorld(upToApproval, WORKFORCE_RUN[6]!);
    expect(answered.agents[0]!.state).toBe("executing");
    expect(answered.approvals).toEqual([]);
  });

  it("keeps a chat agent and a workforce agent side by side when their streams interleave", () => {
    const merged = [...CHAT_RUN.slice(0, 5), ...WORKFORCE_RUN.slice(0, 5), ...CHAT_RUN.slice(5), ...WORKFORCE_RUN.slice(5)];
    const world = merged.reduce((state, event) => reduceWorld(state, event), initialWorld());
    expect(world.agents.map((agent) => [agent.id, agent.state])).toEqual([["chat:1", "idle"], ["writer", "idle"]]);
    expect(world.streams).toEqual({ host: CHAT_RUN.length, wf: WORKFORCE_RUN.length });
    expect(world.asks).toEqual([]);
  });

  it("regression: a protocol event at or before its stream's last seq changes nothing, and a stream never makes another's events stale", () => {
    const world = CHAT_RUN.reduce((state, event) => reduceWorld(state, event), initialWorld());
    expect(reduceWorld(world, CHAT_RUN[2]!)).toBe(world);
    const beside = reduceWorld(world, WORKFORCE_RUN[1]!);
    expect(beside.agents.map((agent) => agent.id)).toEqual(["chat:1", "writer"]);
  });

  it("regression: a workforce stop clears every ask, questions included, and idles every agent", () => {
    const asked = [
      ...WORKFORCE_RUN.slice(0, 5),
      ...workforce([{ type: "workforce.stopped", reason: "user" }]).map((event) => ({ ...event, seq: 99 }) as WorkforceEvent),
    ].reduce((state, event) => reduceWorld(state, event), initialWorld());
    expect(asked.asks).toEqual([]);
    expect(asked.approvals).toEqual([]);
    expect(asked.agents[0]!.state).toBe("idle");
    expect(asked.running).toBe(false);
  });
});
