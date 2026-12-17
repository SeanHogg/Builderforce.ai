/**
 * Record mode's clean-run rule for the RUN's own error: a `stop` prompt's own abort reported as the run's error (the workforce settles
 * a stopped run as failed with agent-run's `RUN_CANCELLED_REASON`, "cancelled") is not a recording fault; any other run error is.
 */
import { describe, expect, it } from "vitest";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { recordingFault } from "./cli.js";
import type { BenchRecord } from "./report.js";

/** What the workforce bench driver writes as `run.error` for a stopped run: the kernel's cancelled-run reason. */
const WORKFORCE_CANCELLED = "cancelled";
const stopPrompt = benchPrompt({ id: "stop-midrun", stop: { afterToolCalls: 1 } });
const record = (error: string, aborted?: boolean): BenchRecord => ({
  run: benchRun({ promptId: "stop-midrun", error, turns: [{ role: "chat" }, { role: "chat" }] }), drift: [],
  ...(aborted !== undefined ? { stop: { aborted, toolCallsAtAbort: 1, requestsAfterAbort: 0 } } : {}),
});

describe("recordingFault — the run's own error", () => {
  it("regression: a stopped stop-prompt run whose run error is the Stop's abort is not a fault", () => {
    expect(recordingFault(record(WORKFORCE_CANCELLED, true), stopPrompt)).toBeUndefined();
    expect(recordingFault(record("Aborted", true), stopPrompt)).toBeUndefined();
    expect(recordingFault(record("This operation was aborted", true), stopPrompt)).toBeUndefined();
  });

  it("regression: the same abort run error is a fault when the Stop did not fire", () => {
    expect(recordingFault(record(WORKFORCE_CANCELLED, false), stopPrompt)).toBe(WORKFORCE_CANCELLED);
    expect(recordingFault(record(WORKFORCE_CANCELLED), stopPrompt)).toBe(WORKFORCE_CANCELLED);
  });

  it("regression: a non-abort run error on a stopped run is a fault", () => {
    expect(recordingFault(record("boom", true), stopPrompt)).toBe("boom");
    const withMemory = `${WORKFORCE_CANCELLED}; memory: recall failed`;
    expect(recordingFault(record(withMemory, true), stopPrompt)).toBe(withMemory);
  });

  it("regression: a non-stop prompt whose run error is cancelled is a fault", () => {
    expect(recordingFault(record(WORKFORCE_CANCELLED, true), benchPrompt())).toBe(WORKFORCE_CANCELLED);
  });

  it("regression: an exempt run abort still reports a turn's own fault", () => {
    const rec = record(WORKFORCE_CANCELLED, true);
    const faulty: BenchRecord = { ...rec, run: { ...rec.run, turns: [{ role: "chat", error: "pin mismatch" }] } };
    expect(recordingFault(faulty, stopPrompt)).toBe("pin mismatch");
  });
});
