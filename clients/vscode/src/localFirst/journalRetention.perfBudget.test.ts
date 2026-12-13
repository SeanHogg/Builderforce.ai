/**
 * PERF BUDGET (deterministic): the local-first journal's ON-DISK size after retention. 2026-12-13: a 157 MB journal made commits take
 * 0.3-20 s. Bytes are counted from the real frame encoder, never timed: 10,000 expired device-only appends are committed, then the
 * host's compaction step (retention, then the base written as bounded frames) must leave the file under the baseline's cap.
 */

import { describe, expect, it } from "vitest";
import {
  applyJournalRetention, createMemoryLocalFirstStore, encodeDeltaFrame, newLocalRecord, snapshotFrames,
  type LocalFirstSnapshot, type RetentionRule,
} from "@builderforce/local-first";
import { perfBaselineForTests } from "../diagnostics/perfBaseline.test-util";

const APPENDS = 10_000;
const BATCH = 500;
const DAY_MS = 86_400_000;
const budget = perfBaselineForTests().budgets.journalBytesAfterRetention10k.max;
const RULES: readonly RetentionRule[] = [{ entityType: "run-outcome", maxAgeDays: 30, sync: "device-only" }];
const noPause = (): Promise<void> => Promise.resolve();

const outcome = (index: number, at: string) => ({
  ...newLocalRecord({ id: `outcome-${index}`, entityType: "run-outcome", payload: { n: index, text: "x".repeat(300) }, deviceId: "device-1", occurredAt: at }),
});

async function bytesOf(snapshot: LocalFirstSnapshot): Promise<number> {
  let total = 0;
  for await (const frame of snapshotFrames(snapshot, noPause)) total += frame.byteLength;
  return total;
}

/** 10,000 appends: the first 9,990 are older than the retention window, the last 10 are fresh. */
async function journalAfterAppends(): Promise<{ snapshot: LocalFirstSnapshot; tailBytes: number }> {
  const old = new Date(Date.now() - 90 * DAY_MS).toISOString();
  const fresh = new Date().toISOString();
  let tailBytes = 0;
  const store = createMemoryLocalFirstStore({ records: [] }, { onCommit: async (delta) => { tailBytes += encodeDeltaFrame(delta).byteLength; } });
  for (let from = 0; from < APPENDS; from += BATCH) {
    await store.transact(async (tx) => {
      for (let i = from; i < from + BATCH; i++) await tx.put(outcome(i, i < APPENDS - 10 ? old : fresh));
    });
  }
  return { snapshot: store.view(), tailBytes };
}

describe("regression: a journal of 10k appends stays bounded on disk after retention", () => {
  it("compacting WITHOUT retention would exceed the cap, so the budget is meaningful", async () => {
    const { snapshot, tailBytes } = await journalAfterAppends();
    expect(snapshot.records).toHaveLength(APPENDS);
    expect(tailBytes).toBeGreaterThan(budget);
    expect(await bytesOf(snapshot)).toBeGreaterThan(budget);
  });

  it("the compacted base after retention is at most the baseline's cap and keeps the fresh rows", async () => {
    const { snapshot } = await journalAfterAppends();
    const { snapshot: retained, dropped } = applyJournalRetention(snapshot, RULES, new Date());
    expect(dropped).toHaveLength(APPENDS - 10);
    const freshIds = Array.from({ length: 10 }, (_, i) => `outcome-${APPENDS - 10 + i}`).sort();
    expect(retained.records.map((row) => row.id).sort()).toEqual(freshIds);
    expect(await bytesOf(retained)).toBeLessThanOrEqual(budget);
  });
});
