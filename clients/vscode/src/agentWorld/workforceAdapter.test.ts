import { describe, expect, it, vi } from "vitest";
import { mapWorkforceEvent } from "@builderforce/agent-world";
import type { WorkforceEvent } from "@builderforce/agent-workforce";
import { AGENT_WORLD_REPORT_SUBJECT } from "../composerCommands/launcherAgents/worldReport";
import { createAgentWorldHub } from "./agentWorldHub";
import { workforceReportSink } from "./workforceAdapter";

const report = (bodies: unknown, extra: Record<string, unknown> = {}) => ({ kind: "diagnostics" as const, subject: AGENT_WORLD_REPORT_SUBJECT, text: JSON.stringify(bodies), ...extra });

describe("workforceAdapter: workforceReportSink", () => {
  it("feeds the hub the Protocol v1 bodies the page's plugin mapped (the plugin's mapper is the reducer's mapper)", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const sink = workforceReportSink(hub, vi.fn());
    const event = { type: "task.assigned", agentId: "w", runId: "r", task: "t", by: "host", seq: 3, ts: 3 } as WorkforceEvent;
    sink(report(mapWorkforceEvent(event)));
    expect(hub.history().map((e) => e.type)).toEqual(["agent.status"]);
  });

  it("leaves every other report alone (other kinds, other subjects)", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const log = vi.fn();
    const sink = workforceReportSink(hub, log);
    sink({ kind: "log", subject: AGENT_WORLD_REPORT_SUBJECT, text: "[]" });
    sink({ kind: "diagnostics", subject: "setup", text: "not json" });
    expect(hub.history()).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });

  it("regression: a malformed workforce report is logged, never swallowed, and emits nothing", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const log = vi.fn();
    const sink = workforceReportSink(hub, log);
    sink(report("nope", { text: "{not json" }));
    sink(report({ type: "agent.joined" }));
    sink(report([{ nope: 1 }]));
    expect(hub.history()).toEqual([]);
    expect(log).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("workforce report"));
  });
});
