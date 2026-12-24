/**
 * regression: span emission builds each metric field by field (no scope rest-spread, identifier fields validated once per
 * distinct value). The emitted running/closed pair must be field-for-field what the scope-spread construction produced.
 */
import { describe, expect, it } from "vitest";
import { MAX_SUBAGENT_DEPTH } from "@builderforce/agent-loop";
import { beginWorkflowStage, workflowMetricOf, type WorkflowMetric, type WorkflowScope, type WorkflowStage } from "../../src/telemetry/workflowMetrics.js";

/** The construction this file replaced, kept verbatim as the reference. */
const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;
const OWNER_LABEL = /^[\p{L}\p{N}][\p{L}\p{N} ._:'-]{0,63}$/u;
function referenceIdentifiers(source: { executor?: unknown; parentRunId?: unknown; owner?: unknown; depth?: unknown }) {
  const id = (v: unknown) => typeof v === "string" && IDENTIFIER.test(v) ? v : undefined;
  const executor = id(source.executor);
  const parentRunId = id(source.parentRunId);
  const owner = typeof source.owner === "string" && OWNER_LABEL.test(source.owner) ? source.owner : undefined;
  const d = source.depth;
  const depth = typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= MAX_SUBAGENT_DEPTH ? d : undefined;
  return { ...(executor ? { executor } : {}), ...(parentRunId ? { parentRunId } : {}), ...(owner ? { owner } : {}), ...(depth !== undefined ? { depth } : {}) };
}
function referencePair(scope: WorkflowScope, stage: WorkflowStage, id: string, startedAt: number, endedAt: number, status: WorkflowMetric["status"], counters?: Record<string, number>): [WorkflowMetric, WorkflowMetric] {
  const { executor: _e, parentRunId: _p, owner: _o, depth: _d, ...rest } = scope;
  const metric: WorkflowMetric = { schemaVersion: 1, id, ...rest, ...referenceIdentifiers(scope), stage, status: "running", startedAt };
  return [metric, { ...metric, status, endedAt, durationMs: Math.max(0, endedAt - startedAt), ...(counters ? { counters } : {}) }];
}

function emit(scope: WorkflowScope, stage: WorkflowStage, status: Exclude<WorkflowMetric["status"], "running">, counters?: Record<string, number>): WorkflowMetric[] {
  const seen: WorkflowMetric[] = [];
  const times = [1_000, 1_250];
  const done = beginWorkflowStage({ workflow: (m) => { seen.push(m); } }, scope, stage, () => times.shift() ?? 1_250);
  done(status, counters);
  return seen;
}

const SCOPES: Array<[string, WorkflowScope]> = [
  ["bare", { runId: "run-1", entryPoint: "vsix", step: 0 }],
  ["no run id key", { entryPoint: "cloud", step: 3 }],
  ["undefined run id key", { runId: undefined, entryPoint: "cloud", step: 1 }],
  ["with operation", { runId: "run-1", entryPoint: "vsix", step: 2, operation: "store_save" }],
  ["full lineage", { runId: "run-2", entryPoint: "brain", step: 4, operation: "model_request", executor: "local-agent:claude", parentRunId: "run-1", depth: 2, owner: "Reviewer Ada" }],
  ["invalid identifiers dropped", { runId: "run-3", entryPoint: "brain", step: 5, executor: "has spaces/and/paths", parentRunId: "../etc/passwd", depth: 0, owner: "<script>" }],
  ["over-deep and fractional depth", { runId: "run-4", entryPoint: "brain", step: 6, depth: MAX_SUBAGENT_DEPTH + 1, owner: "Ünïcode Owner" }],
  ["fractional depth", { runId: "run-5", entryPoint: "brain", step: 7, depth: 1.5, executor: "kernel" }],
];

describe("regression: workflow span emission", () => {
  for (const [name, scope] of SCOPES) {
    it(`emits the same running/closed pair as the scope-spread construction (${name})`, () => {
      const counters = name === "bare" ? undefined : { calls: 2 };
      const [running, closed] = emit(scope, "settle", "completed", counters);
      const [refRunning, refClosed] = referencePair(scope, "settle", running!.id, 1_000, 1_250, "completed", counters);
      expect(running).toStrictEqual(refRunning);
      expect(closed).toStrictEqual(refClosed);
      expect(Object.keys(running!)).toEqual(Object.keys(refRunning));
      expect(Object.keys(closed!)).toEqual(Object.keys(refClosed));
    });
  }

  it("regression: a scope in another key order (the browser worker's { entryPoint, runId, step, operation }) emits equal values, in the canonical key order", () => {
    const scope: WorkflowScope = { entryPoint: "browser-worker", runId: "run-w", step: 2, operation: "model_request" };
    const [running, closed] = emit(scope, "kernel", "completed", { calls: 1 });
    const [refRunning, refClosed] = referencePair(scope, "kernel", running!.id, 1_000, 1_250, "completed", { calls: 1 });
    expect(running).toEqual(refRunning);
    expect(closed).toEqual(refClosed);
    expect(Object.keys(closed!)).toEqual(["schemaVersion", "id", "runId", "entryPoint", "step", "operation", "stage", "status", "startedAt", "endedAt", "durationMs", "counters"]);
  });

  it("re-validates when the identifier changes between spans (the memo holds one value, never a stale verdict)", () => {
    const valid = emit({ entryPoint: "brain", step: 0, executor: "kernel", owner: "Ada" }, "kernel", "failed");
    const invalid = emit({ entryPoint: "brain", step: 0, executor: "bad value", owner: "<b>" }, "kernel", "failed");
    const validAgain = emit({ entryPoint: "brain", step: 0, executor: "kernel", owner: "Ada" }, "kernel", "failed");
    expect(valid[1]).toMatchObject({ executor: "kernel", owner: "Ada", status: "failed" });
    expect(invalid[1]).not.toHaveProperty("executor");
    expect(invalid[1]).not.toHaveProperty("owner");
    expect(validAgain[1]).toMatchObject({ executor: "kernel", owner: "Ada" });
  });

  it("assigns one increasing id sequence across spans", () => {
    const a = emit({ entryPoint: "vsix", step: 0 }, "start", "completed");
    const b = emit({ entryPoint: "vsix", step: 0 }, "start", "completed");
    expect(a[0]!.id).toBe(a[1]!.id);
    const seq = (id: string) => Number(id.split(":")[1]);
    expect(seq(b[0]!.id)).toBe(seq(a[0]!.id) + 1);
  });

  it("still validates untrusted metrics on read: invalid identifier fields are dropped", () => {
    const read = workflowMetricOf({ schemaVersion: 1, id: "1:1", stage: "kernel", status: "running", step: 0, entryPoint: "vsix", startedAt: 1, executor: "bad value", parentRunId: "run-1", owner: "<b>", depth: 99 });
    expect(read).toStrictEqual({ schemaVersion: 1, id: "1:1", stage: "kernel", status: "running", step: 0, entryPoint: "vsix", startedAt: 1, parentRunId: "run-1" });
  });
});
