/**
 * The partition promotion (AE-G077 review; the CONTRACT is live, `PARTITION_PROMOTION_ENABLED` on since 2026-12-13):
 * declarations at open, promotion after every refresh (a tail as much as a reload), compaction refusing while rows wait
 * in main, a failed promotion that does not fail the store, and the flag (both values, the OFF one as the rollback shape). Partitions are declared over test indexes, as
 * `localFirstPartitionPromotion.test.ts` does.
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
  type LocalFirstSnapshot,
  type LocalRecord,
} from "@builderforce/local-first";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { PARTITIONS_DIR, V4_JOURNAL_FILE } from "./localFirstPartitionNames";
import { PARTITION_PROMOTION_ENABLED } from "./localFirstPartitionRegistry";
import { PROJECT_DATA_PARTITION } from "./projectDataSnapshots";

interface Msg { chatId: number; n: number }
interface Use { clientChatId: string; tokens: number }

const BY_CHAT = defineRecordIndex<Msg>("message", "test.promotionStore.messageByChat", (row) => row.payload.chatId);
const MESSAGES = defineRecordPartition<Msg>({ index: BY_CHAT, homeOf: (row) => row.payload.chatId, ordinalOf: (row) => row.payload.n });
const USAGE_BY_CHAT = defineRecordIndex<Use>("usage", "test.promotionStore.usageByChat", (row) => row.payload.clientChatId);
const USAGE = defineRecordPartition<Use>({ index: USAGE_BY_CHAT, homeOf: (row) => row.payload.clientChatId });
const ALL = [MESSAGES, USAGE, PROJECT_DATA_PARTITION] as const;
const BEFORE = [MESSAGES] as const;

const directories: string[] = [];
async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-promotion-store-"));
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

/** A store an older build wrote: no usage partition, a ticket and a message, so the journal exists. */
async function seedOldStore(root: string): Promise<void> {
  const old = createDurableLocalFirstStore(root, { partitions: BEFORE });
  await old.transact(async (tx) => {
    await tx.put(ticket("t1"));
    await tx.put(newLocalRecord<Msg>({ id: "m1", entityType: "message", payload: { chatId: 1, n: 1 }, deviceId: "d1" }));
  });
  await old.flush();
}

/** What an older build's commit looks like to this one: a main frame carrying usage ROWS, with no stub and no partition. */
const appendOldBuildUsage = (store: DurableLocalFirstStore): void => {
  const frame = encodeDeltaFrame({ records: [usageRow("u1", "c1", 10), usageRow("u2", "c1", 20), usageRow("u3", "c2", 30)] });
  nodeFs.appendFileSync(store.journalFile, Buffer.from(frame));
};

const ROWS = ["u1:10", "u2:20", "u3:30"];

describe("PARTITION_PROMOTION_ENABLED (the CONTRACT is live)", () => {
  it("ships ON: the CONTRACT push (2026-12-13) flipped it", () => {
    expect(PARTITION_PROMOTION_ENABLED).toBe(true);
  });

  it("regression: with the flag ON, open persists the declaration of EVERY declared type, even one with no rows", async () => {
    const root = await directory();
    await seedOldStore(root);
    expect(declaredIn(root)).not.toContain("usage");
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true });
    await store.read(async () => undefined);
    await store.flush();
    expect(declaredIn(root)).toEqual(["message", "project-data-snapshot", "usage"]);
  });

  it("regression: with the flag OFF open persists no declaration and moves no row", async () => {
    const root = await directory();
    await seedOldStore(root);
    for (const options of [{ partitionPromotion: false }]) {
      const store = createDurableLocalFirstStore(root, { partitions: ALL, ...options });
      await store.read(async () => undefined);
      await store.flush();
      expect(declaredIn(root)).not.toContain("usage");
      expect(declaredIn(root)).not.toContain("project-data-snapshot");
    }
  });

  it("regression: omitting the option takes the ON default: open persists all three declarations", async () => {
    const root = await directory();
    await seedOldStore(root);
    const store = createDurableLocalFirstStore(root, { partitions: ALL });
    await store.read(async () => undefined);
    await store.flush();
    expect(declaredIn(root)).toEqual(["message", "project-data-snapshot", "usage"]);
  });

  it("regression: with the flag OFF the store still ROUTES a write of a declared type into its partition", async () => {
    const root = await directory();
    await seedOldStore(root);
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: false });
    await store.transact(async (tx) => { await tx.put(usageRow("w1", "c9", 5)); });
    expect(usageInMain(root)).toBe(0);
    expect(usageFiles(root)).toHaveLength(1);
    expect(await readUsage(createDurableLocalFirstStore(root, { partitions: ALL }))).toEqual(["w1:5"]);
  });
});

describe("declarations are lazy on a store that has not committed", () => {
  it("regression: open writes no journal; a rolled-back transaction leaves none; the first commit carries the declarations AND the records", async () => {
    const root = await directory();
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true });
    await store.read(async () => undefined);
    await store.flush();
    expect(nodeFs.existsSync(store.journalFile)).toBe(false);

    await expect(store.transact(async (tx) => { await tx.put(ticket("t0")); throw new Error("boom"); })).rejects.toThrow("boom");
    await store.flush();
    expect(nodeFs.existsSync(store.journalFile)).toBe(false);

    await store.transact(async (tx) => { await tx.put(ticket("t1")); });
    await store.flush();
    expect(mainOf(root)?.records.some((row) => row.id === "t1")).toBe(true);
    expect(declaredIn(root)).toEqual(["message", "project-data-snapshot", "usage"]);
    const reopened = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true });
    expect(await readUsage(reopened)).toEqual([]);
    await reopened.flush();
    expect(declaredIn(root)).toEqual(["message", "project-data-snapshot", "usage"]);
  });
});

describe("rows an older build wrote to main arrive by TAIL (AE-G077 data loss)", { timeout: 30_000 }, () => {
  it("regression: flag ON — a commit's refresh promotes rows that arrived by tail, and no row is lost across compaction and reopen", async () => {
    const root = await directory();
    await seedOldStore(root);
    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true, compaction: { maxFrames: 1 }, onBackgroundError: (error) => errors.push(error) });
    await store.read(async () => undefined);
    appendOldBuildUsage(store);
    await store.transact(async (tx) => { await tx.put(ticket("t2")); }); // its refresh tails the rows, then promotes them
    await store.flush();
    expect(errors).toEqual([]);
    expect(usageInMain(root)).toBe(0);
    expect(await readUsage(store)).toEqual(ROWS);
    expect(await readUsage(createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true }))).toEqual(ROWS);
  });

  it("regression: flag OFF — compaction REFUSES (and says so) while those rows wait in main, so none is lost on reopen", async () => {
    const root = await directory();
    await seedOldStore(root);
    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: false, compaction: { maxFrames: 1 }, onBackgroundError: (error) => errors.push(error) });
    await store.read(async () => undefined);
    appendOldBuildUsage(store);
    await store.transact(async (tx) => { await tx.put(ticket("t2")); });
    await store.flush();
    expect(errors.some((error) => String(error).includes("compaction deferred"))).toBe(true);
    expect(usageInMain(root)).toBe(3); // main was not folded without them
    expect(await readUsage(createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: false }))).toEqual(ROWS);
    // The contract push then moves them, still all there.
    const later = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true });
    expect(await readUsage(later)).toEqual(ROWS);
    await later.flush();
    expect(usageInMain(root)).toBe(0);
  });

  it("regression: rows another window's journal brings by RELOAD are promoted by the same refresh", async () => {
    const root = await directory();
    const store = createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true });
    await store.read(async () => undefined); // opens an empty directory: nothing declared yet
    // An older window then creates the journal, with a usage row in main (it declares nothing, so it may write it).
    const old = createDurableLocalFirstStore(root, { partitions: BEFORE });
    await old.transact(async (tx) => { await tx.put(usageRow("u1", "c1", 10)); });
    await old.flush();
    expect(usageInMain(root)).toBe(1);
    await store.transact(async (tx) => { await tx.put(ticket("t2")); }); // its refresh reloads the journal, then promotes
    await store.flush();
    expect(usageInMain(root)).toBe(0);
    expect(await readUsage(createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true }))).toEqual(["u1:10"]);
  });
});

describe("a failed promotion does not fail the store (AE-G077)", { timeout: 30_000 }, () => {
  it("regression: the open succeeds 'promotion pending', the failure is reported, and the promotion is retried until it lands", async () => {
    const root = await directory();
    const legacy = createDurableLocalFirstStore(root, { partitions: BEFORE });
    await legacy.transact(async (tx) => {
      await tx.put(ticket("t1"));
      for (const row of [usageRow("u1", "c1", 10), usageRow("u2", "c1", 20), usageRow("u3", "c2", 30)]) await tx.put(row);
    });
    await legacy.flush();
    expect(usageInMain(root)).toBe(3);

    const real = nodeFs.promises.open.bind(nodeFs.promises);
    const refuse = vi.spyOn(nodeFs.promises, "open").mockImplementation(((path: nodeFs.PathLike, ...rest: unknown[]) =>
      String(path).endsWith(V4_JOURNAL_FILE) && typeof rest[0] === "number"
        ? Promise.reject(new Error("disk full"))
        : (real as (...args: unknown[]) => unknown)(path, ...rest)) as never);
    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, {
      partitions: ALL, partitionPromotion: true, promotionRetryDelayMs: () => 20, onBackgroundError: (error) => errors.push(error),
    });
    // The open resolves, with the rows readable from memory.
    expect(await readUsage(store)).toEqual(ROWS);
    expect(errors.some((error) => String(error).includes("disk full"))).toBe(true);
    expect(usageInMain(root)).toBe(3);

    refuse.mockRestore();
    await vi.waitFor(async () => {
      await store.flush();
      expect(usageInMain(root)).toBe(0);
    }, { timeout: 10_000, interval: 50 });
    expect(await readUsage(createDurableLocalFirstStore(root, { partitions: ALL, partitionPromotion: true }))).toEqual(ROWS);
  });
});
