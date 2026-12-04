import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";
import { L3_IDLE_MAINS_MS, realClock } from "./indexBudget";
import type { IndexPlan } from "./indexReconcile";
import { PRIORITY } from "./indexScheduler";
import { RootIndexer, type IndexRootPorts } from "./rootIndexer";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(5_000_000); });
afterEach(() => { vi.useRealTimers(); });

describe("RootIndexer cycle timing", () => {
  it("regression: `index.level_ready` ms excludes the wait for the host heap budget", async () => {
    const plan: IndexPlan = { files: 1, changed: [], removed: [], reviewed: true, ms: 1, detail: { prior: new Map() } as unknown as PlanDetail };
    const ports = {
      rootId: "r",
      plan: vi.fn(async () => plan),
      extractEdited: vi.fn(async () => ({ changed: [] as string[], unreviewed: [] as string[] })),
      mapPass: vi.fn(async () => ({ changed: [] as string[] })),
      onFactsChanged: vi.fn(async () => undefined),
    } satisfies IndexRootPorts;
    const telemetry = vi.fn();
    const admitted = { value: false };
    const indexer = new RootIndexer({
      ports, clock: realClock, gate: { pausedBy: () => undefined, idleForMs: () => L3_IDLE_MAINS_MS }, power: { current: async () => "mains" },
      priorityOf: () => PRIORITY.rest, publish: () => undefined, telemetry, log: () => undefined, quietPollMs: 100, admit: () => admitted.value,
    });
    const done = indexer.reconcile();
    await vi.advanceTimersByTimeAsync(10_000); // ten seconds over budget
    admitted.value = true;
    await vi.advanceTimersByTimeAsync(200);
    await done;
    const ready = telemetry.mock.calls.filter(([name]) => name === "index.level_ready").map(([, props]) => props as { ms: number });
    expect(ready.length).toBeGreaterThan(0);
    for (const { ms } of ready) expect(ms).toBeLessThan(1_000);
    await indexer.dispose();
  });
});
