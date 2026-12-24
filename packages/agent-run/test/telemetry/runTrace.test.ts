/**
 * The run's trace and the efficiency rules over it: the counts come from the run's own counters (absent, never 0, when it cannot
 * vouch for them), the terminal settle attaches the trace and its report to the ONE outcome row, and a durable host's re-entry
 * (one `start` and one `compose` per tick) is within the registry's `invocation` scope.
 */
import { describe, expect, it } from "vitest";
import { MAX_TRACE_SPANS, type CompactSpan } from "@builderforce/learned-routing";
import type { ModelCompletion, RunEvent, RunOutcomeRow, RunPorts, RunState } from "../../src/contract.js";
import { runAgent } from "../../src/runAgent.js";
import { freshState } from "../../src/runState.js";
import { analyzeRunTrace, failedEfficiencyRules, runEvidenceOf, runTraceOf, runTraceOfMetrics, stepScopeCount, stepsEntered } from "../../src/telemetry/runTrace.js";
import { tallyDispatchStarted, tallyRetriedRequest, tallyTurnAsked, freshTally, resumeTally } from "../../src/telemetry/runTally.js";
import type { WorkflowMetric } from "../../src/telemetry/workflowMetrics.js";
import { TEST_POLICY } from "../support/policyContext.js";

const TASK = { prompt: "Do the work.", dispatch: { source: "chat" as const } };
const span = (over: Partial<CompactSpan> = {}): CompactSpan => ({ stage: "kernel", ms: 1, startedAt: 0, step: 0, ...over });
const withSpans = (spans: CompactSpan[], over: Partial<RunState> = {}): RunState => ({ ...freshState(TEST_POLICY), spans, ...over });

describe("stepsEntered", () => {
  it("is the settled step, or one past the last step a turn-scoped span was made in", () => {
    expect(stepsEntered([], 3)).toBe(3);
    expect(stepsEntered([span({ op: "model_request", step: 0 })], 0)).toBe(1);
    expect(stepsEntered([span({ op: "model_request", step: 4 }), span({ step: 9 })], 2)).toBe(5);
  });
});

describe("runTraceOf", () => {
  it("is undefined when the host measured no spans", () => {
    expect(runTraceOf(freshState(TEST_POLICY))).toBeUndefined();
  });

  it("reads every count from the run's own counters", () => {
    const s = withSpans([span({ op: "model_request" })], { step: 3, invocations: 2, spansDropped: 4 });
    s.telemetry = { ...freshTally(), toolCalls: 3, turns: 1, callsDispatched: 5 };
    // A covered-read stub passed the dispatch door, so `callsDispatched` already counts it: never added a second time.
    s.reads = { ...(s.reads ?? {}), stubCount: 2 } as RunState["reads"];
    expect(runTraceOf(s)).toEqual({ spans: s.spans, steps: 3, stepAttempts: 3, turns: 1, calls: 5, invocations: 2, spansDropped: 4 });
  });

  it("regression: a one-step run that took two invocations reports its REAL steps; the attempts ride beside them", () => {
    const s = withSpans([span({ op: "model_request" })], { step: 1, invocations: 2, telemetry: freshTally() });
    expect(runTraceOf(s)).toMatchObject({ steps: 1, stepAttempts: 2, invocations: 2 });
  });

  it("leaves turns and calls absent (unmeasured, never 0) when the tally is partial or predates the turn count", () => {
    const partial = withSpans([], { telemetry: { ...freshTally(), partial: true } });
    expect(runTraceOf(partial)).not.toHaveProperty("turns");
    expect(runTraceOf(partial)).not.toHaveProperty("calls");
    const legacy = withSpans([], { telemetry: { ...freshTally(), turns: undefined } });
    expect(runTraceOf(legacy)).not.toHaveProperty("turns");
  });

  it("leaves calls absent on a tally that predates the dispatch-start count", () => {
    const legacy = withSpans([], { telemetry: { ...freshTally(), callsDispatched: undefined } });
    expect(runTraceOf(legacy)).not.toHaveProperty("calls");
    expect(resumeTally({ ...freshTally(), callsDispatched: undefined })).not.toHaveProperty("callsDispatched");
  });

  it("tallyDispatchStarted counts on a tally that keeps the count and leaves a legacy tally's absent", () => {
    const t = freshTally();
    tallyDispatchStarted(t);
    expect(t.callsDispatched).toBe(1);
    const legacy = { ...freshTally(), callsDispatched: undefined };
    tallyDispatchStarted(legacy);
    expect(legacy.callsDispatched).toBeUndefined();
  });
});

describe("stepScopeCount", () => {
  it("is the step attempts: max(steps, invocations), and absent when the steps are unmeasured", () => {
    expect(stepScopeCount(3, 2)).toBe(3);
    expect(stepScopeCount(1, 2)).toBe(2);
    expect(stepScopeCount(4, undefined)).toBe(4);
    expect(stepScopeCount(undefined, 5)).toBeUndefined();
  });

  it("regression: a tick retried at the SAME step re-runs a step-scoped stage without an error; doubled in ONE tick it is still one", () => {
    const finishAt0 = [span({ stage: "finish", step: 0 }), span({ stage: "finish", step: 0, startedAt: 1 })];
    const cardinality = (s: RunState) => failedEfficiencyRules(analyzeRunTrace(runTraceOf(s)!)).filter((f) => f.ruleId === "efficiency.cardinality-exceeded").map((f) => f.location);
    expect(cardinality(withSpans(finishAt0, { step: 1, invocations: 2, telemetry: freshTally() }))).not.toContain("finish");
    expect(cardinality(withSpans(finishAt0, { step: 1, invocations: 1, telemetry: freshTally() }))).toContain("finish");
  });

  it("the read-back trace holds `step` to the same count (the bench fallback), its `steps` still the real count", () => {
    const m = (step: number, startedAt: number) =>
      ({ schemaVersion: 1, id: `${step}${startedAt}`, entryPoint: "cloud", step, stage: "kernel", operation: "model_request", status: "completed", startedAt, durationMs: 5 }) as WorkflowMetric;
    const trace = runTraceOfMetrics([m(0, 10)], { invocations: 3 });
    expect(trace.steps).toBe(1);
    expect(trace.stepAttempts).toBe(3);
    // A host that counted the attempts itself keeps its own count.
    expect(runTraceOfMetrics([m(0, 10)], { invocations: 3, stepAttempts: 5 }).stepAttempts).toBe(5);
  });

  it("copies the spans: a later append does not change a delivered trace", () => {
    const s = withSpans([span()]);
    const trace = runTraceOf(s)!;
    s.spans!.push(span({ step: 1 }));
    expect(trace.spans).toHaveLength(1);
  });
});

describe("regression: a turn's retried model request (cascade failover, coder re-ask) is counted, not read as a duplicate", () => {
  const twoRequests = [span({ op: "model_request", step: 0 }), span({ op: "model_request", step: 0, startedAt: 1 })];
  const cardinalityAt = (s: RunState) =>
    analyzeRunTrace(runTraceOf(s)!).findings.filter((f) => f.severity === "error" && f.ruleId === "efficiency.cardinality-exceeded").map((f) => f.location);

  it("the turn-scope count is the turns asked plus the requests retried inside them", () => {
    const s = withSpans(twoRequests, { step: 1, invocations: 1, telemetry: { ...freshTally(), turns: 1, retriedRequests: 1 } });
    expect(runTraceOf(s)?.turns).toBe(2);
    expect(cardinalityAt(s)).not.toContain("kernel.model_request");
  });

  it("a second request nothing counted is still an error", () => {
    const s = withSpans(twoRequests, { step: 1, invocations: 1, telemetry: { ...freshTally(), turns: 1 } });
    expect(cardinalityAt(s)).toContain("kernel.model_request");
  });

  it("a tally that predates the retried count leaves the turn-scope count absent (unmeasured, never a floor)", () => {
    const legacy = withSpans(twoRequests, { telemetry: { ...freshTally(), turns: 1, retriedRequests: undefined } });
    expect(runTraceOf(legacy)).not.toHaveProperty("turns");
  });

  it("tallyRetriedRequest counts on a tally that keeps the count and leaves a legacy tally's absent", () => {
    const t = freshTally();
    tallyRetriedRequest(t);
    expect(t.retriedRequests).toBe(1);
    const legacy = { ...freshTally(), retriedRequests: undefined };
    tallyRetriedRequest(legacy);
    expect(legacy.retriedRequests).toBeUndefined();
    expect(resumeTally({ ...freshTally(), retriedRequests: undefined })).not.toHaveProperty("retriedRequests");
  });
});

describe("tallyTurnAsked", () => {
  it("counts a turn on a tally that keeps the count, and leaves a legacy tally's absent", () => {
    const t = freshTally();
    tallyTurnAsked(t);
    expect(t.turns).toBe(1);
    const legacy = { ...freshTally(), turns: undefined };
    tallyTurnAsked(legacy);
    expect(legacy.turns).toBeUndefined();
  });
});

describe("analyzeRunTrace", () => {
  it("reports a span repeated past its scope, and an operation the registry does not declare", () => {
    const report = analyzeRunTrace({ spans: [span({ stage: "route" }), span({ stage: "route" }), span({ stage: "kernel", op: "not_declared" })], steps: 1, turns: 1, calls: 0, invocations: 1 });
    expect(failedEfficiencyRules(report)).toEqual(expect.arrayContaining([
      { ruleId: "efficiency.cardinality-exceeded", location: "route" },
      { ruleId: "efficiency.undeclared-operation", location: "kernel.not_declared" },
    ]));
  });

  it("reports a rule whose count is absent as unmeasured, never passed", () => {
    const report = analyzeRunTrace({ spans: [span({ op: "model_request" })] });
    expect(report.findings).toEqual([]);
    expect(report.unmeasured.some((u) => u.ruleId === "efficiency.cardinality-exceeded")).toBe(true);
  });
});

describe("runTraceOfMetrics", () => {
  it("builds the trace from read-back metrics: closed spans only, in start order, timed from the first", () => {
    const m = (stage: string, startedAt: number, status: WorkflowMetric["status"] = "completed") =>
      ({ schemaVersion: 1, id: stage + startedAt, entryPoint: "cloud", step: 0, stage, status, startedAt, durationMs: 5 }) as WorkflowMetric;
    const trace = runTraceOfMetrics([m("kernel", 120), m("start", 100), m("kernel", 130, "running")], { invocations: 1 });
    // No model span proves a step was entered: `steps` is ABSENT (unmeasured), never 0.
    expect(trace).toEqual({ invocations: 1, spans: [{ stage: "start", ms: 5, startedAt: 0, step: 0 }, { stage: "kernel", ms: 5, startedAt: 20, step: 0 }] });
  });

  it("regression: a model span proves the steps it was made in", () => {
    const m = (operation: string | undefined, step: number, startedAt: number) =>
      ({ schemaVersion: 1, id: `${step}${startedAt}`, entryPoint: "cloud", step, stage: "kernel", ...(operation ? { operation } : {}), status: "completed", startedAt, durationMs: 5 }) as WorkflowMetric;
    expect(runTraceOfMetrics([m("model_request", 0, 10), m("model_request", 2, 30)]).steps).toBe(3);
    expect(runTraceOfMetrics([m("model_request", 0, 10)], { steps: 7 }).steps).toBe(7);
  });

  it("regression: past the span cap a read-back metric is counted dropped, never kept (the collector's own append)", () => {
    const m = (startedAt: number) => ({ schemaVersion: 1, id: `k${startedAt}`, entryPoint: "cloud", step: 0, stage: "kernel", status: "completed", startedAt, durationMs: 1 }) as WorkflowMetric;
    const trace = runTraceOfMetrics(Array.from({ length: MAX_TRACE_SPANS + 3 }, (_, k) => m(k)));
    expect(trace.spans).toHaveLength(MAX_TRACE_SPANS);
    expect(trace.spansDropped).toBe(3);
  });
});

function host(turns: ModelCompletion[], opts: { inline?: boolean; workflow?: boolean } = {}) {
  const events: RunEvent[] = [];
  const rows: RunOutcomeRow[] = [];
  let saved: RunState | undefined;
  let i = 0;
  const ports: RunPorts = {
    model: { complete: async () => turns[Math.min(i++, turns.length - 1)]! },
    capabilities: { capabilities: new Set() },
    store: { load: () => saved, save: (s) => { saved = opts.inline ? s : JSON.parse(JSON.stringify(s)) as RunState; } },
    events: {
      emit: (e) => { events.push(e); },
      outcome: (r) => { rows.push(r); },
      ...(opts.workflow === false ? {} : { workflow: () => undefined }),
    },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  };
  return { ports, events, rows, saved: () => saved };
}

/** `n` dispatched tool turns, then an answer. */
const toolTurns = (n: number): ModelCompletion[] => [
  ...Array.from({ length: n }, (_, k): ModelCompletion => ({ content: "", toolCalls: [{ id: `c${k}`, name: "list_files", arguments: JSON.stringify({ path: `dir${k}` }) }] })),
  { content: "done" },
];

async function ticked(run: ReturnType<typeof host>, ticks = 40) {
  let outcome = await runAgent({ task: TASK, policy: TEST_POLICY, ports: run.ports, maxSteps: 1 });
  for (let tick = 1; outcome.kind === "yielded" && tick < ticks; tick += 1) {
    outcome = await runAgent({ task: TASK, policy: TEST_POLICY, ports: run.ports, resume: run.saved(), maxSteps: 1 });
  }
  return outcome;
}

const shape = (trace: RunOutcomeRow["trace"]) => trace?.spans.map((s) => [s.stage, s.op, s.step, s.model]);

describe("the terminal settle attaches the trace and its efficiency report", () => {
  it("a measured run's ONE outcome row carries both; the efficiency report is the analyzer's over that trace", async () => {
    const run = host(toolTurns(1));
    await runAgent({ task: TASK, policy: TEST_POLICY, ports: run.ports });
    expect(run.rows).toHaveLength(1);
    const row = run.rows[0]!;
    expect(row.trace?.spans.length).toBeGreaterThan(0);
    expect(row.trace?.invocations).toBe(1);
    expect(row.efficiency).toEqual(analyzeRunTrace(row.trace!));
    // A clean one-call run: the cardinality and declared-operation rules MEASURED it and found no error, so no event fires.
    expect(row.efficiency?.measured).toEqual(expect.arrayContaining(["efficiency.cardinality-exceeded", "efficiency.undeclared-operation"]));
    expect(row.efficiency?.findings.filter((f) => f.severity === "error")).toEqual([]);
    expect(run.events.filter((e) => e.kind === "run.efficiency_findings")).toEqual([]);
  });

  it("a state whose trace breaks a rule yields exactly that error finding, named as the event names it", () => {
    // `route` twice in one run is a once-per-run stage repeated.
    const s = withSpans([{ stage: "route", ms: 1, startedAt: 0, step: 0 }, { stage: "route", ms: 1, startedAt: 1, step: 0 }], { telemetry: freshTally() });
    const evidence = runEvidenceOf(s)!;
    expect(failedEfficiencyRules(evidence.efficiency)).toEqual([{ ruleId: "efficiency.cardinality-exceeded", location: "route" }]);
  });

  it("regression: a host that measures no spans gets the row it always got (no trace, no efficiency, no event)", async () => {
    const run = host(toolTurns(1), { workflow: false });
    await runAgent({ task: TASK, policy: TEST_POLICY, ports: run.ports });
    expect(run.rows[0]).not.toHaveProperty("trace");
    expect(run.rows[0]).not.toHaveProperty("efficiency");
    expect(run.events.some((e) => e.kind === "run.efficiency_findings")).toBe(false);
  });

  it("runEvidenceOf is undefined for a run with no spans", () => {
    expect(runEvidenceOf(freshState(TEST_POLICY))).toBeUndefined();
  });
});

describe("regression: a durable host's 20-step run, one step per tick", () => {
  it("start and compose run once per invocation: within their scope, never a cardinality finding", async () => {
    const run = host(toolTurns(20));
    await ticked(run);
    const row = run.rows[0]!;
    const trace = row.trace!;
    expect(trace.invocations).toBeGreaterThan(1);
    expect(trace.spans.filter((s) => s.stage === "start" && !s.op)).toHaveLength(trace.invocations!);
    const cardinality = (row.efficiency?.findings ?? []).filter((f) => f.ruleId === "efficiency.cardinality-exceeded").map((f) => f.location);
    expect(cardinality).not.toContain("start");
    expect(cardinality).not.toContain("compose");
  });

  it("the trace a resumed run carries is the same whether the checkpoint was kept inline or round-tripped through JSON", async () => {
    const inline = host(toolTurns(3), { inline: true });
    const json = host(toolTurns(3));
    await ticked(inline);
    await ticked(json);
    const a = inline.rows[0]!.trace!;
    const b = json.rows[0]!.trace!;
    expect(shape(a)).toEqual(shape(b));
    const { spans: _a, ...countsA } = a;
    const { spans: _b, ...countsB } = b;
    expect(countsA).toEqual(countsB);
  });
});
