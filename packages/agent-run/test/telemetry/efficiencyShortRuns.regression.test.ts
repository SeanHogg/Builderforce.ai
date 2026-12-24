/**
 * regression: the efficiency rules over a run's OWN trace never report a false cardinality error, and the trace is one trace on
 * every host.
 *
 * - A short run (a clean answer, an answer found before any model turn, a Stop before turn 1) has zero error findings: a run that
 *   recorded spans took at least one step, and its settle is once per RUN.
 * - An in-process run and a durable run resumed from JSON every tick carry the same trace (timing aside, less the setup a resumed invocation repeats) and the same findings: a
 *   non-terminal settle (a yield) is never collected on either.
 * - A paused run hands its store a snapshot, and so does a terminal one: spans appended later never reach the saved object.
 * - A tick that ends before the step advances (a resumable-error retry, a parked approval) is one more invocation, so its kernel
 *   loop is within the `invocation` scope.
 * - A checkpoint written before runs carried spans delivers no trace at all, never a tail-only one.
 * - A call held for approval counts among the run's calls, so its governance check is within the `call` scope.
 */
import { describe, expect, it } from "vitest";
import type { Capability, PolicyGate } from "@builderforce/agent-tools";
import { openRun, type EventSink, type HumanAnswer, type ModelCompletion, type RunOutcome, type RunOutcomeRow, type RunPorts, type RunState } from "../../src/index.js";
import { appendSpan } from "../../src/telemetry/spanCollector.js";
import { measureWorkflow, workflowScope } from "../../src/telemetry/workflowMetrics.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

/** A measuring host (a `workflow` sink) that keeps the outcome rows and every save. */
function host(script: ModelCompletion[], opts: { tools?: string[]; approve?: () => Promise<HumanAnswer>; pack?: { answer?: string } } = {}) {
  let n = 0;
  const rows: RunOutcomeRow[] = [];
  const saves: Array<{ state: RunState; json: string }> = [];
  const ports: RunPorts = {
    model: { complete: async () => script[n++] ?? { content: "Done." } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: (state) => { saves.push({ state, json: JSON.stringify(state) }); } },
    events: { emit: () => undefined, outcome: (row) => { rows.push(row); }, workflow: () => undefined },
    human: { ask: async () => ({ kind: "paused" }), ...(opts.approve ? { approve: opts.approve } : {}) },
    context: { pack: () => ({ focus: [], facts: [], recall: [], ...(opts.pack ?? {}) }) },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(opts.tools ?? ["write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
  return { ports, rows, saves, models: () => n };
}

const errorsOf = (row: RunOutcomeRow | undefined) => (row?.efficiency?.findings ?? []).filter((f) => f.severity === "error");
const cardinalityAt = (row: RunOutcomeRow | undefined, location: string) =>
  (row?.efficiency?.findings ?? []).filter((f) => f.ruleId === "efficiency.cardinality-exceeded" && f.location === location);

describe("regression: a short run reports no efficiency error", () => {
  it("a clean answered run", async () => {
    const run = host([{ content: "Done." }]);
    await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(run.rows).toHaveLength(1);
    expect(run.rows[0]!.trace?.steps).toBeGreaterThanOrEqual(1);
    expect(errorsOf(run.rows[0])).toEqual([]);
  });

  it("a run answered before any model turn (a prefetch reply: 0 turns)", async () => {
    const run = host([]);
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "hi" }, policy: TEST_POLICY, ports: run.ports });
    expect(outcome.kind).toBe("finished");
    expect(run.models()).toBe(0);
    expect(run.rows[0]!.trace).toMatchObject({ steps: 1, turns: 0 });
    expect(errorsOf(run.rows[0])).toEqual([]);
  });

  it("a run answered from its context pack (0 turns)", async () => {
    const run = host([], { pack: { answer: "The answer on record." } });
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(outcome.kind).toBe("finished");
    expect(run.models()).toBe(0);
    expect(errorsOf(run.rows[0])).toEqual([]);
  });

  it("a run Stopped before turn 1", async () => {
    const run = host([{ content: "never asked" }]);
    const stop = new AbortController();
    stop.abort();
    await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports, signal: stop.signal });
    expect(run.models()).toBe(0);
    // A cancelled run still writes its ONE outcome row, with its trace and report.
    expect(run.rows).toHaveLength(1);
    expect(run.rows[0]!.trace?.steps).toBeGreaterThanOrEqual(1);
    expect(errorsOf(run.rows[0])).toEqual([]);
  });
});

/** A trace with its timing values removed: what must be the same on every host. */
const shapeOf = (row: RunOutcomeRow) => {
  const { spans, ...counts } = row.trace!;
  return { counts, spans: spans.map(({ ms: _ms, startedAt: _at, ...rest }) => rest) };
};
type TraceShape = ReturnType<typeof shapeOf>;
/** A stage's own (operation-less) spans in a trace shape. */
const stageSpans = (shape: TraceShape, stage: string) => shape.spans.filter((s) => s.stage === stage && s.op === undefined);
/** A trace shape less every `start` / `compose` span but the first of each: the setup a resumed invocation repeats. */
function firstSetupOnly(shape: TraceShape): TraceShape {
  const seen = new Set<string>();
  const spans = shape.spans.filter((s) => {
    if ((s.stage !== "start" && s.stage !== "compose") || s.op !== undefined) return true;
    if (seen.has(s.stage)) return false;
    seen.add(s.stage);
    return true;
  });
  return { ...shape, spans };
}
const findingsOf = (row: RunOutcomeRow) => ({
  findings: row.efficiency!.findings.map((f) => [f.ruleId, f.location, f.severity]),
  measured: row.efficiency!.measured,
  unmeasured: row.efficiency!.unmeasured.map((u) => [u.ruleId, u.reason, u.location]),
});

describe("regression: ONE trace on every host", () => {
  it("an in-process run and a durable run resumed from JSON every tick carry the same trace and findings", async () => {
    const script = (): ModelCompletion[] => [
      call("w1", "write_file", { path: "src/a.ts", content: "a" }),
      call("w2", "write_file", { path: "src/b.ts", content: "b" }),
      { content: "Wrote src/a.ts and src/b.ts." },
    ];
    const inline = host(script());
    const ended = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: inline.ports });

    const durable = host(script());
    let outcome: RunOutcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: durable.ports, maxSteps: 1 });
    for (let ticks = 0; outcome.kind === "yielded" && ticks < 20; ticks += 1) {
      outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: durable.ports, resume: JSON.parse(JSON.stringify(outcome.state)), maxSteps: 1 });
    }

    expect(outcome.kind).toBe(ended.kind);
    expect(inline.rows).toHaveLength(1);
    expect(durable.rows).toHaveLength(1);
    const inlineShape = shapeOf(inline.rows[0]!);
    const durableShape = shapeOf(durable.rows[0]!);
    // The in-process host prepares ONCE: its trace is the durable one less the resumed invocations' own `start` / `compose`.
    expect(firstSetupOnly(durableShape)).toEqual(inlineShape);
    expect(stageSpans(durableShape, "start")).toHaveLength(durableShape.counts.invocations!);
    expect(stageSpans(inlineShape, "start")).toHaveLength(1);
    expect(stageSpans(inlineShape, "compose")).toHaveLength(1);
    // Every tick is counted an invocation on both hosts, and every tick's kernel loop rides the trace once: never lost, never doubled.
    expect(inlineShape.counts.invocations).toBe(3);
    expect(stageSpans(inlineShape, "kernel")).toHaveLength(3);
    expect(inlineShape.spans.filter((s) => s.stage === "dispatch" && s.op === "governance_check")).toHaveLength(2);
    expect(findingsOf(durable.rows[0]!)).toEqual(findingsOf(inline.rows[0]!));
    // A yielded tick's settle is never collected: only the terminal settle's spans ride the trace.
    expect(inline.rows[0]!.trace!.spans.filter((s) => s.stage === "settle" && s.op === "store_save")).toHaveLength(1);
    expect(errorsOf(inline.rows[0])).toEqual([]);
  });
});

const GATES: PolicyGate[] = [{ id: "ask-first", tool: "exec", effect: "require-approval", reason: "needs a person" }];

describe("regression: a paused run's saved state is its own snapshot", () => {
  it("spans appended after the pause never reach the object the store kept", async () => {
    const run = host([call("x1", "exec", {})], { tools: ["exec"], approve: async () => ({ kind: "paused", approvalId: "a1" }) });
    const paused = await openRun({ task: TEST_TASK, policy: { ...TEST_POLICY, approvalGates: GATES }, ports: run.ports });
    expect(paused.kind).toBe("paused");
    const saved = run.saves.at(-1)!;
    expect(saved.state).not.toBe(paused.state);
    appendSpan(paused.state, { stage: "kernel", ms: 1, startedAt: 0, step: paused.state.step });
    expect(JSON.stringify(saved.state)).toBe(saved.json);
  });
});

describe("regression: a terminal save is a snapshot too", () => {
  it("the state the store kept at the run's end never moves when the host goes on appending to the live state", async () => {
    const run = host([{ content: "Done." }]);
    const ended = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(ended.kind).toBe("finished");
    const saved = run.saves.at(-1)!;
    expect(saved.state).not.toBe(ended.state);
    appendSpan(ended.state, { stage: "outcome", ms: 1, startedAt: 0, step: ended.state.step });
    ended.state.writtenPaths.push("host/evidence.md");
    expect(JSON.stringify(saved.state)).toBe(saved.json);
  });
});

class Evicted extends Error {}

describe("regression: a tick that ends before the step advances is not a repeated kernel", () => {
  it("a resumable-error retry at the SAME step (one kernel per tick, two ticks) has zero error findings", async () => {
    const run = host([]);
    let evicted = false;
    run.ports.model = {
      complete: async () => {
        if (!evicted) { evicted = true; throw new Evicted("platform eviction"); }
        return { content: "Done." };
      },
    };
    run.ports.store = { ...run.ports.store, isResumable: (err) => err instanceof Evicted };
    const first = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(first.kind).toBe("failed");
    expect(first.kind === "failed" ? first.cause : undefined).toBeInstanceOf(Evicted);
    // The retry resumes at the step the eviction interrupted: the step never advanced.
    expect(first.state.step).toBe(0);
    expect(run.rows).toHaveLength(0);

    const ended = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports, resume: JSON.parse(JSON.stringify(first.state)) as RunState });
    expect(ended.kind).toBe("finished");
    const row = run.rows.at(-1)!;
    expect(row.trace?.invocations).toBe(2);
    expect(row.trace?.spans.filter((s) => s.stage === "kernel" && s.op === undefined)).toHaveLength(2);
    expect(cardinalityAt(row, "kernel")).toEqual([]);
    expect(errorsOf(row)).toEqual([]);
  });
});

describe("regression: a checkpoint from before runs carried spans delivers no trace", () => {
  it("a resumed state with step > 0 and no span list ends with NO trace and NO efficiency, never a tail-only trace", async () => {
    const run = host([
      call("w1", "write_file", { path: "src/a.ts", content: "a" }),
      { content: "Wrote src/a.ts." },
    ]);
    const first = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports, maxSteps: 1 });
    expect(first.kind).toBe("yielded");
    expect(first.state.step).toBeGreaterThan(0);
    // The checkpoint an older build wrote: the same state without the span fields.
    const old = JSON.parse(JSON.stringify(first.state)) as RunState;
    delete old.spans;
    delete old.spansDropped;
    delete old.spansStartedAt;
    delete old.invocations;
    const ended = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports, resume: old });
    expect(ended.kind).toBe("finished");
    const row = run.rows.at(-1)!;
    expect(row).not.toHaveProperty("trace");
    expect(row).not.toHaveProperty("efficiency");
    expect(ended.kind === "finished" ? ended.evidence : "not finished").toBeUndefined();
  });
});

describe("regression: nothing that closes after a non-terminal settle rides the trace", () => {
  /**
   * One approval run, driven like a host that settles through the run's own sink after every invocation (`host_settle`, a paused
   * one included). The pause's openRun `settled` close-out and that host_settle close AFTER the paused checkpoint was saved: a
   * durable host can never carry them, so the in-process host must not either.
   */
  async function drive(resumeFrom: (paused: RunOutcome, saved: RunState) => RunState) {
    const answers: HumanAnswer[] = [{ kind: "paused", approvalId: "a1" }, { kind: "answered", answer: "", approved: true }];
    const run = host([call("x1", "exec", {}), call("x1", "exec", {}), { content: "Ran it." }], { tools: ["exec"], approve: async () => answers.shift() ?? { kind: "answered", answer: "", approved: true } });
    const policy = { ...TEST_POLICY, approvalGates: GATES };
    let sink: EventSink | undefined;
    const surface = { closeOut: async (ctx: { ports: { events: EventSink } }) => { sink = ctx.ports.events; } };
    const hostSettle = (outcome: RunOutcome) =>
      measureWorkflow(sink, { ...workflowScope({ task: TEST_TASK, policy }), step: outcome.state.step, operation: "host_settle" }, "settle", () => undefined);
    const paused = await openRun({ task: TEST_TASK, policy, ports: run.ports, surface });
    expect(paused.kind).toBe("paused");
    expect(sink).toBeDefined();
    await hostSettle(paused);
    const ended = await openRun({ task: TEST_TASK, policy, ports: run.ports, surface, resume: resumeFrom(paused, run.saves.at(-1)!.state) });
    await hostSettle(ended);
    return run.rows.at(-1)!;
  }

  it("an in-process resume of the live state and a durable resume of the saved checkpoint carry the same trace across a pause", async () => {
    const inline = await drive((paused) => paused.state);
    const durable = await drive((_paused, saved) => JSON.parse(JSON.stringify(saved)) as RunState);
    expect(shapeOf(inline)).toEqual(shapeOf(durable));
    expect(findingsOf(inline)).toEqual(findingsOf(durable));
    expect(inline.trace!.spans.some((s) => s.op === "host_settle")).toBe(false);
  });
});

describe("regression: a call held for approval is one of the run's calls", () => {
  it("an approval run (parked, then approved on resume) has no governance_check cardinality finding", async () => {
    const answers: HumanAnswer[] = [{ kind: "paused", approvalId: "a1" }, { kind: "answered", answer: "", approved: true }];
    const script = [call("x1", "exec", {}), call("x1", "exec", {}), { content: "Ran it." }];
    const run = host(script, { tools: ["exec"], approve: async () => answers.shift() ?? { kind: "answered", answer: "", approved: true } });
    const policy = { ...TEST_POLICY, approvalGates: GATES };
    const paused = await openRun({ task: TEST_TASK, policy, ports: run.ports });
    expect(paused.kind).toBe("paused");
    await openRun({ task: TEST_TASK, policy, ports: run.ports, resume: JSON.parse(JSON.stringify(paused.state)) });
    const row = run.rows.at(-1)!;
    expect(row.trace?.calls).toBeGreaterThanOrEqual(2);
    expect(cardinalityAt(row, "dispatch.governance_check")).toEqual([]);
    // The parked tick and the approved one each ran one kernel loop: within the `invocation` scope, never a per-step error.
    expect(cardinalityAt(row, "kernel")).toEqual([]);
    expect(errorsOf(row)).toEqual([]);
  });
});
