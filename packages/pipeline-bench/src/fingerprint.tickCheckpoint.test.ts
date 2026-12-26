/**
 * regression: a yielded tick's checkpoint save (`settle:store_save`) depends on the host's store, not on the pipeline. A durable
 * store is handed one at every settle. A store that keeps nothing (`RunStore.durable: false`, the Brain/VSIX and rovr stores) is
 * handed only the terminal one. So the compared path leaves out a save that a later kernel tick of the same run follows. The
 * terminal save stays, and the durable restore pair (settle, save, start, compose, kernel) still needs its save.
 */
import { describe, expect, it } from "vitest";
import type { WorkflowMetric } from "@builderforce/agent-run";
import { spans } from "./benchRun.test-util.js";
import { durableSaveFindings, type ConsistencyRules } from "./consistency.js";
import { missingDurableSaves, stagePath } from "./fingerprint.js";
import type { Fingerprint } from "./contract.js";

const of = (runId: string, list: WorkflowMetric[]) => list.map((m) => ({ ...m, runId }));

/** Every top-level settle span carries its store's durability, as `runSettle` emits it. */
const withDurability = (list: WorkflowMetric[], durable: 0 | 1) =>
  list.map((m) => (m.stage === "settle" && !m.operation ? { ...m, counters: { durable } } : m));

/** Three ticks of one in-process run; each tick's settle and save at its own step. `saves` says which ticks' saves were recorded. */
function threeTicks(durable: 0 | 1, saves: readonly boolean[]): WorkflowMetric[] {
  const steps: [WorkflowMetric["stage"], WorkflowMetric["operation"], number][] = [];
  const stepOf: number[] = [];
  saves.forEach((saved, tick) => {
    steps.push(["kernel", undefined, 1], ["settle", undefined, 1]);
    stepOf.push(tick, tick + 1);
    if (saved) { steps.push(["settle", "store_save", 1]); stepOf.push(tick + 1); }
  });
  return withDurability(of("r", spans(steps)).map((m, i) => ({ ...m, step: stepOf[i]! })), durable);
}

const RULES: ConsistencyRules = { surfaces: {}, surfaceOwners: {}, comparedHelpers: [], owners: { settle: "packages/agent-run/src/runSettle.ts" } };
const fingerprintOf = (missing: number): Fingerprint => ({
  surface: "canvas", promptId: "p", path: [], helpers: {}, toolSequence: [], modelTurns: {}, accepted: true,
  ...(missing > 0 ? { missingDurableSaves: missing } : {}),
});

describe("missingDurableSaves — a durable store's lost tick save is reported, never hidden by the path", () => {
  it("regression: a durable run missing a tick save produces the finding", () => {
    const lost = threeTicks(1, [true, false, true]);
    expect(missingDurableSaves(lost)).toBe(1);
    expect(durableSaveFindings(fingerprintOf(missingDurableSaves(lost)), RULES)).toEqual([
      expect.objectContaining({ surface: "canvas", prompt: "p", field: "durableSave", divergesAt: "packages/agent-run/src/runSettle.ts" }),
    ]);
  });

  it("regression: a non-durable run without tick saves produces none, and neither does a complete durable run", () => {
    expect(missingDurableSaves(threeTicks(0, [false, false, true]))).toBe(0);
    expect(missingDurableSaves(threeTicks(1, [true, true, true]))).toBe(0);
    expect(durableSaveFindings(fingerprintOf(0), RULES)).toEqual([]);
  });

  it("regression: the path is still equal across the two, so only the finding tells them apart", () => {
    const durable = threeTicks(1, [true, true, true]);
    const discarding = threeTicks(0, [false, false, true]);
    const lost = threeTicks(1, [true, false, true]);
    expect(stagePath(discarding)).toEqual(stagePath(durable));
    expect(stagePath(lost)).toEqual(stagePath(durable));
    expect(missingDurableSaves(lost)).toBeGreaterThan(missingDurableSaves(discarding));
  });

  it("a terminal settle is never judged, and a settle span without the counter (an older recording) is not judged", () => {
    // The last tick's settle has no later kernel: a durable run that never saved there is not a tick-save finding.
    expect(missingDurableSaves(threeTicks(1, [true, true, false]))).toBe(0);
    const unlabelled = threeTicks(1, [false, false, false]).map(({ counters: _c, ...m }) => m as WorkflowMetric);
    expect(missingDurableSaves(unlabelled)).toBe(0);
    // An opening (running) copy carries no counters and is not judged; its closed copy is.
    const opening = threeTicks(1, [false, true, true]).map((m) => (m.stage === "settle" && !m.operation ? { ...m, status: "running" as const } : m));
    expect(missingDurableSaves(opening)).toBe(0);
  });
});

describe("spans that opened in the same millisecond, a sub-agent's numbered by its own sequence", () => {
  /** One instant for every span, numbered from `from` in the order given, as a process numbers its own. */
  const tied = (list: WorkflowMetric[], from: number) => list.map((m, i) => ({ ...m, startedAt: 7, id: `7:${from + i}` }));
  const childOf = (list: WorkflowMetric[]) => list.map((m) => ({ ...m, runId: "child", parentRunId: "r", depth: 1 }));

  it("regression: a lost tick save is reported, and a terminal settle is not judged by the other run's later kernels", () => {
    const complete = [true, true, true], lost = [true, false, true], noTerminal = [true, true, false];
    // The sub-agent's numbers start again below the owner's, equal them, or run far above them.
    for (const [ownerFrom, childFrom] of [[500, 1], [1, 1], [1, 500]] as const) {
      const both = (owner: boolean[], child: boolean[]) => [...tied(threeTicks(1, owner), ownerFrom), ...childOf(tied(threeTicks(1, child), childFrom))];
      expect(missingDurableSaves(both(complete, complete))).toBe(0);
      expect(missingDurableSaves(both(lost, complete))).toBe(1);
      expect(missingDurableSaves(both(complete, lost))).toBe(1);
      expect(missingDurableSaves(both(noTerminal, complete))).toBe(0);
      expect(missingDurableSaves(both(complete, noTerminal))).toBe(0);
    }
  });

  it("regression: a sub-agent's span that sorts inside the owner's durable restore pair does not put the pair on the path", () => {
    const owner = tied(of("r", spans([
      ["start", undefined, 1], ["compose", undefined, 1], ["kernel", undefined, 1], ["settle", undefined, 1], ["settle", "store_save", 1],
      ["start", undefined, 1], ["compose", undefined, 1], ["kernel", undefined, 1], ["settle", undefined, 1], ["settle", "store_save", 1],
    ])).map((m, i) => ({ ...m, step: i < 3 ? 0 : 1 })), 1);
    const ownerSteps = (list: WorkflowMetric[]) => stagePath(list).filter((step) => !step.startsWith("child:"));
    expect(ownerSteps(owner).filter((step) => step === "start")).toHaveLength(1);
    for (const between of [4, 5, 6, 7]) {
      const child = childOf(tied(spans([["kernel", undefined, 1]]), between + 0.5));
      expect(ownerSteps([...owner, ...child])).toEqual(ownerSteps(owner));
    }
  });
});

describe("stagePath — tick checkpoint saves", () => {
  it("regression: an in-process run on a durable store and one on a store that keeps nothing take one path", () => {
    const durable = of("r", spans([
      ["kernel", undefined, 1], ["settle", undefined, 1], ["settle", "store_save", 1],
      ["kernel", undefined, 1], ["settle", undefined, 1], ["settle", "store_save", 1],
      ["kernel", undefined, 1], ["settle", undefined, 1], ["settle", "store_save", 1], ["grade", undefined, 1],
    ]));
    const discarding = of("r", spans([
      ["kernel", undefined, 1], ["settle", undefined, 1],
      ["kernel", undefined, 1], ["settle", undefined, 1],
      ["kernel", undefined, 1], ["settle", undefined, 1], ["settle", "store_save", 1], ["grade", undefined, 1],
    ]));
    expect(stagePath(discarding)).toEqual(stagePath(durable));
    // The terminal save, which no kernel tick follows, stays on the path.
    expect(stagePath(durable).slice(-2)).toEqual(["settle:store_save", "grade"]);
  });

  it("regression: a durable re-entry still matches the in-process path of a store that keeps nothing", () => {
    const reentry = of("r", spans([
      ["start", undefined, 1], ["compose", undefined, 1], ["kernel", undefined, 1],
      ["settle", undefined, 1], ["settle", "store_save", 1],
      ["start", undefined, 1], ["compose", undefined, 1], ["kernel", undefined, 1],
      ["settle", undefined, 1], ["settle", "store_save", 1],
    ])).map((m, i) => ({ ...m, step: i < 3 ? 0 : 1 }));
    const discarding = of("r", spans([
      ["start", undefined, 1], ["compose", undefined, 1], ["kernel", undefined, 1],
      ["settle", undefined, 1],
      ["kernel", undefined, 1],
      ["settle", undefined, 1], ["settle", "store_save", 1],
    ]));
    expect(stagePath(reentry)).toEqual(stagePath(discarding));
  });

  it("regression: a child's save is judged by the child's own ticks, never the owner's", () => {
    // The child's only save is its terminal one, though the owner's kernel runs again after it.
    const owner = spans([["kernel", undefined, 1], ["kernel", undefined, 1]]).map((m) => ({ ...m, runId: "owner" }));
    const child = spans([["kernel", undefined, 1], ["settle", "store_save", 1]]).map((m) => ({ ...m, runId: "child", depth: 1, parentRunId: "owner" }));
    const interleaved = [owner[0]!, { ...child[0]!, startedAt: owner[0]!.startedAt + 0.1 }, { ...child[1]!, startedAt: owner[0]!.startedAt + 0.2 }, { ...owner[1]!, startedAt: owner[0]!.startedAt + 0.3 }];
    expect(stagePath(interleaved)).toContain("child:0/settle:store_save");
  });
});
