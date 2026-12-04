import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbortedError, rejectOnAbort, withCancelGrace } from "./abortable";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("rejectOnAbort", () => {
  it("passes the work's result through while the signal is quiet", async () => {
    await expect(rejectOnAbort(Promise.resolve(5), new AbortController().signal)).resolves.toBe(5);
  });

  it("rejects at once on abort and tells the caller to stop what it started", async () => {
    const abort = new AbortController();
    const onAbort = vi.fn();
    const result = rejectOnAbort(new Promise<number>(() => undefined), abort.signal, onAbort);
    abort.abort();
    await expect(result).rejects.toBeInstanceOf(AbortedError);
    expect(onAbort).toHaveBeenCalledOnce();
  });

  it("rejects immediately for a signal that is already aborted", async () => {
    const abort = new AbortController();
    abort.abort();
    await expect(rejectOnAbort(Promise.resolve(1), abort.signal)).rejects.toBeInstanceOf(AbortedError);
  });
});

describe("withCancelGrace", () => {
  it("does not time out a turn that is never cancelled", async () => {
    const onTimeout = vi.fn();
    const done = withCancelGrace(new Promise<string>((r) => setTimeout(() => r("done"), 60_000)), new AbortController().signal, 10_000, onTimeout, "timeout");
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(done).resolves.toBe("done");
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("waits the grace after a cancel, then stops the process and settles as the timeout value", async () => {
    const abort = new AbortController();
    const onTimeout = vi.fn();
    const done = withCancelGrace(new Promise<string>(() => undefined), abort.signal, 10_000, onTimeout, "cancelled");
    abort.abort();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(onTimeout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onTimeout).toHaveBeenCalledOnce();
    await expect(done).resolves.toBe("cancelled");
  });

  it("settles with the work's own result when it ends within the grace", async () => {
    const abort = new AbortController();
    const onTimeout = vi.fn();
    const done = withCancelGrace(new Promise<string>((r) => setTimeout(() => r("end_turn"), 2_000)), abort.signal, 10_000, onTimeout, "cancelled");
    abort.abort();
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(done).resolves.toBe("end_turn");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
