/**
 * Retention at the open must fold even when the journal's tail is EMPTY (a journal that is one base frame):
 * `shouldCompactJournal` is `frames >= maxFrames`, so a `maxFrames: 1` policy never trips on 0 frames and retention
 * would never compact. The fold is forced (`FORCE_COMPACTION`, `maxFrames: 0`).
 */

import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryLocalFirstStore, newLocalRecord, scanJournal, shouldCompactJournal } from "@builderforce/local-first";
import { createDurableLocalFirstStore } from "./durableLocalFirstStore";
import { createCompactionBackoff } from "./localFirstCompactionBackoff";
import { COMPACT_AFTER_ACKNOWLEDGED, FORCE_COMPACTION, createCompactionScheduler } from "./localFirstCompactionScheduler";
import { createNodeJournalIo, JOURNAL_FILE } from "./localFirstJournalIo";
import { VSIX_JOURNAL_RETENTION } from "./localFirstRetentionRules";

const directories: string[] = [];
const directory = async (): Promise<string> => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-retention-empty-tail-"));
  directories.push(root);
  return root;
};
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const OLD = "2020-01-01T00:00:00.000Z";
const expiredGate = (id: string) => ({
  ...newLocalRecord({ id, entityType: "run-outcome", payload: { kind: "gate" }, deviceId: "d" }),
  occurredAt: OLD,
  updatedAt: OLD,
});

describe("the forced policy", () => {
  it("is satisfied by an empty tail, which a one-frame policy is not", () => {
    expect(shouldCompactJournal({ frames: 0, bytes: 0 }, { maxFrames: 1 })).toBe(false);
    expect(shouldCompactJournal({ frames: 0, bytes: 0 }, FORCE_COMPACTION)).toBe(true);
  });
});

describe("retention compacts with an empty tail", { timeout: 30_000 }, () => {
  it("regression: reopening a journal that is ONE base frame (empty tail) still folds away its expired rows", async () => {
    const root = await directory();
    const first = createDurableLocalFirstStore(root);
    await first.transact(async (tx) => { await tx.put(expiredGate("gate-old")); });
    await first.flush();
    // The precondition this test exists for: nothing follows the base frame.
    expect((await createNodeJournalIo(root).load()).tailFrames).toBe(0);
    const rowIds = (): string[] =>
      (scanJournal(new Uint8Array(nodeFs.readFileSync(nodePath.join(root, JOURNAL_FILE)))).latest?.records ?? []).map((row) => row.id);
    expect(rowIds()).toContain("gate-old");

    const reopened = createDurableLocalFirstStore(root);
    await reopened.read(async () => undefined); // the open only: no write
    await reopened.flush(); // waits for the fold the open queued
    expect(rowIds()).not.toContain("gate-old");
    expect(await reopened.read((tx) => tx.get("run-outcome", "gate-old"))).toBeUndefined();
  });

  it("regression: the scheduler's compactIfRetained queues a compaction with an empty tail (it never did)", async () => {
    const memory = createMemoryLocalFirstStore();
    await memory.transact(async (tx) => { await tx.put(expiredGate("gate-old")); });
    const root = await directory();
    const errors: unknown[] = [];
    const queued: Array<Promise<void>> = [];
    const scheduler = createCompactionScheduler({
      io: {
        journalFile: nodePath.join(root, JOURNAL_FILE),
        tail: () => ({ frames: 0, bytes: 0 }),
        committedBytes: () => 0,
        identity: () => undefined,
        publishCompacted: async () => undefined,
        discardCompacted: async (path) => { await rm(path, { force: true }); },
      },
      view: () => memory.view(),
      // Reaching `exclusive` means the job got past the policy check with its EMPTY tail.
      exclusive: async () => { throw new Error("reached the lock"); },
      serialized: (work) => { const run = work(); queued.push(run.catch(() => undefined)); return run; },
      backoff: createCompactionBackoff(),
      onBackgroundError: (error) => { errors.push(error); },
      retention: VSIX_JOURNAL_RETENTION,
      compactAfterAcknowledged: COMPACT_AFTER_ACKNOWLEDGED,
    });
    scheduler.compactIfRetained();
    await Promise.all(queued);
    await new Promise((resolve) => setTimeout(resolve, 20)); // the scheduler's own catch reports on the next tick
    expect(queued).toHaveLength(1);
    expect(errors.map(String).join()).toContain("reached the lock");
  });
});
