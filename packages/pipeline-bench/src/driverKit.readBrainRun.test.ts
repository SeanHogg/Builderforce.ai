import { describe, expect, it } from "vitest";
import { beginWorkflowStage, workflowEventLabel, type RunOutcomeRow, type WorkflowMetric } from "@builderforce/agent-run";
import { BENCH_READ_ONLY_PROMPT, benchRecorder } from "./driverKit.js";

type Trace = NonNullable<RunOutcomeRow["trace"]>;
const SCOPE = { runId: "r", entryPoint: "test", step: 0 };

/** A Brain run cell's trace-shaped events for one span that opened and closed. */
function cellWorkflow(): Array<{ label: string; args: WorkflowMetric }> {
  const metrics: WorkflowMetric[] = [];
  beginWorkflowStage({ workflow: (metric) => { metrics.push(metric); } }, SCOPE, "surface")("completed");
  return metrics.map((metric) => ({ label: workflowEventLabel(metric), args: metric }));
}

describe("BenchRecorder.readBrainRun", () => {
  it("regression: reads the cell's spans and notes the delivered trace onto the finished run", () => {
    const recorder = benchRecorder("test", BENCH_READ_ONLY_PROMPT);
    const trace: Trace = { spans: [] };
    recorder.readBrainRun({ workflow: cellWorkflow(), trace });
    const run = recorder.finish({ outcomeText: "" });
    expect(run.workflow).toEqual([expect.objectContaining({ stage: "surface", status: "completed" })]);
    expect(run.trace).toBe(trace);
  });

  it("regression: a run that delivered no trace has no `trace` (unmeasured, never an empty one)", () => {
    const recorder = benchRecorder("test", BENCH_READ_ONLY_PROMPT);
    recorder.readBrainRun({ workflow: cellWorkflow(), trace: undefined });
    const run = recorder.finish({ outcomeText: "" });
    expect(run.workflow).toHaveLength(1);
    expect("trace" in run).toBe(false);
  });
});

describe("BenchRecorder.closedSpans", () => {
  it("regression: an opening span forwarded through the live seam is not in the run's workflow; its close is", () => {
    const recorder = benchRecorder("test", BENCH_READ_ONLY_PROMPT);
    const close = beginWorkflowStage({ workflow: recorder.closedSpans }, SCOPE, "surface");
    expect(recorder.finish({ outcomeText: "" }).workflow).toEqual([]);
    close("completed");
    expect(recorder.finish({ outcomeText: "" }).workflow).toEqual([expect.objectContaining({ stage: "surface", status: "completed" })]);
  });

  it("regression: a span that opens and never closes (Stop, a throw) leaves no `running` span behind", () => {
    const recorder = benchRecorder("test", BENCH_READ_ONLY_PROMPT);
    beginWorkflowStage({ workflow: recorder.closedSpans }, SCOPE, "surface");
    expect(recorder.finish({ outcomeText: "" }).workflow).toEqual([]);
  });
});
