import { describe, expect, it } from "vitest";
import { stageSamples, stageTotals } from "./report.js";
import { span, benchRun } from "./benchRun.test-util.js";

/**
 * regression: the kernel's per-turn operations (`tool_selection`, `turn_compaction`, `turn_decision`) are nested inside the top-level
 * `kernel` span. The step table keys each row by `stage` or `stage:operation`, so the `kernel` row stays the top-level span's own
 * time and each operation is its own row: nothing is added into `kernel`, and the operations' time is never counted twice.
 */
describe("regression: nested kernel operations in the step table", () => {
  const nested = [
    span("kernel", undefined, 100, 1_000),
    span("kernel", "tool_selection", 10, 1_001),
    span("kernel", "turn_compaction", 20, 1_012),
    span("kernel", "turn_decision", 5, 1_033),
    span("kernel", "model_request", 30, 1_039),
  ];

  it("the kernel row is the top-level span alone; each operation is its own row", () => {
    const totals = stageTotals(nested);
    expect(totals.get("kernel")?.ms).toBe(100);
    expect(totals.get("kernel:tool_selection")?.ms).toBe(10);
    expect(totals.get("kernel:turn_compaction")?.ms).toBe(20);
    expect(totals.get("kernel:turn_decision")?.ms).toBe(5);
    expect(totals.get("kernel:model_request")?.ms).toBe(30);
  });

  it("the samples list the kernel stage first and its operations after it, unchanged by the nesting", () => {
    const samples = stageSamples([benchRun({ workflow: nested, modelTurns: { code: 1 } })]);
    const kernel = samples.filter((s) => s.stage === "kernel");
    expect(kernel.map((s) => s.operation ?? "")).toEqual(["", "model_request", "tool_selection", "turn_compaction", "turn_decision"]);
    expect(kernel[0]!.p50).toBe(100);
  });
});
