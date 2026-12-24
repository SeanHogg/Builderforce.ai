import { describe, expect, it } from "vitest";
import { evaluateImprovement } from "./improvement.js";

describe("regression: evaluateImprovement with a paired-statistics verdict", () => {
  it("a move within noise is met even when the raw p50 rose", () => {
    const { next, results } = evaluateImprovement([{ name: "cell_p50_ms", before: [100, 101, 102], after: [103, 104, 105], paired: "within-noise" }], 1);
    expect(next).toBe("accept");
    expect(results[0]).toMatchObject({ before: 101, after: 104, met: true, paired: "within-noise" });
  });

  it("only a significant slowdown is a regression", () => {
    expect(evaluateImprovement([{ name: "t", before: [100], after: [200], paired: "slower" }], 1)).toMatchObject({ next: "repair", results: [{ met: false }] });
    expect(evaluateImprovement([{ name: "t", before: [100], after: [50], paired: "faster" }], 0)).toMatchObject({ next: "accept", results: [{ met: true }] });
  });

  it("a row without a verdict keeps the level comparison and gains no paired field", () => {
    const { results } = evaluateImprovement([{ name: "copies", before: 3, after: 4 }], 1);
    expect(results[0]).toStrictEqual({ name: "copies", before: 3, after: 4, target: 3, delta: 1, met: false });
  });

  it("refuses an unknown verdict", () => {
    expect(() => evaluateImprovement([{ name: "t", before: 1, after: 1, paired: "maybe" as never }], 0)).toThrow();
  });
});
