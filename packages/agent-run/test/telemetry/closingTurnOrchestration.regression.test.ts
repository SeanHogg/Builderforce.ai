/**
 * regression: a run's orchestration time, read off its own delivered trace.
 * - The forced closing turn (`model_synthesis`) is an operation of the `kernel` stage, but ran after the kernel span had closed. No
 *   stage span held it, so a finished run read as 0 ms or as unmeasured, by whether it began in the millisecond the kernel closed.
 * - A tool call runs inside the kernel span, so its `dispatch` span is the same time, not more of it.
 * - A sub-agent's spans are its own run's: they never enter its parent's trace.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { orchestrationMs } from "@builderforce/agent-tools/run-delta";
import { openRun, type ModelCompletion, type RunOutcomeRow, type RunPolicy, type RunPorts, type WorkflowMetric } from "../../src/index.js";
import { analyzeRunTrace } from "../../src/telemetry/runTrace.js";
import { collectSpans } from "../../src/telemetry/spanCollector.js";
import { beginWorkflowStage, workflowScope } from "../../src/telemetry/workflowMetrics.js";
import { freshState } from "../../src/runState.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const RULE = "efficiency.orchestration-share";
const MODEL_MS = 12;
const TOOL_MS = 25;
const REPEATS = 8;
const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
const write = (turn: number): ModelCompletion => ({ content: "", toolCalls: [{ id: `w${turn}`, name: "write_file", arguments: JSON.stringify({ path: `src/f${turn}.ts`, content: "a" }) }] });

interface Script { reply(turn: number): ModelCompletion; policy?: Partial<RunPolicy>; toolFails?: boolean; durable?: boolean }

/** One real run on a measuring host, with a model and a tool that take time. */
async function runOnce({ reply, policy, toolFails, durable }: Script) {
  let turn = 0;
  const rows: RunOutcomeRow[] = [];
  const metrics: WorkflowMetric[] = [];
  const ports: RunPorts = {
    model: { complete: async () => { await wait(MODEL_MS); return reply(turn += 1); } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined, ...(durable ? {} : { durable: false as const }) },
    events: { emit: () => undefined, outcome: (row) => { rows.push(row); }, workflow: (m) => { if (m.status !== "running") metrics.push(m); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    extensions: {
      schemas: () => schemas(["finish"]),
      handles: (name) => name === "finish",
      dispatch: async (_name, args) => ({ data: { ok: true }, control: { kind: "finish", summary: String(args.summary ?? "") } }),
    },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => { await wait(TOOL_MS); return toolFails ? { data: { ok: false, error: "EACCES" }, isError: true } : { data: { ok: true } }; },
    },
  };
  await openRun({ task: TEST_TASK, policy: { ...TEST_POLICY, ...policy }, ports });
  expect(rows).toHaveLength(1);
  return { trace: rows[0]!.trace!, metrics };
}

type Trace = Awaited<ReturnType<typeof runOnce>>["trace"];
const sum = (spans: Trace["spans"]) => spans.reduce((total, s) => total + s.ms, 0);
const own = (trace: Trace, stage: string) => trace.spans.filter((s) => s.stage === stage && !s.op);
const reasonsOf = (trace: Trace) => analyzeRunTrace(trace, { orchestrationP50Ms: 0 }).unmeasured.filter((u) => u.ruleId === RULE).map((u) => u.reason);

/** The orchestration time by hand: what the setup stages and the kernel loops took, less every model request (they run one by one). */
const byHand = (trace: Trace) => sum(["surface", "route", "start", "compose", "work", "opening", "kernel", "grade"].flatMap((stage) => own(trace, stage)))
  - sum(trace.spans.filter((s) => s.model));

const ENDINGS: [string, Script][] = [
  ["the step cap", { reply: (turn) => (turn < 3 ? write(turn) : { content: "I could not finish." }), policy: { budgets: { steps: 2 } } }],
  ["the step cap, a tick per step", { reply: (turn) => (turn < 3 ? write(turn) : { content: "I could not finish." }), policy: { budgets: { steps: 2 } }, durable: true }],
  ["the failure breaker", { reply: (turn) => (turn < 40 ? write(turn) : { content: "Stopped." }), toolFails: true }],
  ["an empty answer", { reply: (turn) => (turn === 1 ? write(turn) : turn < 6 ? { content: "" } : { content: "I could not finish." }), policy: { stallExhausted: "settle" } }],
];

describe("regression: a finished run that needed a closing turn is measured", () => {
  it.each(ENDINGS)("%s: every repeat, and never as 0", async (_name, script) => {
    for (let repeat = 0; repeat < REPEATS; repeat += 1) {
      const { trace } = await runOnce(script);
      const closing = trace.spans.find((s) => s.op === "model_synthesis")!;
      expect(closing).toBeDefined();
      const kernel = own(trace, "kernel").at(-1)!;
      expect(closing.startedAt).toBeGreaterThanOrEqual(kernel.startedAt);
      expect(closing.startedAt + closing.ms).toBeLessThanOrEqual(kernel.startedAt + kernel.ms);
      expect(reasonsOf(trace)).toEqual([]);
      // At least the first tool call's time (a timer may fire a millisecond early).
      expect(orchestrationMs(trace)).toBeGreaterThanOrEqual(TOOL_MS - 1);
      expect(orchestrationMs(trace)).toBe(byHand(trace));
    }
  }, 60_000);
});

describe("regression: a tool call inside the kernel loop is counted once", () => {
  it("the dispatch and finish spans lie inside the kernel span and add nothing to the total", async () => {
    // The run ends by the `finish` tool, so its finish gate runs (`finish`), itself inside no tool call.
    const finish: ModelCompletion = { content: "", toolCalls: [{ id: "end", name: "finish", arguments: JSON.stringify({ summary: "Wrote both files." }) }] };
    const { trace } = await runOnce({ reply: (turn) => (turn < 3 ? write(turn) : finish) });
    const kernel = own(trace, "kernel");
    expect(kernel).toHaveLength(1);
    expect(own(trace, "dispatch")).toHaveLength(3);
    expect(own(trace, "finish")).toHaveLength(1);
    for (const inner of [...own(trace, "dispatch"), ...own(trace, "finish")]) {
      expect(inner.startedAt).toBeGreaterThanOrEqual(kernel[0]!.startedAt);
      expect(inner.startedAt + inner.ms).toBeLessThanOrEqual(kernel[0]!.startedAt + kernel[0]!.ms);
    }
    expect(orchestrationMs(trace)).toBe(byHand(trace));
  });
});

describe("a sub-agent's spans", () => {
  it("stay out of its parent's orchestration time, though both share one sink", () => {
    let clock = 0;
    const now = () => clock;
    const parent = workflowScope({ task: { ...TEST_TASK, runId: "parent" }, policy: TEST_POLICY });
    const child = { ...parent, runId: "child", parentRunId: "parent", depth: 1 };
    const spans = collectSpans({ emit: () => undefined, workflow: () => undefined }, parent, now);
    const state = freshState(TEST_POLICY);
    spans.attach(state);
    /** One span of `ms`, around what `inside` does. */
    const span = (scope: typeof parent, stage: "kernel" | "dispatch", ms: number, inside: () => void = () => undefined, operation?: "model_request") => {
      const done = beginWorkflowStage(spans.events, { ...scope, ...(operation ? { operation } : {}) }, stage, now);
      inside();
      clock += ms;
      done();
    };
    span(parent, "kernel", 30, () => {
      span(parent, "kernel", 100, undefined, "model_request");
      // The child runs inside the parent's tool call: its loop and its model time are that call's time.
      span(parent, "dispatch", 10, () => span(child, "kernel", 5, () => span(child, "kernel", 200, undefined, "model_request")));
    });
    expect(state.spans).toHaveLength(3);
    expect(orchestrationMs({ spans: state.spans! })).toBe(30 + 10 + 5 + 200);
  });
});
