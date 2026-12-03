import { describe, expect, it, vi } from "vitest";
import { lazyJudgement, lazySimilar, lazyStep, lazySymbols } from "./lazyReviewPorts";

describe("lazyStep", () => {
  it("opens nothing until asked, opens once however often it is asked, and reports what it opened to", async () => {
    const open = vi.fn(async () => ({ v: 1 }));
    const step = lazyStep(open);
    expect(step.opened()).toBe(false);
    expect(step.peek()).toBeUndefined();
    expect(open).not.toHaveBeenCalled();
    const [a, b] = await Promise.all([step.get(), step.get()]);
    expect(a).toBe(b);
    expect(open).toHaveBeenCalledTimes(1);
    expect(step.opened()).toBe(true);
    expect(step.peek()).toBe(a);
  });

  it("a failed open is the failure of every ask, never a second open", async () => {
    const open = vi.fn(async () => { throw new Error("no server"); });
    const step = lazyStep(open);
    await expect(step.get()).rejects.toThrow("no server");
    await expect(step.get()).rejects.toThrow("no server");
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("lazyJudgement", () => {
  it("opens the judge at its first call, passes the request through, and reports the models of the OPENED judge only", async () => {
    const real = { judge: vi.fn(async () => ({ invalid: 2 })), modelsUsed: () => ["m"] };
    const open = vi.fn(async () => real);
    const judge = lazyJudgement(lazyStep(open));
    expect(judge.modelsUsed()).toEqual([]);
    expect(open).not.toHaveBeenCalled();
    expect(await judge.judge({} as never)).toEqual({ invalid: 2 });
    expect(judge.modelsUsed()).toEqual(["m"]);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("fails a call, never answers an empty judgement, when no judge could be opened", async () => {
    const judge = lazyJudgement(lazyStep(async () => undefined));
    await expect(judge.judge({} as never)).rejects.toThrow(/no judgement port/);
  });
});

describe("lazySimilar", () => {
  it("opens the index at the first ask, and answers no pairs without one", async () => {
    const similar = vi.fn(async () => [{ a: "x", b: "y", similarity: 0.9 }]);
    const open = vi.fn(async () => ({ similar }));
    const port = lazySimilar(lazyStep(open), {} as never, "r1");
    expect(open).not.toHaveBeenCalled();
    expect(await port(["x", "y"], new Map([["x", "t"]]))).toHaveLength(1);
    expect(open).toHaveBeenCalledTimes(1);
    expect(await lazySimilar(lazyStep(async () => undefined), {} as never, "r1")(["x"], new Map())).toEqual([]);
  });
});

describe("lazySymbols", () => {
  it("opens at the first lookup: that one is a MISS (the regex extractor answers), the next uses the index", async () => {
    const open = vi.fn(async () => [{ path: "a.ts", symbols: [{ name: "indexed" }] }] as never);
    const symbols = lazySymbols(lazyStep(open), "");
    expect(open).not.toHaveBeenCalled();
    expect(symbols.symbolLookup("a.ts")).toBeUndefined();
    expect(open).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(symbols.symbolLookup("a.ts")).toEqual([{ name: "indexed" }]));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("a review that looks nothing up never opens the index", () => {
    const open = vi.fn(async () => []);
    lazySymbols(lazyStep(open), "sub");
    expect(open).not.toHaveBeenCalled();
  });
});
