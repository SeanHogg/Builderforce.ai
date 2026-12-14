import { describe, expect, it, vi } from "vitest";
import type { WorkflowMetric } from "@builderforce/agent-run";
import { relayRunSinks } from "./relayRunSinks.js";

const deps = () => ({ executionId: 9, sendToRelay: vi.fn(), emitAudit: vi.fn(), persistAudit: vi.fn(), reportOutcome: vi.fn() });
const opened: WorkflowMetric = { schemaVersion: 1, id: "1:1", stage: "kernel", runId: "r-1", entryPoint: "on-prem", step: 2, operation: "model_request", status: "running", startedAt: 1 };
const closed: WorkflowMetric = { ...opened, status: "completed", endedAt: 31, durationMs: 30 };

describe("relayRunSinks — execution-path spans", () => {
  it("keeps each CLOSED span as one durable timeline row; an opening span writes nothing", () => {
    const d = deps();
    const sinks = relayRunSinks(d);
    sinks.onWorkflow?.(opened);
    expect(d.persistAudit).not.toHaveBeenCalled();
    sinks.onWorkflow?.(closed);
    expect(d.persistAudit).toHaveBeenCalledTimes(1);
    expect(d.persistAudit).toHaveBeenCalledWith({ executionId: 9, toolName: "workflow.stage.1:1.completed", category: "workflow", args: closed });
    expect(d.emitAudit).not.toHaveBeenCalled(); // durable only: no live frame
  });

  it("tags a sub-agent's span with its label", () => {
    const d = deps();
    relayRunSinks(d).forChild?.("find handler").onWorkflow?.(closed);
    expect(d.persistAudit).toHaveBeenCalledWith(expect.objectContaining({ category: "workflow", args: { ...closed, child: "find handler" } }));
  });
});
