import { afterEach, describe, expect, it, vi } from "vitest";
import { transferablesOf, workerSeam } from "./index.js";

describe("workerSeam", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("starts the package's own worker until a host says how, and again once it no longer does", () => {
    vi.stubGlobal("Worker", class {});
    const seam = workerSeam<string>(() => "own");
    expect(seam.spawn()).toBe("own");
    seam.set(() => "host");
    expect(seam.spawn()).toBe("host");
    seam.set(null);
    expect(seam.spawn()).toBe("own");
  });

  it("regression: a runtime without Worker has none of the package's own, and its way is not even tried; a host's still is", () => {
    vi.stubGlobal("Worker", undefined);
    const own = vi.fn(() => "own");
    const seam = workerSeam<string>(own);
    expect(seam.spawn()).toBeNull();
    expect(own).not.toHaveBeenCalled();
    seam.set(() => "host");
    expect(seam.spawn()).toBe("host");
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
