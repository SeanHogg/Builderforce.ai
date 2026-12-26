import { describe, expect, it } from "vitest";
import { mulberry32 } from "./fnv.js";

/** The first three draws as the 32-bit integers behind them. */
const draws = (seed: number): number[] => {
  const next = mulberry32(seed);
  return [next(), next(), next()].map((value) => value * 4294967296);
};

describe("mulberry32", () => {
  // Watermarks, seeded tensors and voice codebooks already made depend on these exact sequences.
  it("regression: every seed draws the pinned sequence", () => {
    expect(draws(0)).toEqual([1144304738, 1416247, 958946056]);
    expect(draws(1)).toEqual([2693262067, 11749833, 2265367787]);
    expect(draws(0x12345678)).toEqual([455919406, 4042750857, 4036713555]);
    expect(draws(0x5eed)).toEqual([3049564378, 1229806541, 4088390650]);
  });

  it("reads the seed as an unsigned 32-bit integer", () => {
    expect(draws(-1)).toEqual([3850105811, 813802916, 3073704848]);
    expect(draws(0xffffffff)).toEqual(draws(-1));
  });

  it("stays in [0, 1)", () => {
    const next = mulberry32(7);
    for (let i = 0; i < 1000; i += 1) {
      const value = next();
      expect(value >= 0 && value < 1).toBe(true);
    }
  });
});
