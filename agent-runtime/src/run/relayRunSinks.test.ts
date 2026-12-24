import { describe, expect, it, vi } from "vitest";
import type { WorkflowMetric } from "@builderforce/agent-run";
import { relayRunSinks } from "./relayRunSinks.js";
import { relayEventSink } from "./onPremEvents.js";

const deps = () => ({ executionId: 9, sendToRelay: vi.fn(), emitAudit: vi.fn(), persistAudit: vi.fn(), reportOutcome: vi.fn() });
const opened: WorkflowMetric = { schemaVersion: 1, id: "1:1", stage: "kernel", runId: "r-1", entryPoint: "on-prem", step: 2, operation: "model_request", status: "running", startedAt: 1 };
const closed: WorkflowMetric = { ...opened, status: "completed", endedAt: 31, durationMs: 30 };

describe("relayRunSinks — execution-path spans", () => {
  it("regression: a span is never a row — no `onWorkflow` sink, and an opening or CLOSED span writes no audit row", () => {
    const d = deps();
    const sinks = relayRunSinks(d);
    expect(sinks.onWorkflow).toBeUndefined();
    const events = relayEventSink(sinks, () => "");
    void events.workflow?.(opened);
    void events.workflow?.(closed);
    expect(d.persistAudit).not.toHaveBeenCalled();
    expect(d.emitAudit).not.toHaveBeenCalled();
  });

  it("regression: a sub-agent's span writes no row either — `forChild(...)` has no `onWorkflow`", () => {
    const d = deps();
    const child = relayRunSinks(d).forChild?.("find handler");
    expect(child?.onWorkflow).toBeUndefined();
    if (child) void relayEventSink(child, () => "").workflow?.(closed);
    expect(d.persistAudit).not.toHaveBeenCalledWith(expect.objectContaining({ category: "workflow" }));
    expect(d.emitAudit).not.toHaveBeenCalledWith(expect.objectContaining({ category: "workflow" }));
  });

  it("regression: the event port still carries a workflow hook, so the run collects its spans for the outcome trace", () => {
    expect(typeof relayEventSink(relayRunSinks(deps()), () => "").workflow).toBe("function");
  });
});
