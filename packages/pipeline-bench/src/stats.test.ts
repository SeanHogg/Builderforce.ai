import { describe, expect, it } from "vitest";
import { percentile } from "./stats.js";

describe("percentile", () => {
  it("returns the nearest-rank p50 and p95", () => {
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 95)).toBe(100);
  });

  it("is order-independent and ignores non-finite samples", () => {
    expect(percentile([3, Number.NaN, 1, 2], 50)).toBe(2);
  });

  it("reads 0 for no samples", () => {
    expect(percentile([], 95)).toBe(0);
  });

  it("clamps p to 0..100", () => {
    expect(percentile([1, 2, 3], 150)).toBe(3);
    expect(percentile([1, 2, 3], -5)).toBe(1);
  });
});
