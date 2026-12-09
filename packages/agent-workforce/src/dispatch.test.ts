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

type Outcome = { kind: "failed"; reason: string } | { kind: "finished"; output: string };

interface Options {
  bindsRunId?: boolean;
  admit?: boolean;
  concurrentRuns?: number;
  /** A ledger of its own (the real one), instead of the fake. */
  spend?: Spend;
  cancelFails?: boolean;
  checkpointFails?: boolean;
  refused?: boolean;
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
  const forfeitRun = vi.fn();
  const fake = {
    admit: () => options.admit !== false,
    suspended: () => false,
    stoppedBy: () => "day",
    releaseRun,
    forfeitRun,
    wasRefused: () => options.refused === true,
  } as unknown as Spend;
  const spend = options.spend ?? fake;
  const dispatch = createDispatch({
    log,
    limits: { concurrentRuns: options.concurrentRuns ?? 2, assignments: 10, eventDepth: 4, approvalTimeoutMs: 1_000 },
    agents: new Map([[agent.id, agent]]),
    assignments,
    declarations: new Map(),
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
    forfeitRun,
    started: (index = 0) => finishStarts[index]!({ runId: `run-${index + 1}` }),
    finishRun: (outcome: Outcome, index = 0) => finishRuns[index]!(outcome),
  };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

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

  it("regression: a cancel with a request out forfeits the hold: it is charged, estimated, not returned", async () => {
    const spend = createSpend({ log: createEventLog(), now: () => Date.UTC(2026, 11, 8), usdPerDay: 1, onSuspend: () => undefined });
    const t = setup({ bindsRunId: true, spend });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.dispatch.turn(t.assignments[0]!, true);
    t.dispatch.cancelAgent("writer", "Cancelled by a person.");
    await tick();
    t.finishRun({ kind: "failed", reason: "cancelled" });
    await t.dispatch.idle();
    expect(spend.spentMc()).toBeGreaterThan(0);
    expect(spend.ledger()).toMatchObject({ estimated: true });
  });

  it("releases the run's hold when it ends (a spy on the ledger's releaseRun), and forfeits only after a cancel with a request out", async () => {
    const t = setup({ bindsRunId: true });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    t.started();
    await tick();
    t.finishRun({ kind: "finished", output: "Done." });
    await t.dispatch.idle();
    expect(t.releaseRun).toHaveBeenCalledWith("run-1");
    expect(t.forfeitRun).not.toHaveBeenCalled();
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
