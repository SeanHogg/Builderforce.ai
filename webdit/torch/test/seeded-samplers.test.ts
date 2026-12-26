import { describe, expect, it } from "vitest";
import { rand, randn, seededGaussian, seededUniform } from "../src/index";

const first = (next: () => number, n: number): number[] => Array.from({ length: n }, next);

describe("seeded samplers", () => {
  it("regression: a seed draws the pinned uniform sequence, and seed 0 draws as 0x12345678", () => {
    const pinned = [455919406, 4042750857, 4036713555].map((v) => v / 4294967296);
    expect(first(seededUniform(0x12345678), 3)).toEqual(pinned);
    expect(first(seededUniform(0), 3)).toEqual(pinned);
    expect(first(seededUniform(1), 3)).toEqual([2693262067, 11749833, 2265367787].map((v) => v / 4294967296));
  });

  it("the gaussian is Box-Muller over the uniform, two draws a sample", () => {
    const u = seededUniform(5);
    const expected = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    expect(seededGaussian(5)()).toBe(expected);
  });

  it("rand and randn fill a tensor from the same samplers", () => {
    expect(Array.from(rand([2, 2], 9).data as Float32Array)).toEqual(first(seededUniform(9), 4).map(Math.fround));
    expect(Array.from(randn([3], 9).data as Float32Array)).toEqual(first(seededGaussian(9), 3).map(Math.fround));
  });

  it("without a seed the uniform is Math.random", () => {
    expect(seededUniform()).toBe(Math.random);
  });
});
