/**
 * regression: a store that keeps nothing (`RunStore.durable: false`) is handed only the TERMINAL checkpoint. An in-process host
 * drives every run one step per tick, and each tick ends in a settle. Before this change every settle deep-copied the state
 * (`checkpointSnapshot`) and saved it, also on the Brain/VSIX, agent-reply and on-prem session stores, which discard it. Now:
 *
 * - a non-durable store gets no snapshot and no save on a yielded tick, and still gets the terminal one;
 * - a durable store (no flag) gets a snapshot and a save at every settle, as before;
 * - a durable resume from the saved checkpoint, and an approval park on a durable store, are unchanged;
 * - the run's delivered trace, its requests and its outcome are the same on both store kinds, because a non-terminal settle's
 *   spans were never collected.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Capability, PolicyGate } from "@builderforce/agent-tools";
import { openRun, type HumanAnswer, type ModelCompletion, type RunOutcome, type RunOutcomeRow, type RunPorts, type RunState, type WorkflowMetric } from "../../src/index.js";
import { savesAt } from "../../src/runSettle.js";
import { checkpointSnapshot } from "../../src/runState.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

vi.mock("../../src/runState.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/runState.js")>();
  return { ...actual, checkpointSnapshot: vi.fn(actual.checkpointSnapshot) };
});

const snapshots = vi.mocked(checkpointSnapshot);
// Braces: a function returned from `beforeEach` is run as its cleanup, and `mockClear` returns the mock itself.
beforeEach(() => { snapshots.mockClear(); });

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

/** A run of `steps` model turns: a write per turn, then the answer. */
const writes = (steps: number): ModelCompletion[] => [
  ...Array.from({ length: steps - 1 }, (_, i) => call(`w${i}`, "write_file", { path: `src/f${i}.ts`, content: `export const f${i} = ${i};` })),
  { content: `Wrote ${steps - 1} files.` },
];

type StoreKind = "durable" | "non-durable";

/** A measuring in-process host whose store records every save; `kind` says whether the store declares that it keeps nothing. */
function host(kind: StoreKind, script: ModelCompletion[], opts: { tools?: string[]; approve?: () => Promise<HumanAnswer> } = {}) {
  let n = 0;
  const rows: RunOutcomeRow[] = [];
  const saves: Array<{ state: RunState; json: string }> = [];
  const metrics: WorkflowMetric[] = [];
  const requests: unknown[] = [];
  const ports: RunPorts = {
    model: {
      complete: async (request) => {
        requests.push(structuredClone({ messages: request.messages, tools: (request.tools ?? []).map((t) => t.function.name) }));
        return script[n++] ?? { content: "Done." };
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: {
      load: () => undefined,
      save: (state) => { saves.push({ state, json: JSON.stringify(state) }); },
      ...(kind === "non-durable" ? { durable: false as const } : {}),
    },
    events: { emit: () => undefined, outcome: (row) => { rows.push(row); }, workflow: (metric) => { metrics.push(metric); } },
    human: { ask: async () => ({ kind: "paused" }), ...(opts.approve ? { approve: opts.approve } : {}) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(opts.tools ?? ["write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
  const closed = (m: WorkflowMetric) => m.status !== "running";
  return {
    ports, rows, saves, requests,
    /** The model turns the run took: one tick, and so one settle, each. */
    turns: () => n,
    /** Every settle the run made: one top-level `settle` span each. */
    settles: () => metrics.filter((m) => closed(m) && m.stage === "settle" && m.operation === undefined).length,
    /** The closed settle spans themselves, with their counters. */
    settleSpans: () => metrics.filter((m) => closed(m) && m.stage === "settle" && m.operation === undefined),
    /** Every `store_save` span the run recorded (a skipped save records none, never a 0 ms one). */
    storeSaves: () => metrics.filter((m) => closed(m) && m.stage === "settle" && m.operation === "store_save"),
  };
}

/** A delivered trace with its timing values removed: what must be the same on both store kinds. */
const shapeOf = (row: RunOutcomeRow | undefined) => {
  const { spans, ...counts } = row!.trace!;
  return { counts, spans: spans.map(({ ms: _ms, startedAt: _at, ...rest }) => rest) };
};

const endingOf = (outcome: RunOutcome) => ({ kind: outcome.kind, step: outcome.state.step, output: outcome.kind === "finished" ? outcome.output : undefined, writtenPaths: outcome.state.writtenPaths });

describe("savesAt", () => {
  it("a durable store saves at every settle; a store that keeps nothing saves only at the terminal one", () => {
    expect(savesAt({}, false)).toBe(true);
    expect(savesAt({}, true)).toBe(true);
    expect(savesAt({ durable: false }, false)).toBe(false);
    expect(savesAt({ durable: false }, true)).toBe(true);
  });
});

describe("regression: yielded ticks on each store kind", () => {
  it("a non-durable store gets no snapshot or save on a yielded tick, and still gets the terminal one", async () => {
    const run = host("non-durable", writes(20));
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(outcome.kind).toBe("finished");
    expect(run.turns()).toBe(20);
    // Every turn's tick settled, but only the terminal settle took a checkpoint and saved it.
    expect(run.settles()).toBe(run.turns());
    expect(snapshots).toHaveBeenCalledTimes(1);
    expect(run.saves).toHaveLength(1);
    expect(run.storeSaves()).toHaveLength(1);
    // The terminal save is still the store's own snapshot, never the live state.
    const saved = run.saves[0]!;
    expect(saved.state).not.toBe(outcome.state);
    expect(saved.state.step).toBe(outcome.state.step);
    outcome.state.writtenPaths.push("host/evidence.md");
    expect(JSON.stringify(saved.state)).toBe(saved.json);
  });

  it("a durable store gets a snapshot and a save at every tick, as before", async () => {
    const run = host("durable", writes(20));
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(outcome.kind).toBe("finished");
    expect(run.turns()).toBe(20);
    const settles = run.settles();
    expect(settles).toBe(run.turns());
    expect(snapshots).toHaveBeenCalledTimes(settles);
    expect(run.saves).toHaveLength(settles);
    expect(run.storeSaves()).toHaveLength(settles);
    // Each save is its own snapshot, the steps never go back, and the last one is the run's end.
    expect(new Set(run.saves.map((s) => s.state)).size).toBe(settles);
    const steps = run.saves.map((s) => s.state.step);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps.at(-1)).toBe(outcome.state.step);
  });

  it("the requests, the outcome and the delivered trace are the same on both store kinds", async () => {
    const durable = host("durable", writes(20));
    const kept = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: durable.ports });
    const discarded = host("non-durable", writes(20));
    const skipped = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: discarded.ports });
    expect(discarded.requests).toEqual(durable.requests);
    expect(endingOf(skipped)).toEqual(endingOf(kept));
    // A yielded tick's settle was never collected, so skipping its save leaves the run's own trace as it was.
    expect(discarded.rows).toHaveLength(1);
    expect(durable.rows).toHaveLength(1);
    expect(shapeOf(discarded.rows[0])).toEqual(shapeOf(durable.rows[0]));
    expect(discarded.rows[0]!.trace!.spans.filter((s) => s.stage === "settle" && s.op === "store_save")).toHaveLength(1);
  });
});

describe("regression: every settle span says whether its store is durable", () => {
  it.each([["durable", 1], ["non-durable", 0]] as const)("%s store: durable %i on every settle", async (kind, durable) => {
    const run = host(kind, writes(5));
    await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    const settles = run.settleSpans();
    expect(settles.length).toBeGreaterThan(1);
    expect(settles.every((m) => m.counters?.durable === durable)).toBe(true);
  });
});

describe("regression: a durable resume is unchanged", () => {
  it("one tick per invocation, resumed from the JSON the store saved, takes the same path to the same end as the in-process run", async () => {
    const inline = host("durable", writes(20));
    const ended = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: inline.ports });

    const stepped = host("durable", writes(20));
    let outcome: RunOutcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: stepped.ports, maxSteps: 1 });
    let invocations = 1;
    for (; outcome.kind === "yielded" && invocations < 60; invocations += 1) {
      // The resume is the store's own last checkpoint, as bytes: a durable host never resumes from the live object.
      const resume = JSON.parse(stepped.saves.at(-1)!.json) as RunState;
      expect(resume.step).toBe(outcome.state.step);
      outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: stepped.ports, resume, maxSteps: 1 });
    }
    expect(outcome.kind).toBe("finished");
    // Every invocation saved its checkpoint, the terminal one included.
    expect(stepped.saves).toHaveLength(invocations);
    expect(snapshots.mock.calls.length).toBe(inline.saves.length + invocations);
    expect(stepped.requests).toEqual(inline.requests);
    expect(endingOf(outcome)).toEqual(endingOf(ended));
  });
});

const GATES: PolicyGate[] = [{ id: "ask-first", tool: "exec", effect: "require-approval", reason: "needs a person" }];

describe("regression: an approval park", () => {
  const script = () => [call("x1", "exec", {}), call("x1", "exec", {}), { content: "Ran it." }];
  const answers = (): (() => Promise<HumanAnswer>) => {
    const queue: HumanAnswer[] = [{ kind: "paused", approvalId: "a1" }, { kind: "answered", answer: "", approved: true }];
    return async () => queue.shift() ?? { kind: "answered", answer: "", approved: true };
  };
  const policy = { ...TEST_POLICY, approvalGates: GATES };

  it("on a durable store: the park saves its own snapshot, and a resume from that checkpoint ends the run as before", async () => {
    const run = host("durable", script(), { tools: ["exec"], approve: answers() });
    const paused = await openRun({ task: TEST_TASK, policy, ports: run.ports });
    expect(paused.kind).toBe("paused");
    expect(paused.kind === "paused" ? paused.approvalId : undefined).toBe("a1");
    const parkedSaves = run.saves.length;
    expect(parkedSaves).toBeGreaterThanOrEqual(1);
    const parked = run.saves.at(-1)!;
    expect(parked.state).not.toBe(paused.state);
    expect(parked.state.step).toBe(paused.state.step);
    expect(snapshots).toHaveBeenCalledTimes(parkedSaves);

    const ended = await openRun({ task: TEST_TASK, policy, ports: run.ports, resume: JSON.parse(parked.json) as RunState });
    expect(ended.kind).toBe("finished");
    expect(ended.kind === "finished" ? ended.output : undefined).toBe("Ran it.");
    expect(run.saves.length).toBeGreaterThan(parkedSaves);
    expect(run.rows).toHaveLength(1);
  });

  it("on a non-durable store: the park saves nothing, the host resumes from the returned state, and the run ends the same way", async () => {
    const durable = host("durable", script(), { tools: ["exec"], approve: answers() });
    const keptPause = await openRun({ task: TEST_TASK, policy, ports: durable.ports });
    const keptEnd = await openRun({ task: TEST_TASK, policy, ports: durable.ports, resume: JSON.parse(durable.saves.at(-1)!.json) as RunState });

    snapshots.mockClear();
    const run = host("non-durable", script(), { tools: ["exec"], approve: answers() });
    const paused = await openRun({ task: TEST_TASK, policy, ports: run.ports });
    expect(paused.kind).toBe(keptPause.kind);
    expect(run.saves).toHaveLength(0);
    expect(snapshots).not.toHaveBeenCalled();
    expect(run.storeSaves()).toHaveLength(0);

    const ended = await openRun({ task: TEST_TASK, policy, ports: run.ports, resume: JSON.parse(JSON.stringify(paused.state)) as RunState });
    expect(ended.kind).toBe("finished");
    expect(run.saves).toHaveLength(1);
    expect(snapshots).toHaveBeenCalledTimes(1);
    expect(run.requests).toEqual(durable.requests);
    expect(endingOf(ended)).toEqual(endingOf(keptEnd));
  });
});

describe("checkpointSnapshot calls for a 20-step run, per store kind", () => {
  it.each([
    ["durable", (settles: number) => settles],
    ["non-durable", () => 1],
  ] as const)("%s store", async (kind, expected) => {
    const run = host(kind, writes(20));
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(outcome.kind).toBe("finished");
    expect(run.turns()).toBe(20);
    const settles = run.settles();
    expect(settles).toBe(20);
    expect(snapshots).toHaveBeenCalledTimes(expected(settles));
    expect(run.saves).toHaveLength(expected(settles));
    expect(run.storeSaves()).toHaveLength(expected(settles));
  });
});
