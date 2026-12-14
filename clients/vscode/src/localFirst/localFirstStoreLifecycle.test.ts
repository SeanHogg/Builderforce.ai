/**
 * The modules the durable store was split into: the commit lane (queue + lock + refresh + promotion) and the open
 * lifecycle (opened once, retried after a failure, what it queues once it resolves).
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCommitLane } from "./localFirstCommitLane";
import { createCommitStages } from "./localFirstCommitStages";
import type { JournalSync } from "./localFirstJournalSync";
import type { LoadedJournal, NodeJournalIo } from "./localFirstJournalTypes";
import type { LocalFirstFileLock } from "./localFirstLock";
import { createStoreOpen } from "./localFirstStoreOpen";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const directory = async (): Promise<string> => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-store-lifecycle-"));
  directories.push(root);
  return root;
};

describe("createCommitLane", () => {
  const laneFixture = async (extra: { promoteAfterRefresh?: () => Promise<void> } = {}) => {
    const events: string[] = [];
    const lock = { acquire: async () => { events.push("acquire"); }, release: async () => { events.push("release"); } } as unknown as LocalFirstFileLock;
    const sync = { refreshForCommit: async () => { events.push("refresh"); }, applyTail: vi.fn(), adopt: vi.fn() } as unknown as JournalSync;
    const io = { epoch: () => 0, readTail: async () => ({ kind: "unchanged" as const }), load: vi.fn() } as unknown as NodeJournalIo;
    const lane = createCommitLane({
      directory: await directory(), lock, io, sync, stages: createCommitStages(),
      ensureOpen: async () => { events.push("open"); },
      ...extra,
    });
    return { lane, events };
  };

  it("serialized runs one job at a time, in the order asked for, and a failure does not stop the queue", async () => {
    const { lane } = await laneFixture();
    const order: string[] = [];
    const slow = lane.serialized(async () => { order.push("slow:start"); await new Promise((resolve) => setTimeout(resolve, 20)); order.push("slow:end"); });
    const failing = lane.serialized(async () => { order.push("failing"); throw new Error("boom"); });
    const last = lane.serialized(async () => { order.push("last"); });
    await expect(failing).rejects.toThrow("boom");
    await Promise.all([slow, last]);
    expect(order).toEqual(["slow:start", "slow:end", "failing", "last"]);
    await lane.settled();
  });

  it("exclusive opens, takes the lock, catches up, promotes, runs the work and releases — in that order", async () => {
    const { events, lane } = await laneFixture({ promoteAfterRefresh: async () => { events.push("promote"); } });
    expect(await lane.exclusive(async () => { events.push("work"); return 7; })).toBe(7);
    expect(events).toEqual(["open", "acquire", "refresh", "promote", "work", "release"]);
  });

  it("exclusive releases the lock when the work throws, and when the catch-up throws", async () => {
    const { events, lane } = await laneFixture();
    await expect(lane.exclusive(async () => { throw new Error("work failed"); })).rejects.toThrow("work failed");
    expect(events.at(-1)).toBe("release");
    const failingSync = await laneFixture();
    const sync = { refreshForCommit: async () => { throw new Error("refresh failed"); } } as unknown as JournalSync;
    const lane2 = createCommitLane({
      directory: await directory(), sync, stages: createCommitStages(),
      lock: { acquire: async () => { failingSync.events.push("acquire"); }, release: async () => { failingSync.events.push("release"); } } as unknown as LocalFirstFileLock,
      io: { epoch: () => 0 } as unknown as NodeJournalIo,
      ensureOpen: async () => undefined,
    });
    await expect(lane2.exclusive(async () => 1)).rejects.toThrow("refresh failed");
    expect(failingSync.events).toEqual(["acquire", "release"]);
  });
});

describe("createStoreOpen", () => {
  const loaded: LoadedJournal = { latest: undefined, frames: 0, committedBytes: 0, tailFrames: 0, tailBytes: 0, identity: undefined };
  const openFixture = async (load: () => Promise<LoadedJournal>, mergeLegacyWrites: () => Promise<void> = async () => undefined) => {
    const root = await directory();
    const compactNow = vi.fn();
    const compactIfRetained = vi.fn();
    // As the store wires it: every adopted journal marks the state loaded.
    const adopt = vi.fn(() => open.markLoaded());
    const migrateBacklog = vi.fn(async () => false);
    const open = createStoreOpen({
      directory: root,
      snapshotFile: nodePath.join(root, "local-first-v1.json"),
      io: { load } as unknown as NodeJournalIo,
      partitioned: undefined,
      stages: createCommitStages(),
      recovery: { importLegacy: vi.fn(async () => undefined), retirePreV3Snapshot: vi.fn(async () => undefined) },
      adopt,
      promotion: () => undefined,
      mergeLegacyWrites,
      migrateBacklog,
      compaction: () => ({ compactNow, compactIfRetained }),
      onBackgroundError: () => undefined,
    });
    return { open, compactNow, compactIfRetained, adopt, migrateBacklog };
  };

  it("opens ONCE however many callers ask, then asks the retention fold", async () => {
    const load = vi.fn(async () => loaded);
    const { open, compactIfRetained, compactNow, adopt } = await openFixture(load);
    expect(open.isOpen()).toBe(false);
    await Promise.all([open.ensureOpen(), open.ensureOpen(), open.ensureOpen()]);
    await open.ensureOpen();
    expect(load).toHaveBeenCalledTimes(1);
    expect(adopt).toHaveBeenCalledTimes(1);
    expect(open.isOpen()).toBe(true);
    expect(compactIfRetained).toHaveBeenCalledTimes(1);
    expect(compactNow).not.toHaveBeenCalled();
  });

  it("folds main right after the open when something asked for it (a promotion that moved rows)", async () => {
    const { open, compactNow, compactIfRetained } = await openFixture(async () => loaded);
    open.compactAfterOpen();
    await open.ensureOpen();
    expect(compactNow).toHaveBeenCalledTimes(1);
    expect(compactIfRetained).not.toHaveBeenCalled();
  });

  it("regression: ensureLoaded resolves as soon as the state is adopted, while the open's housekeeping is still running", async () => {
    let release!: () => void;
    const housekeeping = new Promise<void>((resolve) => { release = resolve; });
    const { open, compactIfRetained } = await openFixture(async () => ({ ...loaded, state: {} as never }), () => housekeeping);
    await open.ensureLoaded(); // a read of the chat history waits for this, and only this
    expect(open.isOpen()).toBe(false);
    expect(compactIfRetained).not.toHaveBeenCalled();
    release();
    await open.ensureOpen();
    expect(open.isOpen()).toBe(true);
  });

  it("regression: ensureLoaded rejects when the open fails before any state is adopted, and works again after", async () => {
    let attempts = 0;
    const { open } = await openFixture(async () => { attempts += 1; if (attempts === 1) throw new Error("disk gone"); return loaded; });
    await expect(open.ensureLoaded()).rejects.toThrow("disk gone");
    await open.ensureLoaded();
    expect(attempts).toBe(2);
  });

  it("a failed open is forgotten: the next call tries again", async () => {
    let attempts = 0;
    const { open } = await openFixture(async () => { attempts += 1; if (attempts === 1) throw new Error("disk gone"); return loaded; });
    await expect(open.ensureOpen()).rejects.toThrow("disk gone");
    expect(open.isOpen()).toBe(false);
    await open.ensureOpen();
    expect(open.isOpen()).toBe(true);
    expect(attempts).toBe(2);
  });
});
