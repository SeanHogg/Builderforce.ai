/**
 * The span collector: a run carries its OWN closed spans in its state, bounded, JSON-safe, and only on a host that measures spans.
 */
import { describe, expect, it } from "vitest";
import { MAX_TRACE_SPANS, type CompactSpan } from "@builderforce/learned-routing";
import type { EventSink, RunState } from "../../src/contract.js";
import { freshState, checkpointSnapshot } from "../../src/runState.js";
import { appendSpan, closeSettle, collectSpans, compactSpanFrom, decideSettle, openSettle } from "../../src/telemetry/spanCollector.js";
import type { WorkflowMetric, WorkflowScope } from "../../src/telemetry/workflowMetrics.js";
import { TEST_POLICY } from "../support/policyContext.js";

const SCOPE: WorkflowScope = { runId: "run-1", entryPoint: "vsix", step: 0 };
let nextId = 0;
const metric = (over: Partial<WorkflowMetric> = {}): WorkflowMetric => ({
  schemaVersion: 1, id: `m${nextId++}`, runId: "run-1", entryPoint: "vsix", step: 0, stage: "kernel", status: "completed",
  startedAt: 1_000, endedAt: 1_010, durationMs: 10, ...over,
} as WorkflowMetric);
const span = (over: Partial<CompactSpan> = {}): CompactSpan => ({ stage: "kernel", ms: 1, startedAt: 0, step: 0, ...over });
const state = (): RunState => freshState(TEST_POLICY);

describe("compactSpanFrom", () => {
  it("keeps the registry ids and numbers only, timed from the origin", () => {
    expect(compactSpanFrom(metric({ operation: "model_request", startedAt: 1_500 } as Partial<WorkflowMetric>), 1_000))
      .toEqual({ stage: "kernel", op: "model_request", ms: 10, startedAt: 500, step: 0, model: true });
  });

  it("is null for an opening (running) or untimed metric", () => {
    expect(compactSpanFrom(metric({ status: "running" }), 0)).toBeNull();
    expect(compactSpanFrom(metric({ durationMs: undefined }), 0)).toBeNull();
  });
});

describe("appendSpan", () => {
  it("appends until MAX_TRACE_SPANS, then counts every further span as dropped and never throws", () => {
    const s = state();
    for (let i = 0; i < MAX_TRACE_SPANS + 3; i += 1) appendSpan(s, span({ step: i }));
    expect(s.spans).toHaveLength(MAX_TRACE_SPANS);
    expect(s.spansDropped).toBe(3);
  });
});

describe("collectSpans", () => {
  it("returns the host's sink unchanged, and collects nothing, when the host measures no spans", () => {
    const events: EventSink = { emit: () => undefined };
    const collection = collectSpans(events, SCOPE);
    expect(collection.events).toBe(events);
    const s = state();
    collection.attach(s);
    expect(s.spans).toBeUndefined();
    expect(s.invocations).toBeUndefined();
  });

  it("forwards every metric to the host and keeps only the run's own closed spans", () => {
    const seen: WorkflowMetric[] = [];
    const collection = collectSpans({ emit: () => undefined, workflow: (m) => { seen.push(m); } }, SCOPE, () => 900);
    const s = state();
    collection.attach(s);
    const sent = [
      metric({ status: "running" }),
      metric(),
      metric({ runId: "child-1" }),
      metric({ depth: 1 } as Partial<WorkflowMetric>),
      metric({ entryPoint: "cloud" }),
    ];
    for (const m of sent) void collection.events.workflow!(m);
    expect(seen).toEqual(sent);
    expect(s.spans).toEqual([{ stage: "kernel", ms: 10, startedAt: 100, step: 0 }]);
  });

  it("buffers spans that close before the state exists and flushes them, timed from the first, at attach", () => {
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE, () => 5_000);
    void collection.events.workflow!(metric({ stage: "route", startedAt: 1_000 } as Partial<WorkflowMetric>));
    void collection.events.workflow!(metric({ stage: "start", startedAt: 1_020 } as Partial<WorkflowMetric>));
    const s = state();
    collection.attach(s);
    expect(s.spansStartedAt).toBe(1_000);
    expect(s.invocations).toBe(1);
    expect(s.spans?.map((x) => [x.stage, x.startedAt])).toEqual([["route", 0], ["start", 20]]);
  });

  it("restores a resumed state's saved spans as its own copy and counts the invocation", () => {
    const saved = [span({ stage: "start" }), span({ step: 1 })];
    const s = { ...state(), spans: saved, invocations: 2, spansStartedAt: 10 } as RunState;
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    collection.attach(s);
    void collection.events.workflow!(metric({ startedAt: 30 }));
    expect(s.invocations).toBe(3);
    expect(s.spans).toHaveLength(3);
    expect(saved).toHaveLength(2);
  });

  it("regression: a saved span that no longer holds, or one past the cap, is counted dropped at attach, never silently lost", () => {
    const saved = [span(), { stage: "kernel", ms: -1, startedAt: 0, step: 0 }, { nope: true }] as unknown as CompactSpan[];
    const s = { ...state(), spans: saved, spansDropped: 1 } as RunState;
    collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE).attach(s);
    expect(s.spans).toEqual([span()]);
    expect(s.spansDropped).toBe(3);
    const full = { ...state(), spans: Array.from({ length: MAX_TRACE_SPANS + 2 }, () => span()) } as RunState;
    collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE).attach(full);
    expect(full.spans).toHaveLength(MAX_TRACE_SPANS);
    expect(full.spansDropped).toBe(2);
  });

  it("regression: a list the collector built is re-bound as it is at the next tick's attach, never re-validated (no O(spans × ticks))", () => {
    const s = state();
    collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE).attach(s);
    const built = s.spans!;
    // A forged entry in the live list would be dropped by a re-validation: its survival proves the built list was not re-read.
    built.push({ nope: true } as unknown as CompactSpan);
    collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE).attach(s);
    expect(s.spans).toBe(built);
    expect(s.spans).toHaveLength(1);
    expect(s.spansDropped).toBeUndefined();
    expect(s.invocations).toBe(2);
  });

  it("a list that came back through a store (JSON) is validated at attach and becomes a list the collector built", () => {
    const s = state();
    collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE).attach(s);
    appendSpan(s, span());
    const resumed = JSON.parse(JSON.stringify({ ...s, spans: [...s.spans!, { nope: true }] })) as RunState;
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    collection.attach(resumed);
    expect(resumed.spans).toEqual([span()]);
    expect(resumed.spansDropped).toBe(1);
    const rebuilt = resumed.spans!;
    collection.attach(resumed);
    expect(resumed.spans).toBe(rebuilt);
  });

  it("regression: a checkpoint from before runs carried spans (step > 0, no list) collects nothing: no tail-only trace", () => {
    const old = { ...state(), step: 3 } as RunState;
    delete old.spans;
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    collection.attach(old);
    void collection.events.workflow!(metric({ step: 3 }));
    expect(old.spans).toBeUndefined();
    expect(old.invocations).toBeUndefined();
  });

  it("regression: a pre-span checkpoint parked at step 0 (resumed, no list) collects nothing either", () => {
    const old = { ...state(), step: 0 } as RunState;
    delete old.spans;
    delete old.invocations;
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    collection.attach(old, true);
    void collection.events.workflow!(metric({ step: 0 }));
    collection.tick();
    expect(old.spans).toBeUndefined();
    expect(old.invocations).toBeUndefined();
  });

  it("regression: a resumed state with a list but no invocation count predates the count: no trace", () => {
    const old = { ...state(), spans: [span()] } as RunState;
    delete old.invocations;
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    collection.attach(old, true);
    void collection.events.workflow!(metric());
    expect(old.spans).toEqual([span()]);
    expect(old.invocations).toBeUndefined();
  });

  it("regression: a pre-span checkpoint buffers nothing: spans emitted before and after attach are dropped, never held", () => {
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    void collection.events.workflow!(metric({ stage: "route" }));
    const old = { ...state(), step: 2 } as RunState;
    delete old.spans;
    collection.attach(old, true);
    for (let i = 0; i < MAX_TRACE_SPANS + 5; i += 1) void collection.events.workflow!(metric({ step: 2 }));
    // A later attach of a measured state would flush the buffer: it is empty, so nothing from the unmeasured run leaks into it.
    const fresh = state();
    collection.attach(fresh);
    expect(fresh.spans).toEqual([]);
    expect(old.spans).toBeUndefined();
  });

  it("a fresh run (not resumed, step 0, no list) is measured", () => {
    const fresh = state();
    delete fresh.spans;
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    collection.attach(fresh, false);
    void collection.events.workflow!(metric());
    expect(fresh.spans).toHaveLength(1);
    expect(fresh.invocations).toBe(1);
  });

  it("forwards the outcome row and events through the wrapped sink", async () => {
    const rows: unknown[] = [];
    const kinds: string[] = [];
    const collection = collectSpans({ emit: (e) => { kinds.push(e.kind); }, outcome: (r) => { rows.push(r); }, workflow: () => undefined }, SCOPE);
    await collection.events.emit({ kind: "turn.finished", step: 0 });
    await collection.events.outcome!({ entryPoint: "vsix" } as never);
    expect(kinds).toEqual(["turn.finished"]);
    expect(rows).toHaveLength(1);
  });
});

describe("the settle a state is in (openSettle / decideSettle / closeSettle)", () => {
  /** A collector bound to a fresh state, and a way to close one span on it. */
  function bound() {
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE, () => 1_000);
    const s = state();
    collection.attach(s);
    const close = (stage: string, operation?: string) =>
      void collection.events.workflow!(metric({ stage, ...(operation ? { operation } : {}) } as Partial<WorkflowMetric>));
    return { s, close, attach: () => collection.attach(s) };
  }

  it("a terminal settle keeps the settle spans that waited for the decision and those that follow it", () => {
    const { s, close } = bound();
    openSettle(s);
    close("settle", "memory_consolidate");
    close("kernel");
    expect(s.spans?.map((x) => x.stage)).toEqual(["kernel"]);
    decideSettle(s, true);
    close("settle", "store_save");
    closeSettle(s);
    expect(s.spans?.map((x) => [x.stage, x.op])).toEqual([["kernel", undefined], ["settle", "memory_consolidate"], ["settle", "store_save"]]);
  });

  it("regression: a non-terminal settle (a yield, a pause) records none of its settle spans, so every host carries ONE trace", () => {
    const { s, close, attach } = bound();
    openSettle(s);
    close("settle", "memory_consolidate");
    decideSettle(s, false);
    close("settle", "store_save");
    close("settle");
    closeSettle(s);
    expect(s.spans).toEqual([]);
    // Between ticks NOTHING is kept, whatever its stage: openRun's `settled` close-out after a pause, a host's `host_settle`.
    close("finish", "close_out");
    close("settle", "host_settle");
    expect(s.spans).toEqual([]);
    // The next invocation attaches and clears the mark: its spans are collected as before.
    attach();
    close("settle", "store_save");
    expect(s.spans).toHaveLength(1);
  });

  it("regression: an in-process next tick, with no second prepare, clears the mark and counts one more invocation (tick)", () => {
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE, () => 1_000);
    const s = state();
    collection.attach(s);
    const close = (stage: string) => void collection.events.workflow!(metric({ stage } as Partial<WorkflowMetric>));
    // The attaching invocation's first tick is that invocation, not one more.
    collection.tick();
    expect(s.invocations).toBe(1);
    close("kernel");
    openSettle(s);
    decideSettle(s, false);
    closeSettle(s);
    close("finish");
    expect(s.spans?.map((x) => x.stage)).toEqual(["kernel"]);
    // The live state continues: tick 2's spans are collected, each once, and the tick is counted as a durable re-entry would be.
    collection.tick();
    expect(s.invocations).toBe(2);
    close("kernel");
    expect(s.spans?.map((x) => x.stage)).toEqual(["kernel", "kernel"]);
    collection.tick();
    expect(s.invocations).toBe(3);
  });

  it("tick before any attach (an unmeasured or pre-span checkpoint) changes nothing", () => {
    const collection = collectSpans({ emit: () => undefined, workflow: () => undefined }, SCOPE);
    const old = { ...state(), step: 2 } as RunState;
    collection.attach(old);
    collection.tick();
    expect(old.invocations).toBeUndefined();
    expect(old.spans).toBeUndefined();
  });

  it("outside a settle every span is kept, and decideSettle with no open settle changes nothing", () => {
    const { s, close } = bound();
    decideSettle(s, false);
    close("settle", "store_save");
    expect(s.spans).toHaveLength(1);
  });
});

describe("checkpointSnapshot with spans", () => {
  it("the checkpoint keeps the spans it was taken with while the live run appends", () => {
    const s = state();
    appendSpan(s, span());
    const checkpoint = checkpointSnapshot(s);
    appendSpan(s, span({ step: 1 }));
    expect(checkpoint.spans).toEqual([span()]);
    expect(s.spans).toHaveLength(2);
    expect(JSON.parse(JSON.stringify(checkpoint)).spans).toEqual([span()]);
  });
});
