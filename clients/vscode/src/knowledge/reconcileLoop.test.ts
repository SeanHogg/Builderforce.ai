import { describe, expect, it, vi } from "vitest";
import { ReconcileLoop } from "./reconcileLoop";

function make(over: { whenQuiet?: () => Promise<boolean>; disposed?: () => boolean } = {}) {
  let release: (() => void) | undefined;
  const once = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
  const settled = vi.fn();
  const log = vi.fn();
  const loop = new ReconcileLoop({ once, whenQuiet: over.whenQuiet ?? (async () => true), disposed: over.disposed ?? (() => false), log, settled });
  return { loop, once, settled, log, finish: () => release?.() };
}

describe("ReconcileLoop", () => {
  it("regression: a request while a cycle runs shares its promise and runs exactly one more cycle after it", async () => {
    const h = make();
    const a = h.loop.request();
    const b = h.loop.request();
    expect(b).toBe(a);
    expect(h.once).toHaveBeenCalledTimes(1);
    h.finish();
    await vi.waitFor(() => expect(h.once).toHaveBeenCalledTimes(2));
    h.finish();
    await a;
    expect(h.once).toHaveBeenCalledTimes(2);
    expect(h.settled).toHaveBeenCalledTimes(1);
    expect(h.loop.running).toBeUndefined();
  });

  it("regression: an aborted long pass makes the next cycle wait for quiet first, and a dispose there ends the loop without running it", async () => {
    let quiet = false;
    const h = make({ whenQuiet: async () => quiet });
    const run = h.loop.request();
    h.loop.passAborted();
    h.finish();
    await run;
    expect(h.once).toHaveBeenCalledTimes(1); // the rerun asked for quiet, got "disposed", and did not plan
    quiet = true;
    h.loop.request();
    await vi.waitFor(() => expect(h.once).toHaveBeenCalledTimes(2));
    h.finish();
  });

  it("a cycle that throws is logged, never rejects the loop", async () => {
    const log = vi.fn();
    const loop = new ReconcileLoop({ once: async () => { throw new Error("x"); }, whenQuiet: async () => true, disposed: () => false, log, settled: () => undefined });
    await expect(loop.request()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("reconcile", expect.any(Error));
  });

  it("asks nothing of a disposed owner", async () => {
    const h = make({ disposed: () => true });
    await h.loop.request();
    expect(h.once).not.toHaveBeenCalled();
  });
});
