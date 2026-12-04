/**
 * rootIndexer.admission.test.ts — the host heap gate (`hostHeapBudget.ts`) at the indexer: over budget the queued files and a
 * requested L3 pass are DEFERRED (not run, not dropped), the status says so persistently (`deferred`, `l3Waiting: "memory"`, not
 * "busy"), and both run once the host has the heap again.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";
import { L3_IDLE_MAINS_MS, LONG_PASS_IDLE_MS, realClock } from "./indexBudget";
import type { IndexLevelStatus } from "./indexLevels";
import type { IndexPlan } from "./indexReconcile";
import { DEFER_MS, PRIORITY } from "./indexScheduler";
import { DISPOSE_PLAN_WAIT_MS, RootIndexer, type IndexRootPorts } from "./rootIndexer";

const plan = (changed: string[] = []): IndexPlan => ({ files: 1, changed, removed: [], reviewed: true, ms: 1, detail: { prior: new Map() } as unknown as PlanDetail });

function harness(admitted: { value: boolean }, opts: { changed?: string[] } = {}) {
  const ports = {
    rootId: "r",
    plan: vi.fn(async () => plan(opts.changed)),
    extractEdited: vi.fn(async (batch: readonly string[]) => ({ changed: [...batch], unreviewed: [] as string[] })),
    mapPass: vi.fn(async (_p: IndexPlan, _o: { analyzers: boolean; signal: AbortSignal }) => ({ changed: [] as string[] })),
    onFactsChanged: vi.fn(async () => undefined),
  } satisfies IndexRootPorts;
  const published: IndexLevelStatus[] = [];
  const indexer = new RootIndexer({
    ports, clock: realClock, gate: { pausedBy: () => undefined, idleForMs: () => L3_IDLE_MAINS_MS }, power: { current: async () => "mains" },
    priorityOf: () => PRIORITY.rest, publish: (s) => published.push(s), telemetry: () => undefined, log: () => undefined, quietPollMs: 10,
    admit: () => admitted.value,
  });
  return { ports, indexer, published };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("RootIndexer under the host heap gate", () => {
  it("regression: queued files are deferred while the host is over budget, the status says `deferred: memory`, and they run once admitted", async () => {
    const admitted = { value: true }; // the plan walk is gated too: admitted for the plan, over budget from then on
    const h = harness(admitted);
    await h.indexer.reconcile();
    admitted.value = false;
    const run = h.indexer.edited(["src/a.ts"]);
    await vi.advanceTimersByTimeAsync(10);
    await run;
    expect(h.ports.extractEdited).not.toHaveBeenCalled();
    expect(h.indexer.status()).toMatchObject({ pending: 1, deferred: "memory" });
    expect(h.published.some((s) => s.deferred === "memory")).toBe(true);

    admitted.value = true;
    await vi.advanceTimersByTimeAsync(DEFER_MS + 10);
    expect(h.ports.extractEdited).toHaveBeenCalledWith(["src/a.ts"]);
    expect(h.indexer.status()).not.toHaveProperty("deferred");
    await h.indexer.dispose();
  });

  it("regression: a requested L3 pass over budget waits with its OWN reason (`memory`, never `busy`) and runs once admitted", async () => {
    const admitted = { value: true }; // admitted for the (gated) plan walk, over budget from then on
    const h = harness(admitted);
    await h.indexer.reconcile();
    admitted.value = false;
    expect(await h.indexer.requestL3()).toBe(false);
    expect(h.ports.mapPass.mock.calls.filter(([, o]) => o.analyzers)).toHaveLength(0);
    expect(h.indexer.status()).toMatchObject({ l3Waiting: "memory" });
    admitted.value = true;
    expect(await h.indexer.requestL3()).toBe(true);
    expect(h.ports.mapPass.mock.calls.filter(([, o]) => o.analyzers)).toHaveLength(1);
    expect(h.indexer.status()).not.toHaveProperty("l3Waiting");
  });

  it("regression: the plan walk waits for the heap gate: no plan while over budget (status `deferred: memory`), then it plans exactly once and proceeds to the map pass", async () => {
    const admitted = { value: false };
    const h = harness(admitted, { changed: ["src/a.ts"] });
    const done = h.indexer.reconcile();
    await vi.advanceTimersByTimeAsync(100);
    expect(h.ports.plan).not.toHaveBeenCalled();
    expect(h.indexer.status()).toMatchObject({ deferred: "memory" });
    expect(h.published.some((s) => s.deferred === "memory")).toBe(true);

    admitted.value = true;
    await vi.advanceTimersByTimeAsync(10);
    expect(h.ports.plan).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(LONG_PASS_IDLE_MS + 100);
    await done;
    expect(h.ports.plan).toHaveBeenCalledTimes(1);
    expect(h.ports.mapPass).toHaveBeenCalledTimes(1);
    expect(h.indexer.status()).not.toHaveProperty("deferred");
    await h.indexer.dispose();
  });

  it("regression: a plan admitted while the slice runner is deferred does not clear the runner's `deferred: memory`", async () => {
    const admitted = { value: false };
    const h = harness(admitted);
    const run = h.indexer.edited(["src/a.ts"]);
    await vi.advanceTimersByTimeAsync(10);
    await run;
    expect(h.indexer.status()).toMatchObject({ pending: 1, deferred: "memory" });

    admitted.value = true; // the plan is admitted now; the runner's own retry has not fired yet
    await h.indexer.reconcile();
    expect(h.ports.plan).toHaveBeenCalledTimes(1);
    expect(h.indexer.status()).toMatchObject({ pending: 1, deferred: "memory" });
    await h.indexer.dispose();
  });

  it("regression: a dispose during the admission wait ends it without ever planning", async () => {
    const admitted = { value: false };
    const h = harness(admitted);
    const done = h.indexer.reconcile();
    await vi.advanceTimersByTimeAsync(50);
    const disposed = h.indexer.dispose();
    await vi.advanceTimersByTimeAsync(DISPOSE_PLAN_WAIT_MS + 50);
    await disposed;
    await done;
    expect(h.ports.plan).not.toHaveBeenCalled();
  });
});
