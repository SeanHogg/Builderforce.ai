import { describe, expect, it, vi } from "vitest";
import { installAgentWorld, mapWorldReport, reportedAgentId, WORLD_REPORT_MAX_EVENTS, WORLD_REPORT_MAX_TEXT } from "./agentWorldSources";

import { createWorldReportMcpTool } from "./worldReportMcpTool";
import { mapClaudeHook } from "./claudeHookReport";

it("checks trust and rejects a whole MCP report containing an approval", async () => {
  const report = vi.fn();
  let trusted = true;
  const tool = createWorldReportMcpTool(report, () => trusted);
  const event = { type: "agent.joined", agentId: "a" };
  expect(await tool.approveWrite?.({})).toBe(true);
  await expect(tool.run({ events: [event, { ...event, type: "agent.approved" }] })).rejects.toThrow();
  expect(report).not.toHaveBeenCalled();
  await tool.run({ events: [event] });
  trusted = false;
  expect(await tool.approveWrite?.({})).toBe(false);
  await expect(tool.run({ events: [event] })).rejects.toThrow();
  expect(report).toHaveBeenCalledTimes(1);
});

it("does not write prompt text into hook events", () => {
  const events = mapClaudeHook({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "private text" }, "/project");
  expect(JSON.stringify(events)).not.toContain("private text");
});

describe("world report source: mapWorldReport", () => {
  it("maps the reportable events, namespacing the agent so a report never speaks as a chat run", () => {
    const bodies = mapWorldReport([
      { type: "agent.joined", agentId: "chat:1", name: "Claude Code" },
      { type: "agent.tool", agentId: "chat:1", tool: "Edit", phase: "start", path: "src/a.ts" },
      { type: "agent.status", agentId: "chat:1", state: "executing", task: "fix" },
      { type: "agent.said", agentId: "chat:1", text: "done" },
      { type: "file.changed", agentId: "chat:1", path: "src/a.ts", change: "edit" },
      { type: "agent.left", agentId: "chat:1" },
    ]);
    expect(bodies.map((body) => body.type)).toEqual(["agent.joined", "agent.tool", "agent.status", "agent.said", "file.changed", "agent.left"]);
    expect(bodies.every((body) => "agentId" in body && body.agentId === reportedAgentId("chat:1"))).toBe(true);
    expect(bodies[0]).toEqual({ type: "agent.joined", agentId: "report:chat:1", role: "agent", name: "Claude Code", source: "acp" });
  });

  it("never accepts an ask or its answer", () => {
    expect(() => mapWorldReport({ type: "agent.waiting", agentId: "a", askId: "x", kind: "approval", question: "?", options: [] })).toThrow();
    expect(() => mapWorldReport({ type: "agent.approved", askId: "x", approved: true, by: "person" })).toThrow();
    expect(() => mapWorldReport({ type: "agent.answered", askId: "x" })).toThrow();
  });

  it("rejects unknown types, a missing agentId and a non-object", () => {
    expect(() => mapWorldReport({ type: "budget.updated", spentMc: 1 })).toThrow();
    expect(() => mapWorldReport({ type: "made.up", agentId: "a" })).toThrow();
    expect(() => mapWorldReport({ type: "agent.said", text: "hi" })).toThrow();
    expect(() => mapWorldReport({ type: "agent.said", agentId: 7, text: "hi" })).toThrow();
    expect(() => mapWorldReport("agent.said")).toThrow();
    expect(() => mapWorldReport(Array.from({ length: WORLD_REPORT_MAX_EVENTS + 1 }, () => ({ type: "agent.left", agentId: "a" })))).toThrow();
  });

  it("caps every string and drops fields it does not take (a waiting state, budget numbers)", () => {
    const long = "x".repeat(WORLD_REPORT_MAX_TEXT * 3);
    const [said, status] = mapWorldReport([
      { type: "agent.said", agentId: long, text: long },
      { type: "agent.status", agentId: "a", state: "waiting", task: long, tokens: 5, pricedMc: 9 },
    ]);
    expect(said).toEqual({ type: "agent.said", agentId: reportedAgentId("x".repeat(WORLD_REPORT_MAX_TEXT)), text: "x".repeat(WORLD_REPORT_MAX_TEXT) });
    expect(status).toEqual({ type: "agent.status", agentId: "report:a", task: "x".repeat(WORLD_REPORT_MAX_TEXT) });
  });

  it("feeds the hub through installAgentWorld().report, and logs a rejected report instead of emitting it", () => {
    const log = vi.fn();
    const { hub, report } = installAgentWorld(log);
    report([{ type: "agent.joined", agentId: "s1" }]);
    report({ type: "agent.waiting", agentId: "s1", askId: "x", kind: "approval", question: "?", options: [] });
    expect(hub.history().map((event) => event.type)).toEqual(["agent.joined"]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain("world report");
  });
});
