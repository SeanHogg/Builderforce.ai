/**
 * Dispatch: a budget stop that comes while a run is still STARTING must still cancel that run before it can pay for a turn,
 * and nothing is started once the ledger will not admit it.
 */
import { describe, expect, it } from "vitest";
import { createDispatch, type Dispatch } from "./dispatch.js";
import { createEventLog } from "./events.js";
import type { WorkforceAgent } from "./org.js";
import type { Spend } from "./spend.js";
import type { Assignment } from "./workforce.js";

const agent = { id: "writer", role: "writer" } as WorkforceAgent;

function setup(options: { bindsRunId: boolean; admit?: boolean }) {
  const cancels: string[] = [];
  const starts: string[] = [];
  let finishStart!: (value: { runId: string }) => void;
  let finishRun!: (value: { kind: "failed"; reason: string }) => void;
  const assignments: Assignment[] = [];
  let counter = 0;
  const holder: { dispatch?: Dispatch } = {};
  const dispatch = createDispatch({
    log: createEventLog(),
    limits: { concurrentRuns: 2, assignments: 10, eventDepth: 4, approvalTimeoutMs: 1_000 },
    agents: new Map([[agent.id, agent]]),
    assignments,
    declarations: new Map(),
    correlation: { environmentId: "env", runtimeId: "rt" },
    nextId: (prefix) => `${prefix}-${++counter}`,
    spend: () => ({ admit: () => options.admit !== false, suspended: () => false, stoppedBy: () => "day", releaseRun: () => undefined }) as unknown as Spend,
    host: () =>
      ({
        start: (id: string) => {
          starts.push(id);
          // The real host makes the run's meter (and so calls `bindRun`) synchronously inside `start`.
          if (options.bindsRunId) holder.dispatch!.bindRun("run-1");
          return new Promise<{ runId: string }>((resolve) => (finishStart = resolve));
        },
        settled: () => new Promise((resolve) => (finishRun = resolve as typeof finishRun)),
        cancel: async (runId: string) => void cancels.push(runId),
      }) as never,
    checkpoint: async () => undefined,
  });
  holder.dispatch = dispatch;
  return { dispatch, assignments, cancels, starts, finishStart: (v: { runId: string }) => finishStart(v), finishRun: (v: { kind: "failed"; reason: string }) => finishRun(v) };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

describe("dispatch under a budget stop", () => {
  it("regression: a run still starting when the ledger stops is cancelled as soon as it has a run id, before any turn", async () => {
    const t = setup({ bindsRunId: false });
    expect(t.dispatch.assign("writer", "Draft.")).toMatchObject({ ok: true });
    await tick();
    expect(t.starts).toHaveLength(1);
    t.dispatch.onSuspend("The daily budget was reached.");
    expect(t.cancels).toEqual([]); // no run id yet: nothing to cancel, so the stop is remembered
    t.finishStart({ runId: "run-1" });
    await tick();
    expect(t.cancels).toEqual(["run-1"]);
    t.finishRun({ kind: "failed", reason: "cancelled" });
    await t.dispatch.idle();
    expect(t.assignments[0]).toMatchObject({ status: "cancelled", error: "The daily budget was reached." });
  });

  it("regression: a run bound to its id inside host.start is cancelled the moment the stop comes", async () => {
    const t = setup({ bindsRunId: true });
    t.dispatch.assign("writer", "Draft.");
    await tick();
    expect(t.assignments[0]!.runId).toBe("run-1");
    t.dispatch.onSuspend("stop");
    await tick();
    expect(t.cancels).toEqual(["run-1"]);
    t.finishStart({ runId: "run-1" });
    await tick();
    t.finishRun({ kind: "failed", reason: "cancelled" });
    await t.dispatch.idle();
  });

  it("regression: nothing is accepted or started when the ledger will not admit it", async () => {
    const t = setup({ bindsRunId: false, admit: false });
    expect(t.dispatch.assign("writer", "Draft.")).toMatchObject({ ok: false, error: expect.stringContaining("budget") });
    await tick();
    expect(t.starts).toEqual([]);
  });
});
