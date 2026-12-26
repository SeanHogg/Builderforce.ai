/**
 * regression: a run in one kernel loop closes its only `kernel` span after everything inside it, so past the span cap that span was
 * the one dropped: the trace held no kernel time at all. The stage span now takes the place of the latest operation, and the trace
 * says it dropped one, so what is computed from a full trace reads unmeasured, never 0.
 */
import { describe, expect, it } from "vitest";
import { MAX_TRACE_SPANS, type CompactSpan } from "@builderforce/learned-routing";
import type { RunState } from "../../src/contract.js";
import { freshState } from "../../src/runState.js";
import { analyzeRunTrace, runTraceOf } from "../../src/telemetry/runTrace.js";
import { appendSpan } from "../../src/telemetry/spanCollector.js";
import { TEST_POLICY } from "../support/policyContext.js";

const operation = (n: number): CompactSpan => ({ stage: "kernel", op: "model_request", model: true, ms: 1, startedAt: n, step: n });
const kernel: CompactSpan = { stage: "kernel", ms: 9_000, startedAt: 0, step: 0 };
const dispatched = (n: number): CompactSpan => ({ stage: "dispatch", ms: 1, startedAt: n, step: n });

/** A state whose list holds the most spans it can. */
function full(make: (n: number) => CompactSpan = operation): RunState {
  const state = freshState(TEST_POLICY);
  for (let n = 0; n < MAX_TRACE_SPANS; n += 1) appendSpan(state, make(n));
  expect(state.spansDropped).toBeUndefined();
  return state;
}

describe("regression: the kernel span of a run past the span cap", () => {
  it("is kept in place of the latest operation, which is counted dropped", () => {
    const state = full();
    appendSpan(state, kernel);
    expect(state.spans).toHaveLength(MAX_TRACE_SPANS);
    expect(state.spans!.at(-1)).toEqual(kernel);
    expect(state.spans!.at(-2)).toEqual(operation(MAX_TRACE_SPANS - 2));
    expect(state.spansDropped).toBe(1);
  });

  it("an operation, or a stage span that closes per call, takes no other span's place", () => {
    for (const late of [operation(MAX_TRACE_SPANS), dispatched(MAX_TRACE_SPANS)]) {
      const state = full();
      const before = state.spans!.slice();
      appendSpan(state, late);
      expect(state.spans).toEqual(before);
      expect(state.spansDropped).toBe(1);
    }
  });

  it("a list with no operation left keeps what it holds and counts the span dropped", () => {
    const state = full(dispatched);
    appendSpan(state, kernel);
    expect(state.spans!.some((s) => s.stage === "kernel")).toBe(false);
    expect(state.spansDropped).toBe(1);
  });

  it("the orchestration time of that trace, and of a run still inside its kernel loop, is unmeasured", () => {
    const reasonOf = (state: RunState) => analyzeRunTrace(runTraceOf(state)!, { orchestrationP50Ms: 1 }).unmeasured
      .filter((u) => u.ruleId === "efficiency.orchestration-share").map((u) => u.reason);
    const cut = full();
    appendSpan(cut, kernel);
    expect(reasonOf(cut)).toEqual(["spans-dropped"]);
    const midRun = freshState(TEST_POLICY);
    for (const span of [{ stage: "start", ms: 4, startedAt: 0, step: 0 }, operation(5)] as CompactSpan[]) appendSpan(midRun, span);
    expect(reasonOf(midRun)).toEqual(["stage-span-missing"]);
  });
});
