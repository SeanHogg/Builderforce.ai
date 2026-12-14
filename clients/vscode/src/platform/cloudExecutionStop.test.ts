import { describe, expect, it, vi } from "vitest";
import { cancelOnStop, submittedExecutionId } from "./cloudExecutionStop";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("submittedExecutionId", () => {
  it("reads the started execution's id", () => {
    expect(submittedExecutionId(JSON.stringify({ execution: { id: 42, status: "pending" } }))).toBe(42);
    expect(submittedExecutionId(JSON.stringify({ id: 7 }))).toBe(7);
  });

  it("is none for an approval-gated submit, a non-JSON answer or a bad id", () => {
    expect(submittedExecutionId(JSON.stringify({ awaitingApproval: { approvalId: "a", taskId: 1 } }))).toBeUndefined();
    expect(submittedExecutionId("dispatched")).toBeUndefined();
    expect(submittedExecutionId(JSON.stringify({ execution: { id: "42" } }))).toBeUndefined();
    expect(submittedExecutionId(JSON.stringify({ id: -1 }))).toBeUndefined();
  });
});

describe("cancelOnStop", () => {
  const started = JSON.stringify({ execution: { id: 42 } });

  it("regression: the run's Stop cancels the cloud execution the run dispatched", () => {
    const stop = new AbortController();
    const cancel = vi.fn(async () => undefined);
    cancelOnStop(started, stop.signal, cancel, vi.fn());
    expect(cancel).not.toHaveBeenCalled();
    stop.abort();
    stop.abort();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(42);
  });

  it("cancels at once when the Stop landed while the submit was in flight", () => {
    const stop = new AbortController();
    stop.abort();
    const cancel = vi.fn(async () => undefined);
    cancelOnStop(started, stop.signal, cancel, vi.fn());
    expect(cancel).toHaveBeenCalledWith(42);
  });

  it("cancels nothing for a submit that started no execution, or a run with no Stop", () => {
    const stop = new AbortController();
    const cancel = vi.fn(async () => undefined);
    cancelOnStop(JSON.stringify({ awaitingApproval: { approvalId: "a", taskId: 1 } }), stop.signal, cancel, vi.fn());
    cancelOnStop(started, undefined, cancel, vi.fn());
    stop.abort();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("reports a failed cancel instead of swallowing it", async () => {
    const stop = new AbortController();
    const report = vi.fn();
    cancelOnStop(started, stop.signal, async () => { throw new Error("HTTP 409"); }, report);
    stop.abort();
    await flush();
    expect(report).toHaveBeenCalledWith(42, expect.any(Error));
  });
});
