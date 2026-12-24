/**
 * regression: `checkpointSnapshot` copied a hand-picked few collections (the transcript, the tally, the knowledge lists, the
 * spans), so a host push into `writtenPaths` after a terminal save changed the object the store kept. Every collection on the
 * state is copied now: this walks EVERY array (and every plain object) of a live state, at any depth, mutates it after the save,
 * and the saved JSON must not move.
 *
 * The transcript's and the spans' rows are the one exception the snapshot names: those lists are copied, their rows are not (a
 * row is never mutated once appended), so the walk mutates those two lists themselves but does not descend into their rows.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type RunState } from "../../src/index.js";
import { checkpointSnapshot, freshState } from "../../src/runState.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const APPEND_ONLY_ROWS = new Set(["messages", "spans"]);

/** A live state with every collection the run fills: each list holds a value, each map an entry. */
function liveState(): RunState {
  const state = freshState(TEST_POLICY, {
    messages: [{ role: "user", content: "fix a.ts" }],
    writtenPaths: ["a.ts"],
    changedPaths: ["a.ts", "b.ts"],
    askedGates: ["approval-1"],
    downgrades: ["small-model"],
    degradedBy: ["small-model"],
    approvedCalls: ["exec:{}"],
    loadedTools: ["web_fetch"],
    refusedCalls: { "rm:{}": "refused" },
    parkedCalls: { "exec:{}": "approval-1" },
    work: [{ id: "w1", title: "fix a.ts", status: "open" }] as unknown as RunState["work"],
    workObservations: { w1: [] },
    nativeChecks: { test: 1 },
    budgetNotices: { warned: true },
    stall: { recoveriesUsed: 1, rungs: { restate: 1 }, said: ["restate"] },
    context: { focus: ["a.ts"], facts: ["fact"], recall: ["recall"] } as unknown as RunState["context"],
    spans: [{ stage: "kernel", ms: 1, startedAt: 0, step: 0 }],
    reads: { served: { "a.ts": { ranges: [[1, 10]] } as never }, readsWithoutSpawn: { reads: 1, spawned: false, nudged: false } },
    guards: { checksNote: "note", progress: { turns: [] } as never },
  });
  // The model policy's lists are readonly in its contract: the fixture REPLACES them (as the policy itself does), never pushes.
  state.model = { ...state.model, tried: [...state.model.tried, "model-a"], broken: [...state.model.broken, "model-b"], proven: [...state.model.proven, "model-c"] };
  // The working-memory lists start empty; seed one entry from the JSON form, through the state's own shape.
  const memory = JSON.parse(JSON.stringify(state.memory)) as Record<string, Record<string, unknown[]>>;
  memory.memory!.read = [{ path: "a.ts" }];
  state.memory = memory as unknown as RunState["memory"];
  return state;
}

/** Mutate every array and plain object reachable from `value` in place; returns the paths it touched. */
function mutateEverything(value: unknown, path: string, touched: string[]): void {
  if (Array.isArray(value)) {
    value.push("mutated-after-save");
    touched.push(path);
    if (APPEND_ONLY_ROWS.has(path)) return;
    value.forEach((item, index) => mutateEverything(item, `${path}[${index}]`, touched));
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, inner] of Object.entries(value)) mutateEverything(inner, path ? `${path}.${key}` : key, touched);
  (value as Record<string, unknown>).mutatedAfterSave = true;
  touched.push(path || "<root>");
}

describe("regression: a saved checkpoint holds its own copy of EVERY collection", () => {
  it("mutating every array and object of the live state after the save never moves the saved JSON", () => {
    const live = liveState();
    const saved = checkpointSnapshot(live);
    const json = JSON.stringify(saved);

    const touched: string[] = [];
    mutateEverything(live, "", touched);

    // The walk did reach the collections a host or a later step writes in place.
    for (const path of ["writtenPaths", "askedGates", "changedPaths", "messages", "spans", "model.tried", "model.broken", "model.proven",
      "memory.memory.read", "work", "stall.said", "reads.served", "guards"]) {
      expect(touched).toContain(path);
    }
    expect(JSON.stringify(saved)).toBe(json);
  });

  it("regression: every value on a live state is plain JSON data (no Map, Set, Date or class instance `copyPlain` would alias)", async () => {
    // `copyPlain` rebuilds arrays and plain objects and keeps anything else BY REFERENCE: a future RunState field holding a Map, a
    // Set, a Date or a class instance would be shared with the saved checkpoint. This fails loudly the day one appears.
    const offenders: string[] = [];
    const walk = (value: unknown, path: string): void => {
      if (Array.isArray(value)) { value.forEach((item, index) => walk(item, `${path}[${index}]`)); return; }
      if (value === null || typeof value !== "object") {
        if (typeof value === "function" || typeof value === "symbol" || typeof value === "bigint") offenders.push(`${path}: ${typeof value}`);
        return;
      }
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) { offenders.push(`${path}: ${(value as object).constructor?.name ?? "unknown"}`); return; }
      for (const [key, inner] of Object.entries(value)) walk(inner, path ? `${path}.${key}` : key);
    };
    walk(liveState(), "");
    // And a state a real run filled (every field the run itself sets), so a new field is caught without touching the fixture.
    const ran = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: {
      model: { complete: async () => ({ content: "Done." }) },
      capabilities: { capabilities: new Set<Capability>() },
      store: { load: () => undefined, save: () => undefined },
      events: { emit: () => {}, workflow: () => undefined },
      human: { ask: async () => ({ kind: "paused" }) },
      context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    } });
    walk(ran.state, "");
    expect(offenders).toEqual([]);
  });

  it("regression: taking a snapshot never reads through an accessor (a read-coverage entry's lazy `cached` replay)", () => {
    const live = liveState();
    let reads = 0;
    const entry = { start: 1, end: 4, note: "", get cached() { reads++; return null; } };
    live.reads = { ...live.reads, served: { ...live.reads.served, lazy: entry as never } };
    checkpointSnapshot(live);
    checkpointSnapshot(live);
    expect(reads).toBe(0);
  });

  it("keeps the shape the live state had (an absent slice stays absent)", () => {
    const live = freshState(TEST_POLICY);
    const saved = checkpointSnapshot(live);
    expect(JSON.parse(JSON.stringify(saved))).toEqual(JSON.parse(JSON.stringify(live)));
    expect(Object.keys(saved).sort()).toEqual(Object.keys(live).sort());
  });
});
