import { describe, expect, it, vi } from "vitest";
import { newLocalRecord, type LocalFirstSnapshot, type RetentionRule } from "@builderforce/local-first";
import { createCompactionScheduler, type CompactionSchedulerPorts } from "./localFirstCompactionScheduler";

const NOW = new Date("2026-12-13T00:00:00.000Z");
const RULES: readonly RetentionRule[] = [{ entityType: "run-outcome", maxAgeDays: 30, sync: "device-only" }];
const row = (id: string, at: string) => ({ ...newLocalRecord({ id, entityType: "run-outcome", payload: {}, deviceId: "d" }), occurredAt: at, updatedAt: at });
const snapshotOf = (...rows: ReturnType<typeof row>[]): LocalFirstSnapshot =>
  ({ records: rows, events: [], mappings: [], receipts: [], conflicts: [], cursors: {}, nextSequence: 1 });

function scheduler(snapshot: LocalFirstSnapshot, over: Partial<CompactionSchedulerPorts> = {}) {
  // The queued job is never run: these tests are about WHETHER one is queued.
  const serialized = vi.fn(() => new Promise<void>(() => undefined));
  const ports = {
    io: { tail: () => ({ frames: 0, bytes: 0 }) },
    view: () => snapshot,
    exclusive: vi.fn(),
    serialized,
    backoff: { allowed: () => true, succeeded: vi.fn(), failed: vi.fn() },
    onBackgroundError: vi.fn(),
    retention: RULES,
    now: () => NOW,
    ...over,
  } as unknown as CompactionSchedulerPorts;
  return { scheduler: createCompactionScheduler(ports), serialized };
}

describe("compactIfRetained", () => {
  it("queues a fold only when the retention table has rows to forget", () => {
    const expired = scheduler(snapshotOf(row("old", "2020-01-01T00:00:00.000Z")));
    expired.scheduler.compactIfRetained();
    expect(expired.serialized).toHaveBeenCalledTimes(1);
    const fresh = scheduler(snapshotOf(row("new", "2026-12-12T00:00:00.000Z")));
    fresh.scheduler.compactIfRetained();
    expect(fresh.serialized).not.toHaveBeenCalled();
  });

  it("does nothing while a compaction is already pending", () => {
    const { scheduler: s, serialized } = scheduler(snapshotOf(row("old", "2020-01-01T00:00:00.000Z")));
    s.compactIfRetained();
    s.compactIfRetained();
    expect(serialized).toHaveBeenCalledTimes(1);
  });

  it("does nothing while the backoff is active", () => {
    const { scheduler: s, serialized } = scheduler(snapshotOf(row("old", "2020-01-01T00:00:00.000Z")), {
      backoff: { allowed: () => false, succeeded: vi.fn(), failed: vi.fn() },
    });
    s.compactIfRetained();
    expect(serialized).not.toHaveBeenCalled();
  });

  it("does nothing with an empty retention table, and never reads the view", () => {
    const view = vi.fn(() => snapshotOf(row("old", "2020-01-01T00:00:00.000Z")));
    const { scheduler: s, serialized } = scheduler(snapshotOf(), { retention: [], view });
    s.compactIfRetained();
    expect(serialized).not.toHaveBeenCalled();
    expect(view).not.toHaveBeenCalled();
  });
});
