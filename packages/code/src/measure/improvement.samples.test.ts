import { describe, expect, it } from "vitest";
import { evaluateImprovement, MAX_IMPROVEMENT_SAMPLES } from "./improvement.js";
import { percentile } from "./percentile.js";

describe("regression: evaluateImprovement over sample lists", () => {
  it("decides on the nearest-rank p50 and reports sample counts and p95", () => {
    const before = [100, 120, 110, 400, 105];
    const after = [90, 95, 300, 92, 91];
    const { next, results } = evaluateImprovement([{ name: "cell_p50_ms", before, after }], 1);
    expect(next).toBe("accept");
    expect(results[0]).toEqual({
      name: "cell_p50_ms", before: 110, after: 92, target: 110, delta: -18, met: true,
      samples: { before: 5, after: 5 }, p95: { before: 400, after: 300 },
    });
  });

  it("a noisy outlier in one sample does not decide the comparison", () => {
    const { next } = evaluateImprovement([{ name: "t", before: [10, 10, 10], after: [9, 9, 50] }], 0);
    expect(next).toBe("accept");
  });

  it("accepts a mixed row: a number side counts as one sample", () => {
    const { results } = evaluateImprovement([{ name: "t", before: 50, after: [40, 60, 45] }], 0);
    expect(results[0]).toMatchObject({ before: 50, after: 45, target: 50, met: true, samples: { before: 1, after: 3 }, p95: { before: 50, after: 60 } });
  });

  it("defaults the target to the before p50, and an explicit target still holds", () => {
    expect(evaluateImprovement([{ name: "t", before: [10, 20, 30], after: [21, 21, 21] }], 1)).toMatchObject({ next: "repair", results: [{ target: 20, met: false }] });
    expect(evaluateImprovement([{ name: "t", before: [10, 20, 30], after: [15], target: 12 }], 0)).toMatchObject({ next: "exhausted", results: [{ target: 12, met: false }] });
  });

  it("refuses empty, oversized and invalid sample lists", () => {
    const invalid: unknown[] = [[], [1, Number.NaN], [1, -1], [1, Number.POSITIVE_INFINITY], ["1"], new Array(MAX_IMPROVEMENT_SAMPLES + 1).fill(1)];
    for (const side of invalid) {
      expect(() => evaluateImprovement([{ name: "t", before: side as number[], after: 1 }], 0)).toThrow();
      expect(() => evaluateImprovement([{ name: "t", before: 1, after: side as number[] }], 0)).toThrow();
    }
    expect(() => evaluateImprovement([{ name: "t", before: new Array(MAX_IMPROVEMENT_SAMPLES).fill(1), after: 1 }], 0)).not.toThrow();
  });

  it("keeps number rows exactly as before: no samples or p95 fields", () => {
    const { results } = evaluateImprovement([{ name: "copies", before: 3, after: 1, target: 0 }], 1);
    expect(results[0]).toStrictEqual({ name: "copies", before: 3, after: 1, target: 0, delta: -2, met: false });
  });

  it("reduces with the shared nearest-rank percentile", () => {
    const samples = [7, 3, 9, 1, 5, 8];
    const { results } = evaluateImprovement([{ name: "t", before: samples, after: samples }], 0);
    expect(results[0]).toMatchObject({ before: percentile(samples, 50), p95: { before: percentile(samples, 95) } });
  });
});
