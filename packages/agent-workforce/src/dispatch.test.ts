/**
 * Dispatch: a budget stop drains the queue and nothing more (a run working is never aborted by it, and stops at its next turn),
 * a person's cancel aborts and settles the hold it left, nothing is started once the ledger will not admit it, and what could
 * not be done is reported.
 */
import { describe, expect, it, vi } from "vitest";
import { createDispatch, type Dispatch } from "./dispatch.js";
import { createEventLog, type WorkforceEvent } from "./events.js";
import type { WorkforceAgent } from "./org.js";
import { createSpend, type Spend } from "./spend.js";
import type { Assignment } from "./types.js";

const agent = { id: "writer", role: "writer" } as WorkforceAgent;
const cheap = { id: "cheap", role: "writer" } as WorkforceAgent;

type Outcome = { kind: "failed"; reason: string } | { kind: "finished"; output: string };

interface Options {
  sizeOf?: () => { inputTokens: number };
  bindsRunId?: boolean;
  admit?: boolean;
  concurrentRuns?: number;
  /** A ledger of its own (the real one), instead of the fake. */
  spend?: Spend;
  cancelFails?: boolean;
  checkpointFails?: boolean;
  refused?: boolean | (() => boolean);
  /** Decides each admission itself, with no stop behind a refusal (budget held by running turns). */
  admitWith?: (admission: { netOfHolds?: boolean }, agentId: string) => boolean;
  /** An agent whose own first turn is bigger than all that is left (the ledger answers `oversized` for it). */
  oversizedAgent?: string;
  /** The oversized agent is refused already when work is assigned (judged on settled spend), not only when it starts. */
  oversizedAtAssign?: boolean;
}

function setup(options: Options = {}) {
  const cancels: string[] = [];
  const starts: string[] = [];
  const finishStarts: Array<(value: { runId: string }) => void> = [];
  const finishRuns: Array<(value: Outcome) => void> = [];
  const assignments: Assignment[] = [];
  const events: WorkforceEvent[] = [];
  const log = createEventLog();
  log.subscribe((event) => events.push(event));
  let counter = 0;
  let runCounter = 0;
  const holder: { dispatch?: Dispatch } = {};
  const releaseRun = vi.fn();
  const forgetRun = vi.fn();
  const fake = {
    admission: (who: WorkforceAgent, admission?: { netOfHolds?: boolean }) => {
      if (who.id === options.oversizedAgent && (admission?.netOfHolds !== false || options.oversizedAtAssign)) return "oversized";
      const ok = options.admitWith ? options.admitWith(admission ?? {}, who.id) : options.admit !== false;
      return ok ? "admit" : options.admitWith ? "held" : "stopped";
    },
    tightestCap: () => "day",
    suspended: () => false,
    // A refusal with no stop behind it is one on budget HELD by running turns.
    stoppedBy: () => (options.admitWith ? undefined : "day"),
    releaseRun,
    forgetRun,
    wasRefused: () => (typeof options.refused === "function" ? options.refused() : options.refused === true),
  } as unknown as Spend;
  const spend = options.spend ?? fake;
  const dispatch = createDispatch({
    log,
    sizeOf: options.sizeOf,
    limits: { concurrentRuns: options.concurrentRuns ?? 2, assignments: 10, eventDepth: 4, approvalTimeoutMs: 1_000 },
    agents: new Map([[agent.id, agent], [cheap.id, cheap]]),
    assignments,
    correlation: { environmentId: "env", runtimeId: "rt" },
    nextId: (prefix) => `${prefix}-${++counter}`,
    spend: () => spend,
    host: () =>
      ({
        start: (id: string) => {
          starts.push(id);
          const runId = `run-${++runCounter}`;
          // The real host makes the run's meter (and so calls `bindRun`) synchronously inside `start`.
          if (options.bindsRunId) {
            holder.dispatch!.bindRun(runId);
            if (options.spend) options.spend.runMeter(agent, runId).reserve!();
          }
          return new Promise<{ runId: string }>((resolve) => finishStarts.push(() => resolve({ runId })));
        },
        settled: () => new Promise((resolve) => finishRuns.push(resolve as (value: Outcome) => void)),
        cancel: async (runId: string) => {
          cancels.push(runId);
          if (options.cancelFails) throw new Error("the kernel would not cancel");
        },
      }) as never,
    checkpoint: async () => {
      if (options.checkpointFails) throw new Error("the store is full");
    },
  });
  holder.dispatch = dispatch;
  return {
    dispatch,
    assignments,
    cancels,
    starts,
    events,
    releaseRun,
    forgetRun,
    started: (index = 0) => finishStarts[index]!({ runId: `run-${index + 1}` }),
    finishRun: (outcome: Outcome, index = 0) => finishRuns[index]!(outcome),
  };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

it.each([false, true])("only measures admission when capped (%s) and refreshes after waiting", async (capped) => {
  const sizeOf = vi.fn(() => ({ inputTokens: 100 }));
  const spend = createSpend({ log: createEventLog(), now: Date.now, usdPerDay: capped ? 100 : undefined, onSuspend: () => undefined });
  const t = setup({ concurrentRuns: 1, spend, sizeOf });
  t.dispatch.assign("writer", "Draft.");
  expect(sizeOf).toHaveBeenCalledTimes(capped ? 1 : 0);
  t.dispatch.assign("writer", "Revise.");
  expect(sizeOf).toHaveBeenCalledTimes(capped ? 2 : 0);
  t.started();
  await tick();
  t.finishRun({ kind: "finished", output: "Draft" });
  await tick();
  expect(t.starts).toHaveLength(2);
  expect(sizeOf).toHaveBeenCalledTimes(capped ? 3 : 0);
  t.started(1);
  await tick();
  t.finishRun({ kind: "finished", output: "Revision" }, 1);
  await t.dispatch.idle();
});

describe("dispatch under a budget stop", () => {
  it("regression: a stop drains the queue but never aborts a run that is starting or working: it finishes and its call is charged", async () => {
    const t = setup({ concurrentRuns: 1 });
    t.dispatch.assign("writer", "Working.");
    t.dispatch.assign("writer", "Queued behind it.");
    await tick();
    expect(t.starts).toHaveLength(1);
    t.dispatch.onSuspend("The daily budget was reached.");
    // The queued assignment is cancelled, saying why; nothing was aborted, whether the run is still starting or working.
    expect(t.assignments[1]).toMatchObject({ status: "cancelled", error: "The daily budget was reached." });
    t.started();
    await tick();
    t.dispatch.onSuspend("The daily budget was reached.");
    await tick();
    expect(t.cancels).toEqual([]);
    expect(t.assignments[0]).toMatchObject({ status: "running" });
    t.finishRun({ kind: "finished", output: "Done." });
    await t.dispatch.idle();
    expect(t.assignments[0]).toMatchObject({ status: "finished", output: "Done." });
  });

  it("regression: a run the ledger refused at its next turn is cancelled with the budget reason, never finished", async () => {
    const t = setup({ refused: true });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.finishRun({ kind: "finished", output: "Run stopped: the shared spend budget has $0.00 left." });
    await t.dispatch.idle();
    expect(t.assignments[0]).toMatchObject({ status: "cancelled", output: expect.stringContaining("shared spend budget") });
    expect(t.assignments[0]!.error).toContain("budget");
  });

  it("regression: nothing is accepted or started when the ledger will not admit it", async () => {
    const t = setup({ bindsRunId: false, admit: false });
    expect(t.dispatch.assign("writer", "Draft.")).toMatchObject({ ok: false, error: expect.stringContaining("budget") });
    await tick();
    expect(t.starts).toEqual([]);
  });
});

describe("dispatch: a person's cancel", () => {
  it("aborts the run and returns the hold it placed when no request was out: the remainder is whole again", async () => {
    const spend = createSpend({ log: createEventLog(), now: () => Date.UTC(2026, 11, 8), usdPerDay: 1, onSuspend: () => undefined });
    const t = setup({ bindsRunId: true, spend });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    expect(spend.remainingMc()).toBeLessThan(1 * 100_000); // the run's turn is held
    t.started();
    await tick();
    expect(t.dispatch.cancelAgent("writer", "Cancelled by a person.")).toBe(true);
    await tick();
    expect(t.cancels).toEqual(["run-1"]);
    t.finishRun({ kind: "failed", reason: "cancelled" });
    await t.dispatch.idle();
    expect(t.assignments[0]).toMatchObject({ status: "cancelled", error: "Cancelled by a person." });
    expect(spend.remainingMc()).toBe(100_000);
    expect(spend.spentMc()).toBe(0);
  });

  it("regression: dispatch tracks no in-flight turn of its own: the kernel owns the forfeit, so a run that ends is only released, never charged here", async () => {
    const spend = createSpend({ log: createEventLog(), now: () => Date.UTC(2026, 11, 8), usdPerDay: 1, onSuspend: () => undefined });
    const t = setup({ bindsRunId: true, spend });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.dispatch.cancelAgent("writer", "Cancelled by a person.");
    await tick();
    t.finishRun({ kind: "failed", reason: "cancelled" });
    await t.dispatch.idle();
    expect(spend.spentMc()).toBe(0);
    expect(spend.ledger().estimated).not.toBe(true);
  });

  it("regression: an assignment refused for budget HELD by running turns waits and starts when room is made, instead of being cancelled", async () => {
    let room = false;
    const t = setup({ concurrentRuns: 1, admitWith: (admission) => admission.netOfHolds === false || room });
    // Queuing is judged on settled spend (netOfHolds: false); the start itself is judged net of what running turns hold.
    t.dispatch.assign("writer", "Draft.");
    await tick();
    expect(t.starts).toEqual([]);
    expect(t.assignments[0]).toMatchObject({ status: "queued" });
    expect(t.events.some((event) => event.type === "run.settled")).toBe(false);
    room = true;
    t.dispatch.room();
    await tick();
    expect(t.starts).toHaveLength(1);
    expect(t.assignments[0]).toMatchObject({ status: "running" });
  });

  it("regression: a queued assignment the ledger cannot yet pay does not hold up a later one that fits: that one starts ahead of it", async () => {
    const t = setup({ concurrentRuns: 2, admitWith: (admission, agentId) => admission.netOfHolds === false || agentId === "cheap" });
    t.dispatch.assign("writer", "Big.");
    t.dispatch.assign("cheap", "Small.");
    await tick();
    expect(t.starts).toHaveLength(1);
    expect(t.assignments.find((entry) => entry.agentId === "cheap")).toMatchObject({ status: "running" });
    expect(t.assignments.find((entry) => entry.agentId === "writer")).toMatchObject({ status: "queued" });
  });

  it("regression: one assignment whose own first turn can never fit is cancelled by itself, saying so; the others go on and the workforce is not stopped", async () => {
    const t = setup({ concurrentRuns: 2, oversizedAgent: "writer" });
    t.dispatch.assign("writer", "Enormous.");
    t.dispatch.assign("cheap", "Small.");
    await tick();
    expect(t.assignments.find((entry) => entry.agentId === "writer")).toMatchObject({ status: "cancelled", error: expect.stringContaining("daily budget") });
    expect(t.assignments.find((entry) => entry.agentId === "cheap")).toMatchObject({ status: "running" });
  });

  it("regression: assigning work whose own first turn can never fit is refused with the daily-budget reason", () => {
    const t = setup({ oversizedAgent: "writer", oversizedAtAssign: true });
    expect(t.dispatch.assign("writer", "Enormous.")).toMatchObject({ ok: false, error: expect.stringContaining("daily budget") });
  });

  it("regression: a run's refusal is forgotten once dispatch has read it", async () => {
    const t = setup({ bindsRunId: true, refused: true });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.finishRun({ kind: "finished", output: "Stopped." });
    await t.dispatch.idle();
    expect(t.forgetRun).toHaveBeenCalledWith("run-1");
  });

  it("releases the run's hold when it ends (a spy on the ledger's releaseRun)", async () => {
    const t = setup({ bindsRunId: true });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.finishRun({ kind: "finished", output: "Done." });
    await t.dispatch.idle();
    expect(t.releaseRun).toHaveBeenCalledWith("run-1");
  });
});

describe("dispatch reports what it could not do", () => {
  it("regression: a cancel the kernel refuses is reported as a runtime.error, not swallowed", async () => {
    const t = setup({ bindsRunId: true, cancelFails: true });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.dispatch.cancelAgent("writer", "Cancelled by a person.");
    await tick();
    expect(t.events.find((event) => event.type === "runtime.error")).toMatchObject({ where: "cancel", agentId: "writer", reason: "the kernel would not cancel" });
    t.finishRun({ kind: "failed", reason: "cancelled" });
    await t.dispatch.idle();
  });

  it("regression: a checkpoint that cannot be saved is reported as a runtime.error, and the workforce goes on", async () => {
    const t = setup({ bindsRunId: true, checkpointFails: true });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.finishRun({ kind: "finished", output: "Done." });
    await t.dispatch.idle();
    expect(t.events.find((event) => event.type === "runtime.error")).toMatchObject({ where: "checkpoint", reason: "the store is full" });
    expect(t.assignments[0]!.status).toBe("finished");
  });
});
