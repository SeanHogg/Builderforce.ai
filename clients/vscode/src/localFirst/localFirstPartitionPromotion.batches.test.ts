/**
 * Batched promotion (AE-G077): a move of many rows is cut into batches of whole partitions, ONE crash-safe commit each,
 * and the lock is RELEASED between them so another window's commit interleaves. Under a commit's lock (`promoteLocked`)
 * at most ONE batch runs and `continueLater` schedules the rest as a later commit.
 */

import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defineRecordIndex,
  defineRecordPartition,
  encodeDeltaFrame,
  newLocalRecord,
  scanJournal,
  type LocalFirstDelta,
  type LocalRecord,
  type MemoryLocalFirstStore,
  type PartitionPointer,
} from "@builderforce/local-first";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { PointerTracker } from "./localFirstPartitionCommit";
import { V4_JOURNAL_FILE } from "./localFirstPartitionNames";
import { PROMOTION_BATCH_ROWS, createPartitionPromotion } from "./localFirstPartitionPromotion";
import { PROJECT_DATA_PARTITION } from "./projectDataSnapshots";

interface Use { clientChatId: string; tokens: number }
interface Msg { chatId: number; n: number }

const USAGE_BY_CHAT = defineRecordIndex<Use>("usage", "test.promotionBatches.usageByChat", (row) => row.payload.clientChatId);
const USAGE = defineRecordPartition<Use>({ index: USAGE_BY_CHAT, homeOf: (row) => row.payload.clientChatId });
const BY_CHAT = defineRecordIndex<Msg>("message", "test.promotionBatches.messageByChat", (row) => row.payload.chatId);
const MESSAGES = defineRecordPartition<Msg>({ index: BY_CHAT, homeOf: (row) => row.payload.chatId, ordinalOf: (row) => row.payload.n });
const ALL = [MESSAGES, USAGE, PROJECT_DATA_PARTITION] as const;
const BEFORE = [MESSAGES] as const;

const directories: string[] = [];
const directory = async (): Promise<string> => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-promotion-batches-"));
  directories.push(root);
  return root;
};
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const usageRow = (id: string, chat: string): LocalRecord<Use> =>
  newLocalRecord<Use>({ id, entityType: "usage", payload: { clientChatId: chat, tokens: 1 }, deviceId: "d1" });
/** Two partitions of exactly one batch each, so the move is two batches whichever partition is taken first. */
const twoBatchesOfUsage = (): LocalRecord<Use>[] => [
  ...Array.from({ length: PROMOTION_BATCH_ROWS }, (_, n) => usageRow(`a${n}`, "chat-a")),
  ...Array.from({ length: PROMOTION_BATCH_ROWS }, (_, n) => usageRow(`b${n}`, "chat-b")),
];

describe("createPartitionPromotion: batches under and between locks", () => {
  /** A main journal that holds `rows` (each a stub with no pointer yet); a commit names the pointers of the partitions it moved. */
  const fixture = async (extra: Partial<Parameters<typeof createPartitionPromotion>[0]> = {}) => {
    const rows = twoBatchesOfUsage();
    const byKey = new Map(rows.map((row) => [row.id, row]));
    const pointers: Record<string, PartitionPointer> = {};
    const events: string[] = [];
    const commits: LocalFirstDelta[] = [];
    const memory = {
      view: () => ({
        records: [], events: [], mappings: [], receipts: [], conflicts: [], cursors: {}, nextSequence: 1,
        stubs: rows.map((row) => ({
          id: row.id, entityType: "usage", home: row.payload.clientChatId, version: 1, deleted: false, deviceId: "d1", source: "local", destinationKey: "unbound", unbound: true,
        })),
        partitionPointers: pointers,
      }),
      read: (work: (tx: { get(type: string, id: string): Promise<LocalRecord | undefined> }) => Promise<unknown>) =>
        work({ get: async (_type, id) => byKey.get(id) }),
      evictPartitions: () => undefined,
    } as unknown as MemoryLocalFirstStore;
    // The lock: one holder at a time, in the order asked for (as the file lock serves waiters).
    let chain: Promise<unknown> = Promise.resolve();
    const underOpenLock = <T,>(work: () => Promise<T>): Promise<T> => {
      const run = chain.then(async () => { events.push("lock"); try { return await work(); } finally { events.push("unlock"); } });
      chain = run.then(() => undefined, () => undefined);
      return run;
    };
    let other: Promise<void> | undefined;
    const promotion = createPartitionPromotion({
      directory: await directory(),
      partitions: [USAGE],
      pointers: new PointerTracker(),
      memory: () => memory,
      underOpenLock,
      commitOpenDelta: async (delta) => {
        commits.push(delta);
        events.push(`batch:${delta.records?.length}`);
        for (const row of delta.records ?? []) pointers[`usage\u0000${(row as LocalRecord<Use>).payload.clientChatId}`] = { file: "x", length: 1 } as PartitionPointer;
        // Another window's commit asks for the lock while the FIRST batch holds it.
        if (commits.length === 1 && extra.continueLater === undefined) other = underOpenLock(async () => { events.push("other-window-commit"); });
      },
      report: (error) => { throw error; },
      declareAll: false,
      ...extra,
    });
    return { promotion, events, commits, otherDone: () => other };
  };

  it("regression: promote() releases the lock between batches, so another window's commit runs BETWEEN them", async () => {
    const { promotion, events, otherDone } = await fixture();
    expect(await promotion.promote()).toBe(2 * PROMOTION_BATCH_ROWS);
    await otherDone();
    expect(events).toEqual([
      "lock", `batch:${PROMOTION_BATCH_ROWS}`, "unlock",
      "lock", "other-window-commit", "unlock",
      "lock", `batch:${PROMOTION_BATCH_ROWS}`, "unlock",
    ]);
  });

  it("regression: promoteLocked() moves ONE batch, reports 0 (the caller must not fold main yet) and schedules the rest through continueLater", async () => {
    const continueLater = vi.fn();
    const { promotion, commits } = await fixture({ continueLater });
    expect(await promotion.promoteLocked()).toBe(0);
    expect(commits).toHaveLength(1);
    expect(commits[0]!.records).toHaveLength(PROMOTION_BATCH_ROWS);
    expect(continueLater).toHaveBeenCalledTimes(1);
    expect(promotion.hasPendingRows()).toBe(true);
  });

  it("regression: the remainder completes on the next promoteLocked(): the last batch reports its rows, schedules nothing and leaves nothing pending", async () => {
    const continueLater = vi.fn();
    const { promotion, commits } = await fixture({ continueLater });
    await promotion.promoteLocked();
    expect(await promotion.promoteLocked()).toBe(PROMOTION_BATCH_ROWS);
    expect(commits).toHaveLength(2);
    expect(new Set(commits.flatMap((delta) => (delta.records ?? []).map((row) => row.id))).size).toBe(2 * PROMOTION_BATCH_ROWS);
    expect(continueLater).toHaveBeenCalledTimes(1); // only the first batch had more waiting
    expect(promotion.hasPendingRows()).toBe(false);
    expect(promotion.hasPending()).toBe(false);
  });
});

const mainOf = (root: string) => scanJournal(new Uint8Array(nodeFs.readFileSync(nodePath.join(root, V4_JOURNAL_FILE)))).latest;
const usageInMain = (root: string): number => (mainOf(root)?.records ?? []).filter((row) => row.entityType === "usage").length;
const readUsageCount = (store: DurableLocalFirstStore): Promise<number> =>
  store.read(async (tx) => {
    let count = 0;
    await tx.scan<Use>("usage", () => { count += 1; });
    return count;
  });

describe("a store promotes in batches across commits (AE-G077)", { timeout: 60_000 }, () => {
  it("regression: a commit between two batches is NOT held until every batch finished, and the remainder completes in a later commit", async () => {
    const root = await directory();
    const old = createDurableLocalFirstStore(root, { partitions: BEFORE });
    await old.transact(async (tx) => { await tx.put(newLocalRecord({ id: "t1", entityType: "ticket", payload: { title: "t1" }, deviceId: "d1" })); });
    await old.flush();
    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true, onBackgroundError: (error) => errors.push(error) });
    await store.read(async () => undefined);
    // An older window appends 2 batches' worth of usage rows to main: this window's next commit tails them, then promotes.
    nodeFs.appendFileSync(store.journalFile, Buffer.from(encodeDeltaFrame({ records: twoBatchesOfUsage() })));

    // The continuation timer (50 ms) is captured, not run, so "between the batches" is a state the test can hold.
    const realSetTimeout = globalThis.setTimeout;
    const continuations: Array<() => void> = [];
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms === 50) { continuations.push(fn); return { unref() { /* captured */ } } as never; }
      return (realSetTimeout as (...args: unknown[]) => unknown)(fn, ms, ...rest);
    }) as never);

    await store.transact(async (tx) => { await tx.put(newLocalRecord({ id: "t2", entityType: "ticket", payload: { title: "t2" }, deviceId: "d1" })); });
    // That commit resolved having moved ONE batch: the other is still in main, and `continueLater` scheduled it.
    expect(usageInMain(root)).toBe(PROMOTION_BATCH_ROWS);
    expect(continuations).toHaveLength(1);

    // A commit issued now (between the batches) is served, not blocked behind the rest — and its own refresh may take the next batch.
    // Run the scheduled continuation first: it is an ordinary no-op commit whose refresh promotes the remainder.
    continuations[0]!();
    await store.flush();
    expect(usageInMain(root)).toBe(0);
    await store.transact(async (tx) => { await tx.put(newLocalRecord({ id: "t3", entityType: "ticket", payload: { title: "t3" }, deviceId: "d1" })); });
    vi.restoreAllMocks();

    await vi.waitFor(async () => {
      await store.flush();
      expect(usageInMain(root)).toBe(0);
    }, { timeout: 20_000, interval: 51 });
    expect(errors).toEqual([]);
    expect(await readUsageCount(store)).toBe(2 * PROMOTION_BATCH_ROWS);
    expect(await readUsageCount(createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true }))).toBe(2 * PROMOTION_BATCH_ROWS);
  });
});
