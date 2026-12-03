import { describe, expect, it, vi } from "vitest";
import type { DurableLocalFirstStore } from "./durableLocalFirstStoreContract";
import { USAGE_RETENTION_DAYS, VSIX_PARTITIONS, usageRetentionCutoff } from "./localFirstPartitionRegistry";
import { foldRetiredUsage, scheduleUsageFold } from "./localFirstUsageUpkeep";

describe("the partition registry (AE-G077)", () => {
  it("routes messages, usage and project-data snapshots, one partition per type", () => {
    const types = VSIX_PARTITIONS.map((partition) => partition.index.entityType).sort();
    expect(types).toEqual(["message", "project-data-snapshot", "usage"]);
    expect(new Set(types).size).toBe(types.length);
  });

  it("the retention cutoff is 30 days before now", () => {
    expect(USAGE_RETENTION_DAYS).toBe(30);
    expect(usageRetentionCutoff(new Date("2026-12-02T00:00:00.000Z")).toISOString()).toBe("2026-11-02T00:00:00.000Z");
  });
});

/** A store whose reads fail: the fold must still let go of the usage partitions and report the failure. */
const failingStore = (release: () => void): DurableLocalFirstStore => ({
  read: () => Promise.reject(new Error("boom")),
  releasePartitions: release,
}) as unknown as DurableLocalFirstStore;

describe("usage upkeep", () => {
  it("releases the usage partitions even when the fold fails", async () => {
    const release = vi.fn();
    await expect(foldRetiredUsage(failingStore(release), "d1")).rejects.toThrow("boom");
    expect(release).toHaveBeenCalledWith("usage");
  });

  it("a failed scheduled fold is reported, not swallowed", async () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      scheduleUsageFold(failingStore(() => undefined), "d1", (line) => lines.push(line), 10);
      await vi.advanceTimersByTimeAsync(20);
      expect(lines).toEqual(["[local-first] usage fold failed: boom"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
