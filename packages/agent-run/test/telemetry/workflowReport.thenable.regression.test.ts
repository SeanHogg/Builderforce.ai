/**
 * regression: a workflow sink that answers with a NON-native thenable that rejects (no `catch` of its own) never surfaces an
 * unhandled rejection and never changes execution: the report adopts it into a native promise and catches it there.
 */
import { afterEach, describe, expect, it } from "vitest";
import { measureWorkflowSync, recordWorkflowSpan, type WorkflowMetric, type WorkflowSink } from "../../src/telemetry/workflowMetrics.js";

const SCOPE = { runId: "r1", entryPoint: "vscode", step: 0 };

/** A thenable that is not a Promise and has no `catch`: it rejects as soon as anyone subscribes. */
function rejectingThenable(calls: { then: number }) {
  return {
    then(_resolve: (value: unknown) => void, reject: (reason: unknown) => void) {
      calls.then += 1;
      reject(new Error("sink went away"));
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("regression: a rejecting non-native thenable from a workflow sink", () => {
  const unhandled: unknown[] = [];
  const listener = (reason: unknown) => { unhandled.push(reason); };
  process.on("unhandledRejection", listener);
  afterEach(() => { unhandled.length = 0; });

  it("is caught: no unhandled rejection, and the measured action's value is returned unchanged", async () => {
    const calls = { then: 0 };
    const seen: WorkflowMetric[] = [];
    const sink = { workflow: (metric: WorkflowMetric) => { seen.push(metric); return rejectingThenable(calls); } } as unknown as WorkflowSink;

    expect(measureWorkflowSync(sink, SCOPE, "kernel", () => 42)).toBe(42);
    recordWorkflowSpan(sink, SCOPE, "route", Date.now() - 5);
    await settle();

    // Both pairs (running + closed) reached the sink, and each answer was subscribed to (adopted), so its rejection was handled.
    expect(seen).toHaveLength(4);
    expect(calls.then).toBe(4);
    expect(unhandled).toEqual([]);
    process.off("unhandledRejection", listener);
  });
});
