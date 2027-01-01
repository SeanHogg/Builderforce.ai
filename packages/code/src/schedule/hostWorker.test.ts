import { describe, expect, it } from "vitest";
import { transferablesOf, workerSeam } from "./index.js";

describe("workerSeam", () => {
  it("starts the package's own worker until a host says how, and again once it no longer does", () => {
    const seam = workerSeam<string>(() => "own");
    expect(seam.spawn()).toBe("own");
    seam.set(() => "host");
    expect(seam.spawn()).toBe("host");
    seam.set(null);
    expect(seam.spawn()).toBe("own");
  });
});

describe("transferablesOf", () => {
  it("finds each buffer once, whether it is handed over by itself or under a typed array", () => {
    const shared = new Float32Array(2);
    const file = new ArrayBuffer(4);
    expect(transferablesOf({ file, lists: [{ a: shared }, { a: shared }], words: ["x"] })).toEqual([file, shared.buffer]);
  });

  it("looks as deep as it is told", () => {
    const deep = { a: { b: { c: { d: new Uint8Array(1) } } } };
    expect(transferablesOf(deep)).toEqual([]);
    expect(transferablesOf(deep, 5)).toHaveLength(1);
  });
});
