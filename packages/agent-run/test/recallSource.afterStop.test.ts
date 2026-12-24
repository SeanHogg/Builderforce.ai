/** indexRecallSource: an index failure that lands after the run's Stop is reported, the Stop itself is silent. */
import { describe, expect, it, vi } from "vitest";
import { indexRecallSource, reportIndexFailureAfterStop, reportingRecall } from "../src/policy/context/recallSource.js";

function failingLater() {
  let fail!: (error: Error) => void;
  const index = { recall: vi.fn(() => new Promise<{ hits: never[] }>((_resolve, reject) => { fail = reject; })) };
  return { index, fail: (error: Error) => fail(error) };
}

describe("indexRecallSource after the run's Stop", () => {
  it("regression: an index failure after Stop goes to reportAfterStop, not the run's report", async () => {
    const { index, fail } = failingLater();
    const reportAfterStop = vi.fn();
    const runReport = vi.fn();
    const stop = new AbortController();
    const pending = reportingRecall(indexRecallSource(index, { deadlineMs: 5_000, reportAfterStop }), runReport)
      .recall({ query: "q", limit: 5, signal: stop.signal });
    stop.abort();
    await expect(pending).resolves.toEqual([]);
    expect(reportAfterStop).not.toHaveBeenCalled();
    fail(new Error("index died after stop"));
    await vi.waitFor(() => expect(reportAfterStop).toHaveBeenCalledWith(expect.objectContaining({ message: "index died after stop" })));
    expect(runReport).not.toHaveBeenCalled();
  });

  it("regression: a Stop whose search then answers reports nothing", async () => {
    let answer!: (value: { hits: never[] }) => void;
    const index = { recall: vi.fn(() => new Promise<{ hits: never[] }>((resolve) => { answer = resolve; })) };
    const reportAfterStop = vi.fn();
    const stop = new AbortController();
    const pending = indexRecallSource(index, { deadlineMs: 5_000, reportAfterStop }).recall({ query: "q", limit: 5, signal: stop.signal });
    stop.abort();
    await expect(pending).resolves.toEqual([]);
    answer({ hits: [] });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(reportAfterStop).not.toHaveBeenCalled();
  });

  it("the default reporter logs the failure", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = new Error("boom");
    reportIndexFailureAfterStop(error);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("knowledge index"), error);
    warn.mockRestore();
  });
});
