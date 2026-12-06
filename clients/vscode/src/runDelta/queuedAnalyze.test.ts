import { describe, expect, it, vi } from "vitest";
import type { PreparedDelta } from "./preparedPorts";
import { queuedAnalyze } from "./queuedAnalyze";

const prepared = {} as PreparedDelta;
const tier = { before: [], after: [] };

/** A scheduler whose gate is driven by the test: tasks wait until `runNext`. */
function gate(analyze: (root: string, p: PreparedDelta, s: AbortSignal) => Promise<typeof tier>) {
  const tasks: Array<(signal: AbortSignal) => Promise<void>> = [];
  return {
    scheduler: { analyze: vi.fn(analyze), queue: vi.fn((_root: string, run: (signal: AbortSignal) => Promise<void>) => { tasks.push(run); }) },
    /** Runs the (one) queued task; the gate keeps it, as it does when it requeues a task it stopped. */
    runNext: (signal: AbortSignal = new AbortController().signal) => tasks[0]!(signal),
    pending: () => tasks.length,
  };
}

describe("queuedAnalyze", () => {
  it("regression: goes through the L3 queue and resolves with the analyzers once the gate runs the task", async () => {
    const g = gate(async () => tier);
    const result = vi.fn();
    const promise = queuedAnalyze(g.scheduler)("/r", prepared, new AbortController().signal).then(result);
    expect(g.scheduler.queue).toHaveBeenCalledWith("/r", expect.any(Function));
    expect(g.scheduler.analyze).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(result).not.toHaveBeenCalled();
    await g.runNext();
    await promise;
    expect(result).toHaveBeenCalledWith(tier);
  });

  it("regression: the budget's abort ends the wait at once, and the task later gathered by the gate does nothing", async () => {
    const g = gate(async () => tier);
    const abort = new AbortController();
    const promise = queuedAnalyze(g.scheduler)("/r", prepared, abort.signal);
    abort.abort();
    await expect(promise).rejects.toThrow("session_delta_aborted");
    await g.runNext();
    expect(g.scheduler.analyze).not.toHaveBeenCalled();
  });

  it("rejects without queueing when already aborted", async () => {
    const g = gate(async () => tier);
    const abort = new AbortController();
    abort.abort();
    await expect(queuedAnalyze(g.scheduler)("/r", prepared, abort.signal)).rejects.toThrow("session_delta_aborted");
    expect(g.pending()).toBe(0);
  });

  it("rejects with the analyzers' failure", async () => {
    const g = gate(async () => { throw new Error("boom"); });
    const promise = queuedAnalyze(g.scheduler)("/r", prepared, new AbortController().signal);
    await g.runNext();
    await expect(promise).rejects.toThrow("boom");
  });

  it("regression: a task the gate stopped for typing is not the answer; its re-run is", async () => {
    let calls = 0;
    const g = gate(async () => { calls++; return tier; });
    const promise = queuedAnalyze(g.scheduler)("/r", prepared, new AbortController().signal);
    const yielded = new AbortController();
    yielded.abort();
    await g.runNext(yielded.signal);
    let settled = false;
    void promise.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await g.runNext();
    await promise;
    expect(calls).toBe(2);
  });
});
