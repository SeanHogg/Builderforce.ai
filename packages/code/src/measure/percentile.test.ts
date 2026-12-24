import { describe, expect, it } from "vitest";
import { nearestRank, percentile } from "./percentile.js";

describe("percentile (the one nearest-rank helper)", () => {
  it("returns the nearest-rank p50 and p95, order-independent, ignoring non-finite samples", () => {
    expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 50)).toBe(50);
    expect(percentile([100, 90, 80, 70, 60, 50, 40, 30, 20, 10], 95)).toBe(100);
    expect(percentile([3, Number.NaN, 1, 2], 50)).toBe(2);
  });

  it("reads 0 for no samples and clamps p to 0..100", () => {
    expect(percentile([], 95)).toBe(0);
    expect(percentile([1, 2, 3], 150)).toBe(3);
    expect(percentile([1, 2, 3], -5)).toBe(1);
  });

  it("nearestRank reads an already sorted sample without re-sorting it", () => {
    expect(nearestRank([1, 2, 3, 4], 50)).toBe(2);
    expect(nearestRank([], 50)).toBe(0);
  });
});
