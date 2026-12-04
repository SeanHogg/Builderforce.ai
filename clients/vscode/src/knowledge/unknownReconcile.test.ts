import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { realClock, UNKNOWN_RECONCILE_MS } from "./indexBudget";
import { UnknownReconcile } from "./unknownReconcile";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
afterEach(() => { vi.useRealTimers(); });

function make(over: { wouldList?: (paths: readonly string[]) => Promise<string[]>; disposed?: () => boolean } = {}) {
  const reconcile = vi.fn();
  const log = vi.fn();
  const unknown = new UnknownReconcile({ clock: realClock, reconcile, disposed: over.disposed ?? (() => false), log, ...(over.wouldList ? { wouldList: over.wouldList } : {}) });
  return { unknown, reconcile, log };
}

describe("UnknownReconcile", () => {
  it("regression: the first ask reconciles at once; a second inside the window waits for the window's end", async () => {
    const { unknown, reconcile } = make();
    await unknown.ask(["a.ts"]);
    expect(reconcile).toHaveBeenCalledTimes(1);
    await unknown.ask(["b.ts"]);
    expect(reconcile).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(UNKNOWN_RECONCILE_MS - 1);
    expect(reconcile).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2);
    expect(reconcile).toHaveBeenCalledTimes(2);
  });

  it("regression: later asks while one is waiting share that one reconcile", async () => {
    const { unknown, reconcile } = make();
    await unknown.ask(["a.ts"]);
    await unknown.ask(["b.ts"]);
    await unknown.ask(["c.ts"]);
    await unknown.ask(["d.ts"]);
    await vi.advanceTimersByTimeAsync(UNKNOWN_RECONCILE_MS + 1);
    expect(reconcile).toHaveBeenCalledTimes(2);
  });

  it("regression: an ask after the window has passed reconciles at once", async () => {
    const { unknown, reconcile } = make();
    await unknown.ask(["a.ts"]);
    await vi.advanceTimersByTimeAsync(UNKNOWN_RECONCILE_MS + 1);
    await unknown.ask(["b.ts"]);
    expect(reconcile).toHaveBeenCalledTimes(2);
  });

  it("regression: paths the plan would not list ask for nothing", async () => {
    const { unknown, reconcile } = make({ wouldList: async () => [] });
    await unknown.ask(["dist/x.js"]);
    expect(reconcile).not.toHaveBeenCalled();
  });

  it("regression: a failing wouldList falls back to every path (reconciles) and is logged", async () => {
    const failure = new Error("no listing");
    const { unknown, reconcile, log } = make({ wouldList: async () => { throw failure; } });
    await unknown.ask(["a.ts"]);
    expect(log).toHaveBeenCalledWith("would list", failure);
    expect(reconcile).toHaveBeenCalledTimes(1);
  });

  it("regression: dispose clears the waiting timer, so no reconcile fires afterwards", async () => {
    const { unknown, reconcile } = make();
    await unknown.ask(["a.ts"]);
    await unknown.ask(["b.ts"]);
    unknown.dispose();
    await vi.advanceTimersByTimeAsync(UNKNOWN_RECONCILE_MS * 2);
    expect(reconcile).toHaveBeenCalledTimes(1);
  });

  it("asks nothing of a disposed owner", async () => {
    const { unknown, reconcile } = make({ disposed: () => true });
    await unknown.ask(["a.ts"]);
    expect(reconcile).not.toHaveBeenCalled();
  });
});
