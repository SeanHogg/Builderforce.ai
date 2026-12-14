import { describe, expect, it } from "vitest";
import { createStepLagMeter, formatStepLagTable } from "../../test-integration/perfStepLag";

describe("per-step event-loop attribution of the perf gate", () => {
  it("regression: each step gets its own row, so a failing p99/max names the step", async () => {
    const meter = createStepLagMeter(false);
    await meter.measure("quick", async () => 1);
    await meter.measure("blocking", async () => { const end = Date.now() + 120; while (Date.now() < end) { /* hold the loop */ } });
    meter.dispose();
    expect(meter.rows.map((r) => r.step)).toEqual(["quick", "blocking"]);
    const table = formatStepLagTable(meter.rows);
    expect(table).toContain("quick");
    expect(table).toContain("blocking");
    expect(table.split("\n")[0]).toContain("p99 ms");
  });

  it("a failing step is still recorded and the error propagates", async () => {
    const meter = createStepLagMeter(false);
    await expect(meter.measure("boom", async () => { throw new Error("x"); })).rejects.toThrow("x");
    meter.dispose();
    expect(meter.rows.map((r) => r.step)).toEqual(["boom"]);
  });
});
