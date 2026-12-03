/**
 * rootIndexer.admission.test.ts — the host heap gate (`hostHeapBudget.ts`) at the indexer: over budget the queued files and a
 * requested L3 pass are DEFERRED (not run, not dropped), the status says so persistently (`deferred`, `l3Waiting: "memory"`, not
 * "busy"), and both run once the host has the heap again.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";
import { L3_IDLE_MAINS_MS, realClock } from "./indexBudget";
import type { IndexLevelStatus } from "./indexLevels";
import type { IndexPlan } from "./indexReconcile";
import { DEFER_MS, PRIORITY } from "./indexScheduler";
import { RootIndexer, type IndexRootPorts } from "./rootIndexer";

const plan = (): IndexPlan => ({ files: 1, changed: [], removed: [], reviewed: true, ms: 1, detail: { prior: new Map() } as unknown as PlanDetail });

function harness(admitted: { value: boolean }) {
  const ports = {
    rootId: "r",
    plan: vi.fn(async () => plan()),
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
    const admitted = { value: false };
    const h = harness(admitted);
    await h.indexer.reconcile();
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
    const admitted = { value: false };
    const h = harness(admitted);
    await h.indexer.reconcile();
    expect(await h.indexer.requestL3()).toBe(false);
    expect(h.ports.mapPass.mock.calls.filter(([, o]) => o.analyzers)).toHaveLength(0);
    expect(h.indexer.status()).toMatchObject({ l3Waiting: "memory" });
    admitted.value = true;
    expect(await h.indexer.requestL3()).toBe(true);
    expect(h.ports.mapPass.mock.calls.filter(([, o]) => o.analyzers)).toHaveLength(1);
    expect(h.indexer.status()).not.toHaveProperty("l3Waiting");
  });
});
