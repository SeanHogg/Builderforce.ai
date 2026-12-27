/**
 * regression: a kernel turn's preparation is measured. Every turn holds ONE `kernel.tool_selection`, ONE `kernel.turn_compaction`
 * and ONE `kernel.turn_decision`, each nested inside its tick's top-level `kernel` span (one per tick, each tick counted an invocation), declared `per: 'turn'` in the
 * registry and held to the run's turn count, so an ordinary run reports no efficiency error for them. The top-level `kernel`
 * span already covers their time: the orchestration total sums top-level spans only, so the new spans are never counted twice.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { orchestrationMs } from "@builderforce/agent-tools/run-delta";
import { openRun, type ModelCompletion, type RunOutcomeRow, type RunPorts, type WorkflowMetric } from "../../src/index.js";
import { WORKFLOW_OPERATION_DEFS, workflowOperationScopes } from "../../src/telemetry/workflowRegistry.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const NEW_OPERATIONS = ["tool_selection", "turn_compaction", "turn_decision"] as const;

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

/** A measuring host that keeps the outcome rows and every closed workflow metric. */
function host(script: ModelCompletion[]) {
  let n = 0;
  const rows: RunOutcomeRow[] = [];
  const metrics: WorkflowMetric[] = [];
  const ports: RunPorts = {
    model: { complete: async () => script[n++] ?? { content: "Done." } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => undefined, outcome: (row) => { rows.push(row); }, workflow: (m) => { if (m.status !== "running") metrics.push(m); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
  return { ports, rows, metrics, models: () => n };
}

/** A two-turn run: one tool call, then the answer. */
async function twoTurnRun() {
  const run = host([call("w1", "write_file", { path: "src/a.ts", content: "a" }), { content: "Wrote src/a.ts." }]);
  const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
  expect(outcome.kind).toBe("finished");
  expect(run.models()).toBe(2);
  return run;
}

describe("regression: the kernel's per-turn operations are measured", () => {
  it("declares each new operation under the kernel stage, once per turn", () => {
    const scopes = workflowOperationScopes();
    for (const op of NEW_OPERATIONS) {
      expect(WORKFLOW_OPERATION_DEFS[op]).toEqual({ stage: "kernel", per: "turn" });
      expect(scopes[`kernel.${op}`]).toBe("turn");
    }
  });

  it("a two-turn run's collected trace holds each new operation once per turn, and no efficiency error", async () => {
    const run = await twoTurnRun();
    const row = run.rows[0]!;
    const trace = row.trace!;
    expect(trace.turns).toBe(2);
    for (const op of NEW_OPERATIONS) {
      const spans = trace.spans.filter((s) => s.stage === "kernel" && s.op === op);
      expect(spans.map((s) => s.step), op).toEqual([0, 1]);
      expect(spans.every((s) => s.model !== true), op).toBe(true);
    }
    expect(trace.spans.filter((s) => s.stage === "kernel" && s.op === "model_request")).toHaveLength(2);
    // Within a turn: the selection, then the compaction, then the decision, then the request.
    for (const step of [0, 1]) {
      const order = trace.spans.filter((s) => s.stage === "kernel" && s.op && s.step === step)
        .sort((a, b) => a.startedAt - b.startedAt).map((s) => s.op);
      expect(order, `step ${step}`).toEqual(["tool_selection", "turn_compaction", "turn_decision", "model_request"]);
    }
    const errors = (row.efficiency?.findings ?? []).filter((f) => f.severity === "error");
    expect(errors).toEqual([]);
    expect(row.efficiency?.measured).toEqual(expect.arrayContaining(["efficiency.cardinality-exceeded", "efficiency.undeclared-operation"]));
  });

  it("each new span lies inside its own tick's top-level kernel span, and only those top-level spans are summed by the orchestration total", async () => {
    const run = await twoTurnRun();
    const trace = run.rows[0]!.trace!;
    // One top-level span per tick, and the in-process loop ticks once per turn.
    const kernel = run.metrics.filter((m) => m.stage === "kernel" && !m.operation);
    expect(trace.invocations).toBe(2);
    expect(kernel).toHaveLength(trace.invocations!);
    for (const op of NEW_OPERATIONS) {
      const spans = run.metrics.filter((m) => m.stage === "kernel" && m.operation === op);
      expect(spans.map((m) => m.step), op).toEqual([0, 1]);
      for (const inner of spans) {
        // Paired by step (each tick here advances one), never by time alone: adjacent ticks can share a boundary millisecond.
        const outer = kernel.filter((m) => m.step === inner.step);
        expect(outer, `${op} step ${inner.step}`).toHaveLength(1);
        expect(inner.startedAt).toBeGreaterThanOrEqual(outer[0]!.startedAt);
        expect(inner.endedAt!).toBeLessThanOrEqual(outer[0]!.endedAt!);
      }
    }
    // Not double-counted: the orchestration total over the trace equals the same total with the new spans removed.
    const without = { spans: trace.spans.filter((s) => !(s.stage === "kernel" && (NEW_OPERATIONS as readonly string[]).includes(s.op ?? ""))) };
    expect(orchestrationMs(trace)).toBe(orchestrationMs(without));
  });
});
