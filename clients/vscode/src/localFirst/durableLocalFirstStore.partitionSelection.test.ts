/**
 * The flag-OFF selection (the EXPAND shape, shipped 2026-12-03; the flag has been ON since 2026-12-13 and this path is the
 * rollback shape) must not change the on-disk format (data-loss blockers on 1015551d2):
 *   1. flag off, a type the journal does not declare is NOT actively partitioned: its writes stay ordinary rows in main
 *      and no declaration is persisted (an older build would throw `local_first_partition_undeclared`);
 *   2. a partition with a pointer can still have raw rows in main (an older window appended one): they are pending
 *      whatever the pointer state — promoted INTO the existing partition (flag on) or blocking compaction (flag off);
 *   3. flag off and nothing declared: compaction is never blocked.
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
  type AnyRecordPartition,
  type LocalFirstSnapshot,
  type LocalRecord,
} from "@builderforce/local-first";
import { MESSAGE_PARTITION, USAGE_PARTITION } from "@seanhogg/builderforce-brain-embedded";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { PARTITIONS_DIR, V4_JOURNAL_FILE } from "./localFirstPartitionNames";
import { activePartitions, VSIX_PARTITIONS } from "./localFirstPartitionRegistry";
import { PROJECT_DATA_PARTITION } from "./projectDataSnapshots";

interface Msg { chatId: number; n: number }
interface Use { clientChatId: string; tokens: number }

const BY_CHAT = defineRecordIndex<Msg>("message", "test.partitionSelection.messageByChat", (row) => row.payload.chatId);
const MESSAGES = defineRecordPartition<Msg>({ index: BY_CHAT, homeOf: (row) => row.payload.chatId, ordinalOf: (row) => row.payload.n });
const USAGE_BY_CHAT = defineRecordIndex<Use>("usage", "test.partitionSelection.usageByChat", (row) => row.payload.clientChatId);
const USAGE = defineRecordPartition<Use>({ index: USAGE_BY_CHAT, homeOf: (row) => row.payload.clientChatId });
const ALL = [MESSAGES, USAGE, PROJECT_DATA_PARTITION] as const;

/** What `activePartitions` does with the flag off, over the test partitions. */
const flagOffSelection = (declared: ReadonlySet<string>): readonly AnyRecordPartition[] =>
  ALL.filter((partition) => partition === MESSAGES || declared.has(partition.index.entityType as string));

const directories: string[] = [];
async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-partition-selection-"));
  directories.push(created);
  return created;
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const usageRow = (id: string, chat: string, tokens: number): LocalRecord<Use> =>
  newLocalRecord<Use>({ id, entityType: "usage", payload: { clientChatId: chat, tokens }, deviceId: "d1" });
const ticket = (id: string): LocalRecord => newLocalRecord({ id, entityType: "ticket", payload: { title: id }, deviceId: "d1" });

const mainOf = (root: string): LocalFirstSnapshot | undefined => scanJournal(new Uint8Array(nodeFs.readFileSync(nodePath.join(root, V4_JOURNAL_FILE)))).latest;
const usageInMain = (root: string): number => (mainOf(root)?.records ?? []).filter((row) => row.entityType === "usage").length;
const declaredIn = (root: string): string[] => (mainOf(root)?.partitionDeclarations ?? []).map((declaration) => declaration.entityType as string).sort();
const usageFiles = (root: string): string[] => {
  const dir = nodePath.join(root, PARTITIONS_DIR);
  return nodeFs.existsSync(dir) ? nodeFs.readdirSync(dir).filter((name) => name.startsWith("usage.") && name.endsWith(".journal")) : [];
};
const readUsage = (store: DurableLocalFirstStore): Promise<string[]> =>
  store.read(async (tx) => {
    const ids: string[] = [];
    await tx.scan<Use>("usage", (row) => { ids.push(`${row.id}:${row.payload.tokens}`); });
    return ids.sort();
  });
const appendRawUsage = (store: DurableLocalFirstStore, rows: LocalRecord<Use>[]): void => {
  nodeFs.appendFileSync(store.journalFile, Buffer.from(encodeDeltaFrame({ records: rows })));
};

const flagOff = (root: string, extra: Record<string, unknown> = {}): DurableLocalFirstStore =>
  createDurableLocalFirstStore(root, { partitions: ALL, activePartitions: flagOffSelection, partitionPromotion: false, ...extra });

describe("activePartitions (the flag-off selection, kept for a rollback)", () => {
  it("flag off: only the message partition, plus any type the journal already declares", () => {
    expect(activePartitions([], false)).toEqual([MESSAGE_PARTITION]);
    expect(activePartitions(["usage"], false)).toEqual([MESSAGE_PARTITION, USAGE_PARTITION]);
    expect(activePartitions(["project-data-snapshot", "usage"], false)).toEqual(VSIX_PARTITIONS);
  });

  it("flag on: every registered partition", () => {
    expect(activePartitions([], true)).toEqual(VSIX_PARTITIONS);
  });
});

describe("regression: flag off does not declare or partition a type the journal lacks", { timeout: 30_000 }, () => {
  it("regression: a usage write stays an ordinary main row, declares nothing, and reads back (also after reopen)", async () => {
    const root = await directory();
    const store = flagOff(root);
    await store.transact(async (tx) => {
      await tx.put(ticket("t1"));
      await tx.put(usageRow("w1", "c9", 5));
    });
    await store.flush();
    expect(declaredIn(root)).not.toContain("usage");
    expect(declaredIn(root)).not.toContain("project-data-snapshot");
    expect(usageInMain(root)).toBe(1);
    expect(usageFiles(root)).toHaveLength(0);
    expect(await readUsage(store)).toEqual(["w1:5"]);
    expect(await readUsage(flagOff(root))).toEqual(["w1:5"]);
  });

  it("regression: a journal that ALREADY declares usage still reads and writes through its partition", async () => {
    const root = await directory();
    const later = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true }); // a CONTRACT build wrote it
    await later.transact(async (tx) => { await tx.put(usageRow("a1", "c1", 1)); });
    await later.flush();
    expect(declaredIn(root)).toContain("usage");

    const store = flagOff(root);
    await store.transact(async (tx) => { await tx.put(usageRow("a2", "c1", 2)); });
    await store.flush();
    expect(usageInMain(root)).toBe(0);
    expect(usageFiles(root)).toHaveLength(1);
    expect(await readUsage(flagOff(root))).toEqual(["a1:1", "a2:2"]);
  });

  it("regression: nothing declared and usage rows in main — compaction is NOT blocked", async () => {
    const root = await directory();
    const errors: unknown[] = [];
    const store = flagOff(root, { compaction: { maxFrames: 1 }, onBackgroundError: (error: unknown) => errors.push(error) });
    await store.transact(async (tx) => { await tx.put(ticket("t1")); });
    appendRawUsage(store, [usageRow("u1", "c1", 10), usageRow("u2", "c1", 20)]);
    await store.transact(async (tx) => { await tx.put(ticket("t2")); });
    await store.flush();
    expect(errors.some((error) => String(error).includes("compaction deferred"))).toBe(false);
    expect(await readUsage(store)).toEqual(["u1:10", "u2:20"]);
    expect(await readUsage(flagOff(root))).toEqual(["u1:10", "u2:20"]);
  });
});

describe("regression: a partition with a pointer can still have raw rows in main", { timeout: 30_000 }, () => {
  /** A chat whose usage partition already has a pointer (written by a store that declares usage). */
  async function seedPointer(root: string): Promise<void> {
    const seed = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true });
    await seed.transact(async (tx) => { await tx.put(usageRow("u0", "c1", 5)); });
    await seed.flush();
    expect(usageFiles(root)).toHaveLength(1);
  }

  it("regression: flag on — the raw row for a chat WITH a pointer is promoted into that partition and survives compaction + reopen", async () => {
    const root = await directory();
    await seedPointer(root);
    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true, compaction: { maxFrames: 1 }, onBackgroundError: (error) => errors.push(error) });
    await store.read(async () => undefined);
    appendRawUsage(store, [usageRow("u1", "c1", 10)]);
    await store.transact(async (tx) => { await tx.put(ticket("t2")); }); // refresh tails the row, promotes it, compaction folds main
    await store.flush();
    expect(errors).toEqual([]);
    expect(usageInMain(root)).toBe(0);
    expect(usageFiles(root)).toHaveLength(1); // appended to the existing partition, no second file
    expect(await readUsage(store)).toEqual(["u0:5", "u1:10"]);
    expect(await readUsage(createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true }))).toEqual(["u0:5", "u1:10"]);
  });

  it("regression: flag off — compaction REFUSES while the raw row waits, so it survives reopen and the CONTRACT build then moves it", async () => {
    const root = await directory();
    await seedPointer(root);
    const errors: unknown[] = [];
    const store = flagOff(root, { compaction: { maxFrames: 1 }, onBackgroundError: (error: unknown) => errors.push(error) });
    await store.read(async () => undefined);
    appendRawUsage(store, [usageRow("u1", "c1", 10)]);
    await store.transact(async (tx) => { await tx.put(ticket("t2")); });
    await store.flush();
    expect(errors.some((error) => String(error).includes("compaction deferred"))).toBe(true);
    expect(usageInMain(root)).toBe(1); // main was not folded without it
    const reopened = flagOff(root);
    await reopened.read(async () => undefined);
    await reopened.flush();
    expect(usageInMain(root)).toBe(1);
    const contract = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true });
    expect(await readUsage(contract)).toEqual(["u0:5", "u1:10"]);
    await contract.flush();
    expect(usageInMain(root)).toBe(0);
  });
});
