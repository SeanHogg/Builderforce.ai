import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { realClock } from "./indexBudget";
import { DEFER_MS, IndexQueue, PRIORITY, SliceRunner } from "./indexScheduler";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function harness(admitted: { value: boolean }) {
  const q = new IndexQueue();
  const work = vi.fn(async (_batch: string[]) => undefined);
  const onDeferred = vi.fn();
  const runner = new SliceRunner(q, { clock: realClock, pausedBy: () => undefined, work, admit: () => admitted.value, onDeferred });
  return { q, work, onDeferred, runner };
}

describe("the background indexer's heap gate (AE-G077)", () => {
  it("regression: a pass over the host heap budget is deferred, not run, keeps its queue, and runs when the host is under budget again", async () => {
    const admitted = { value: false };
    const { q, work, onDeferred, runner } = harness(admitted);
    for (const p of ["a", "b", "c"]) q.push(p, PRIORITY.rest);

    await runner.kick();
    expect(work).not.toHaveBeenCalled();
    expect(onDeferred).toHaveBeenCalledTimes(1);
    expect(q.size).toBe(3); // nothing was taken: the pass is deferred, not dropped

    // Still over budget when the reschedule fires: deferred again, still nothing run.
    await vi.advanceTimersByTimeAsync(DEFER_MS);
    expect(work).not.toHaveBeenCalled();
    expect(onDeferred).toHaveBeenCalledTimes(2);

    admitted.value = true;
    await vi.advanceTimersByTimeAsync(DEFER_MS + 50);
    expect(work.mock.calls.flat(2)).toEqual(["a", "b", "c"]);
    expect(q.size).toBe(0);
  });

  it("asks for a single reschedule however many kicks arrive while deferred", async () => {
    const admitted = { value: false };
    const { q, work, onDeferred, runner } = harness(admitted);
    q.push("a", PRIORITY.rest);
    await runner.kick();
    await runner.kick();
    await runner.kick();
    admitted.value = true;
    await vi.advanceTimersByTimeAsync(DEFER_MS + 50);
    expect(work).toHaveBeenCalledTimes(1);
    expect(onDeferred.mock.calls.length).toBe(3);
  });

  it("stop cancels the reschedule", async () => {
    const admitted = { value: false };
    const { q, work, runner } = harness(admitted);
    q.push("a", PRIORITY.rest);
    await runner.kick();
    runner.stop();
    admitted.value = true;
    await vi.advanceTimersByTimeAsync(DEFER_MS * 2);
    expect(work).not.toHaveBeenCalled();
  });

  it("without a gate every pass is admitted (the default)", async () => {
    const q = new IndexQueue();
    const work = vi.fn(async (_batch: string[]) => undefined);
    const runner = new SliceRunner(q, { clock: realClock, pausedBy: () => undefined, work, yieldTurn: async () => undefined });
    q.push("a", PRIORITY.rest);
    await runner.kick();
    expect(work).toHaveBeenCalledTimes(1);
  });
});
