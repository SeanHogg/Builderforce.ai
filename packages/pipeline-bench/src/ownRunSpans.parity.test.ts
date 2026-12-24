/**
 * regression: the bench's read-back fallback (`ownRunSpans` + `runTraceOfMetrics`) and the trace the run DELIVERED are the same
 * trace for one run, timings aside. The delivered evidence is computed inside the terminal settle, so it never holds the terminal
 * `settle` stage span, the `outcome` span or a close-out that runs after it; and the collector keeps nothing that closes between a
 * non-terminal settle and the next tick (a paused tick's close-out). The fallback drops the same spans.
 */
import { describe, expect, it } from "vitest";
import type { Capability, PolicyGate, ToolSchema } from "@builderforce/agent-tools";
import type { CompactSpan } from "@builderforce/learned-routing";
import {
  openRun, runTraceOfMetrics,
  type CloseOutPort, type HumanAnswer, type ModelCompletion, type RunOutcomeRow, type RunPolicy, type RunPorts, type WorkflowMetric,
} from "@builderforce/agent-run";
import { ownRunSpans } from "./spanRows.js";

const POLICY: RunPolicy = {
  entryPoint: "vscode", toolScope: "chat-work", role: "general", levers: [], budgets: {}, inference: "hybrid", verify: "none", approvalGates: [],
  delegation: { requested: false, readsBeforeNudge: 6 },
};
const TASK = { prompt: "List the source folder, then answer.", dispatch: { source: "chat" as const } };
const GATES: PolicyGate[] = [{ id: "ask-first", tool: "exec", effect: "require-approval", reason: "needs a person" }];
const schemas = (names: readonly string[]): ToolSchema[] =>
  names.map((name) => ({ type: "function" as const, function: { name, description: "", parameters: { type: "object" as const } } }));

/** A span without its timings, as one comparable key; the two traces may list nested spans in a different order (close vs open). */
const keysOf = (spans: readonly CompactSpan[]) =>
  spans.map(({ ms: _ms, startedAt: _at, ...rest }) => JSON.stringify(rest, Object.keys(rest).sort())).sort();

/** A measuring host that keeps every metric it was sent and every outcome row. */
function host(complete: RunPorts["model"]["complete"], extra: Partial<RunPorts> = {}) {
  const metrics: WorkflowMetric[] = [];
  const rows: RunOutcomeRow[] = [];
  const ports: RunPorts = {
    model: { complete },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => undefined, outcome: (row) => { rows.push(row); }, workflow: (metric) => { metrics.push(metric); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    ...extra,
  };
  return { ports, metrics, rows };
}

const scripted = (script: ModelCompletion[], last: ModelCompletion) => {
  let n = 0;
  return async () => script[n++] ?? last;
};

/** The fallback rebuilt from the host's metrics must equal the trace the run delivered, timings aside. */
function expectParity(run: { metrics: WorkflowMetric[]; rows: RunOutcomeRow[] }) {
  const delivered = run.rows.at(-1)!.trace!;
  const fallback = runTraceOfMetrics(ownRunSpans(run.metrics), { invocations: delivered.invocations });
  expect(keysOf(fallback.spans)).toEqual(keysOf(delivered.spans));
  expect(fallback.invocations).toBe(delivered.invocations);
  return { delivered, fallback };
}

const closeOut: CloseOutPort = async () => undefined;

describe("regression: the fallback trace equals the delivered trace", () => {
  it("for one run, ignoring timings: the same spans, steps and invocations", async () => {
    const run = host(scripted([{ content: "", toolCalls: [{ id: "c1", name: "list_files", arguments: JSON.stringify({ path: "src" }) }] }], { content: "Listed src." }));
    const outcome = await openRun({ task: TASK, policy: POLICY, ports: run.ports });
    expect(outcome.kind).toBe("finished");
    // The read-back rows do hold what closed after the evidence; the fallback drops exactly those.
    expect(run.metrics.some((m) => m.stage === "outcome" && m.operation === undefined && m.status !== "running")).toBe(true);
    const { delivered, fallback } = expectParity(run);
    expect(fallback.steps).toBe(delivered.steps);
    expect(fallback.stepAttempts).toBe(delivered.stepAttempts);
  });

  it("across an approval pause with a close-out: the paused tick's settle and its `settled` close-out are in neither", async () => {
    const answers: HumanAnswer[] = [{ kind: "paused", approvalId: "a1" }, { kind: "answered", answer: "", approved: true }];
    const exec = (id: string): ModelCompletion => ({ content: "", toolCalls: [{ id, name: "exec", arguments: "{}" }] });
    const run = host(scripted([exec("x1"), exec("x1")], { content: "Ran it." }), {
      human: { ask: async () => ({ kind: "paused" }), approve: async () => answers.shift() ?? { kind: "answered", answer: "", approved: true } },
      platform: {
        closed: true, verbatimText: true, schemas: () => schemas(["exec"]),
        selection: { query: "", limit: 50, required: new Set<string>() }, execute: async () => ({ data: { ok: true } }),
      },
    });
    const policy = { ...POLICY, approvalGates: GATES };
    const paused = await openRun({ task: TASK, policy, ports: run.ports, surface: { closeOut } });
    expect(paused.kind).toBe("paused");
    // The close-out ran after the pause and was read back.
    expect(run.metrics.some((m) => m.operation === "close_out" && m.status !== "running")).toBe(true);
    await openRun({ task: TASK, policy, ports: run.ports, surface: { closeOut }, resume: paused.state });
    expectParity(run);
  });

  it("after a terminal failure with a close-out: the close-out runs after the evidence and is in neither", async () => {
    const run = host(async () => { throw new Error("the model is down"); });
    const failed = await openRun({ task: TASK, policy: POLICY, ports: run.ports, surface: { closeOut } });
    expect(failed.kind).toBe("failed");
    expect(run.metrics.some((m) => m.operation === "close_out" && m.status !== "running")).toBe(true);
    expectParity(run);
  });
});
