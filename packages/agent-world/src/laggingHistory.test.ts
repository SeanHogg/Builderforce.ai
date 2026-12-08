/**
 * A remote source's `history()` can lag the live event it just announced. When a seq gap makes the store re-fold the history,
 * the live event must still land: it is applied when the history does not hold it (same stream and seq).
 */
import { describe, expect, it } from "vitest";
import type { WorkforceEvent } from "@builderforce/agent-workforce";
import { createEventLog } from "@builderforce/agent-workforce";
import { createWorldStore, type WorldEventSource } from "./state.js";
import { createStreamTracker, hasSeqGap, historyHasEvent } from "./stream.js";

const ORG = {
  name: "growth",
  autonomy: "supervised" as const,
  budget: {},
  departments: [],
  agents: [{ id: "a", role: "worker", tools: [], triggers: [], lead: false, executive: false }],
};

const event = (seq: number, extra: Record<string, unknown> = {}): WorkforceEvent =>
  ({ type: "run.event", agentId: "a", runId: "r", kind: "model.completed", step: seq, seq, ts: seq, workforceId: "wf", ...extra }) as WorkforceEvent;

/** A source whose history holds `held` while its stream announces more. */
function lagging(held: WorkforceEvent[]) {
  const listeners = new Set<(event: WorkforceEvent) => void>();
  const source: WorldEventSource = {
    history: () => held,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { source, announce: (live: WorkforceEvent) => listeners.forEach((listener) => listener(live)) };
}

describe("seq gap helpers", () => {
  it("a gap is a seq beyond the next number in its stream", () => {
    expect(hasSeqGap(undefined, event(1))).toBe(false);
    expect(hasSeqGap(3, event(4))).toBe(false);
    expect(hasSeqGap(3, event(6))).toBe(true);
  });

  it("history holds an event by stream and seq", () => {
    expect(historyHasEvent([event(2)], event(2))).toBe(true);
    expect(historyHasEvent([event(2)], event(3))).toBe(false);
    expect(historyHasEvent([event(2, { workforceId: "other" })], event(2))).toBe(false);
  });
});

describe("createWorldStore on a gap", () => {
  it("regression: the live event is applied when the re-folded history does not hold it yet", () => {
    const { source, announce } = lagging([event(1)]);
    const store = createWorldStore(source, ORG);
    announce(event(5, { kind: "tool.dispatched", tool: "knowledge.write" }));
    expect(store.get().streams.wf).toBe(5);
    expect(store.get().agents[0]).toMatchObject({ state: "executing", tool: "knowledge.write" });
  });

  it("regression: the events skipped by a lagging history are recovered once the history catches up", () => {
    const held = [event(1)];
    const { source, announce } = lagging(held);
    const store = createWorldStore(source, ORG);
    announce(event(5, { tokens: 1 }));
    expect(store.get().agents[0]!.tokens).toBe(1);
    held.push(event(2, { tokens: 10 }), event(3, { tokens: 100 }), event(4, { tokens: 1000 }), event(5, { tokens: 1 }));
    announce(event(6, { tokens: 10000 }));
    expect(store.get().agents[0]!.tokens).toBe(11111);
    expect(store.get().streams.wf).toBe(6);
  });

  it("regression: it stops re-folding once the history is contiguous up to the last seq", () => {
    const held = [event(1)];
    let reads = 0;
    const { source, announce } = lagging(held);
    const counting: WorldEventSource = { ...source, history: () => (reads += 1, held) };
    createWorldStore(counting, ORG);
    announce(event(4));
    held.push(event(2), event(3), event(4));
    announce(event(5));
    held.push(event(5));
    const readsAfterCatchUp = reads;
    announce(event(6));
    announce(event(7));
    expect(reads).toBe(readsAfterCatchUp);
  });

  it("regression: a hole below a log that started past it (createEventLog seq 100) never makes later events re-read the history", () => {
    const log = createEventLog({ seq: 100 });
    let reads = 0;
    const counting: WorldEventSource = { ...log, history: () => (reads += 1, log.history()) };
    createWorldStore(counting, ORG);
    const base = reads;
    for (let i = 0; i < 5; i += 1) log.emit({ type: "run.event", agentId: "a", runId: "r", kind: "model.completed", step: i });
    // The first event is seq 101 (a "gap" from 0) and may read once; the rest must not.
    const afterFirst = reads;
    for (let i = 0; i < 5; i += 1) log.emit({ type: "run.event", agentId: "a", runId: "r", kind: "model.completed", step: i });
    expect(reads).toBe(afterFirst);
    expect(afterFirst - base).toBeLessThanOrEqual(5);
  });

  it("regression: a hole below the history's lowest seq is dropped, so later events stop reading the history", () => {
    const held: WorkforceEvent[] = [];
    let reads = 0;
    const tracker = createStreamTracker();
    const history = () => (reads += 1, held);
    held.push(event(101));
    tracker.observe(event(101), () => []); // a lagging history that does not hold seq 101 yet: hole 1..100
    held.push(event(102));
    tracker.observe(event(102), history); // the history now starts at 101: the hole is unrecoverable
    const settled = reads;
    held.push(event(103), event(104));
    tracker.observe(event(103), history);
    tracker.observe(event(104), history);
    expect(reads).toBe(settled);
  });

  it("regression: a seq the relay permanently drops closes its hole after one check that finds nothing new", () => {
    const held = [event(1), event(2)];
    let reads = 0;
    const tracker = createStreamTracker();
    const history = () => (reads += 1, held);
    tracker.seed([event(1), event(2)]);
    expect(tracker.observe(event(4), history)).toMatchObject({ rebuild: true }); // the history lags seq 4: hole 3..3
    held.push(event(4), event(5));
    expect(tracker.observe(event(5), history)).toEqual({ rebuild: false }); // one read: seq 3 did not arrive, hole closed
    const settled = reads;
    held.push(event(6), event(7));
    tracker.observe(event(6), history);
    tracker.observe(event(7), history);
    expect(reads).toBe(settled);
  });

  it("regression: a stale event (seq at or before the last) is not appended to a rebuild", () => {
    const held = [event(1)];
    const tracker = createStreamTracker();
    tracker.observe(event(5), () => held); // hole 2..4, last 5
    held.push(event(2), event(3));
    const plan = tracker.observe(event(4), () => held); // stale (4 <= 5) and absent from the history
    expect(plan).toMatchObject({ rebuild: true });
    if (plan.rebuild) expect(plan.events.some((item) => item.seq === 4)).toBe(false);
  });

  it("regression: a history that already holds the live event does not apply it twice", () => {
    const live = event(5, { kind: "tool.dispatched", tool: "knowledge.write", tokens: 7 });
    const { source, announce } = lagging([event(1), live]);
    const store = createWorldStore(source, ORG);
    announce(live);
    expect(store.get().agents[0]!.tokens).toBe(7);
  });
});
