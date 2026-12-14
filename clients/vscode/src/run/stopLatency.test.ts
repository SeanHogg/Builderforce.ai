import { afterEach, describe, expect, it, vi } from "vitest";
import { WORKFLOW_OPERATIONS, type WorkflowMetric } from "@builderforce/agent-run";
import { createStopLatency, STOP_SETTLE_LIMIT_MS } from "./stopLatency";

function harness(busyKeys: Set<number>) {
  const spans: Array<{ key: number; metric: WorkflowMetric }> = [];
  let clock = 1_000;
  const latency = createStopLatency({
    busy: (key) => busyKeys.has(key),
    // Each span is reported opened (`running`) then closed: the closed one carries the measurement.
    sink: (key) => ({ workflow: (metric) => void (metric.status !== "running" && spans.push({ key, metric })) }),
    now: () => clock,
  });
  return { latency, spans, advance: (ms: number) => void (clock += ms) };
}

afterEach(() => vi.useRealTimers());

describe("stopLatency", () => {
  it("maps user_stop to the finish stage", () => {
    expect(WORKFLOW_OPERATIONS.user_stop).toBe("finish");
  });

  it("records ONE finish.user_stop span from the press until the tree is quiet", () => {
    const busy = new Set([7]);
    const { latency, spans, advance } = harness(busy);
    latency.noteRun(7, "run-7");
    latency.stopped(7);
    latency.stopped(7); // a second press is the same stop
    advance(250);
    latency.changed(); // still busy: nothing yet
    expect(spans).toHaveLength(0);
    busy.delete(7);
    latency.changed();
    latency.changed();
    expect(spans).toHaveLength(1);
    expect(spans[0]!.key).toBe(7);
    expect(spans[0]!.metric).toMatchObject({ stage: "finish", operation: "user_stop", status: "completed", runId: "run-7", durationMs: 250 });
  });

  it("records nothing for a Stop on a key with nothing working", () => {
    const { latency, spans } = harness(new Set());
    latency.stopped(3);
    latency.changed();
    expect(spans).toHaveLength(0);
  });

  it("records `failed` when the tree is still working after the limit", () => {
    vi.useFakeTimers();
    const { latency, spans } = harness(new Set([5]));
    latency.stopped(5);
    vi.advanceTimersByTime(STOP_SETTLE_LIMIT_MS);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.metric).toMatchObject({ operation: "user_stop", status: "failed" });
  });

  it("dispose drops every pending Stop without recording", () => {
    vi.useFakeTimers();
    const { latency, spans } = harness(new Set([5]));
    latency.stopped(5);
    latency.dispose();
    vi.advanceTimersByTime(STOP_SETTLE_LIMIT_MS);
    expect(spans).toHaveLength(0);
  });
});
