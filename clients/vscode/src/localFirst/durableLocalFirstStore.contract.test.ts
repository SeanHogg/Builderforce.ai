/**
 * The CONTRACT push (2026-12-13) of the partition migration, and `change-set`, the one type still at the EXPAND step:
 *   - with `PARTITION_PROMOTION_ENABLED` on, rows an older build left in main (usage, project-data, messages) move to
 *     their partitions, the usage fold keeps every chat's spend sums, and compaction is never blocked forever;
 *   - `change-set` is READ and ROUTED when a journal already declares it, but a fresh journal does not declare it
 *     (THE NEXT PUSH moves it into `VSIX_PARTITIONS`).
 */

import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  defineRecordIndex,
  defineRecordPartition,
  encodeDeltaFrame,
  newLocalRecord,
  scanJournal,
  type LocalFirstSnapshot,
  type LocalRecord,
} from "@builderforce/local-first";
import { MESSAGE_PARTITION, USAGE_PARTITION, type RunUsageValue } from "@seanhogg/builderforce-brain-embedded";
import { CHANGE_SET_PARTITION } from "./changeSetPartition";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { PARTITIONS_DIR, V4_JOURNAL_FILE } from "./localFirstPartitionNames";
import { activePartitions, EXPAND_ONLY_PARTITIONS, PARTITION_PROMOTION_ENABLED, VSIX_KNOWN_PARTITIONS, VSIX_PARTITIONS } from "./localFirstPartitionRegistry";
import { PROJECT_DATA_PARTITION } from "./projectDataSnapshots";
import { foldRetiredUsage } from "./localFirstUsageUpkeep";

const DEVICE = "d1";
const NOW = new Date("2026-12-02T00:00:00.000Z");

interface Msg { chatId: number; n: number }
const BY_CHAT = defineRecordIndex<Msg>("message", "test.contract.messageByChat", (row) => row.payload.chatId);
const MESSAGES = defineRecordPartition<Msg>({ index: BY_CHAT, homeOf: (row) => row.payload.chatId, ordinalOf: (row) => row.payload.n });

const directories: string[] = [];
const directory = async (): Promise<string> => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-contract-"));
  directories.push(root);
  return root;
};
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })));
});

const mainOf = (root: string): LocalFirstSnapshot | undefined =>
  scanJournal(new Uint8Array(nodeFs.readFileSync(nodePath.join(root, V4_JOURNAL_FILE)))).latest;
const inMain = (root: string, type: string): number => (mainOf(root)?.records ?? []).filter((row) => row.entityType === type).length;
const declaredIn = (root: string): string[] => (mainOf(root)?.partitionDeclarations ?? []).map((d) => d.entityType as string).sort();
const filesOf = (root: string, type: string): string[] => {
  const dir = nodePath.join(root, PARTITIONS_DIR);
  return nodeFs.existsSync(dir) ? nodeFs.readdirSync(dir).filter((name) => name.startsWith(`${type}.`) && name.endsWith(".journal")) : [];
};

const usage = (id: string, at: string, chat: string, prompt: number): LocalRecord<RunUsageValue> =>
  newLocalRecord<RunUsageValue>({
    id, entityType: "usage", deviceId: DEVICE, occurredAt: at,
    payload: {
      clientEventId: id, clientChatId: chat, runKey: 1, model: "openai/gpt-x", route: "gateway",
      promptTokens: prompt, completionTokens: 5, cacheReadTokens: 0, cacheCreationTokens: 0, at,
    },
  });
const snapshotRow = (id: string): LocalRecord => newLocalRecord({ id, entityType: "project-data-snapshot", payload: { n: id }, deviceId: DEVICE });
const message = (id: string, chatId: number, n: number): LocalRecord<Msg> =>
  newLocalRecord<Msg>({ id, entityType: "message", payload: { chatId, n }, deviceId: DEVICE });

const spendByChat = (store: DurableLocalFirstStore): Promise<Record<string, number>> =>
  store.read(async (tx) => {
    const sums: Record<string, number> = {};
    await tx.scan<RunUsageValue>("usage", (row) => {
      sums[row.payload.clientChatId] = (sums[row.payload.clientChatId] ?? 0) + row.payload.promptTokens;
    });
    return sums;
  });

describe("the CONTRACT flag", () => {
  it("is ON and activates every registered partition", () => {
    expect(PARTITION_PROMOTION_ENABLED).toBe(true);
    expect(activePartitions([])).toEqual(VSIX_PARTITIONS);
    expect(VSIX_PARTITIONS.map((p) => p.index.entityType).sort()).toEqual(["message", "project-data-snapshot", "usage"]);
  });
});

describe("regression: promotion with the flag on", { timeout: 30_000 }, () => {
  it("regression: usage and project-data rows an older build left in main move to partitions, and the fold keeps every chat's spend", async () => {
    const root = await directory();
    // An older build (message partition only): usage and project-data are ordinary rows in main.
    const old = createDurableLocalFirstStore(root, { partitions: [MESSAGE_PARTITION], partitionPromotion: false });
    await old.transact(async (tx) => {
      await tx.put(usage("a1", "2026-10-01T10:00:00.000Z", "chat-1", 100));
      await tx.put(usage("a2", "2026-10-02T11:00:00.000Z", "chat-1", 200));
      await tx.put(usage("b1", "2026-10-01T09:00:00.000Z", "chat-2", 400));
      await tx.put(usage("recent", "2026-11-30T09:00:00.000Z", "chat-1", 50));
      await tx.put(snapshotRow("abc:overview"));
    });
    await old.flush();
    expect(inMain(root, "usage")).toBe(4);
    expect(inMain(root, "project-data-snapshot")).toBe(1);

    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, {
      partitions: VSIX_PARTITIONS, partitionPromotion: PARTITION_PROMOTION_ENABLED, onBackgroundError: (e) => errors.push(e),
    });
    const before = await spendByChat(store);
    await store.flush();
    expect(inMain(root, "usage")).toBe(0);
    expect(inMain(root, "project-data-snapshot")).toBe(0);
    expect(filesOf(root, "usage").length).toBeGreaterThan(0);
    expect(filesOf(root, "project-data-snapshot").length).toBeGreaterThan(0);
    expect(declaredIn(root)).toEqual(["message", "project-data-snapshot", "usage"]);

    expect(await foldRetiredUsage(store, DEVICE, NOW)).toBe(3);
    await store.flush();
    const reopened = createDurableLocalFirstStore(root, { partitions: VSIX_PARTITIONS, partitionPromotion: true });
    expect(await spendByChat(reopened)).toEqual(before); // {chat-1: 350, chat-2: 400} before and after the fold
    expect(errors).toEqual([]);
  });

  it("regression: message rows left in main do not block compaction forever; promotion moves them", async () => {
    const root = await directory();
    const old = createDurableLocalFirstStore(root, { partitions: [MESSAGES], partitionPromotion: false });
    await old.transact(async (tx) => { await tx.put(newLocalRecord({ id: "t1", entityType: "ticket", payload: { title: "t" }, deviceId: DEVICE })); });
    await old.flush();
    // An older window appends message ROWS to main (no stub, no partition): they wait there, folding main would drop them.
    nodeFs.appendFileSync(old.journalFile, Buffer.from(encodeDeltaFrame({ records: [message("m1", 1, 1), message("m2", 1, 2), message("m3", 2, 1)] })));

    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, {
      partitions: [MESSAGES], partitionPromotion: true, compaction: { maxFrames: 1 }, onBackgroundError: (e) => errors.push(e),
    });
    await store.transact(async (tx) => { await tx.put(newLocalRecord({ id: "t2", entityType: "ticket", payload: { title: "t2" }, deviceId: DEVICE })); });
    await store.transact(async (tx) => { await tx.put(newLocalRecord({ id: "t3", entityType: "ticket", payload: { title: "t3" }, deviceId: DEVICE })); });
    await store.flush(); // the queued compaction runs: it is NOT deferred
    expect(errors.filter((e) => String((e as Error)?.message ?? e).includes("compaction deferred"))).toEqual([]);
    expect(inMain(root, "message")).toBe(0);
    const reopened = createDurableLocalFirstStore(root, { partitions: [MESSAGES], partitionPromotion: true });
    const ids = await reopened.read(async (tx) => {
      const found: string[] = [];
      await tx.scan<Msg>("message", (row) => { found.push(row.id); });
      return found.sort();
    });
    expect(ids).toEqual(["m1", "m2", "m3"]);
  });
});

describe("regression: a large promotion does not hold the cross-window lock for its whole move", { timeout: 60_000 }, () => {
  it("regression: another window commits with a short lock timeout while ~6k usage rows are being promoted, and every row ends up in a partition", async () => {
    const root = await directory();
    const old = createDurableLocalFirstStore(root, { partitions: [MESSAGE_PARTITION], partitionPromotion: false });
    await old.transact(async (tx) => {
      for (let n = 0; n < 6000; n += 1) await tx.put(usage(`u${n}`, "2026-11-30T09:00:00.000Z", `chat-${n % 60}`, 1));
    });
    await old.flush();
    expect(inMain(root, "usage")).toBe(6000);

    const promoting = createDurableLocalFirstStore(root, { partitions: VSIX_PARTITIONS, partitionPromotion: true });
    const opened = promoting.read(async () => undefined); // the open runs the promotion, batch by batch
    await new Promise((resolve) => setTimeout(resolve, 25));
    const other = createDurableLocalFirstStore(root, { partitions: VSIX_PARTITIONS, partitionPromotion: true, lock: { busyTimeoutMs: 15_000 } });
    await other.transact(async (tx) => { await tx.put(newLocalRecord({ id: "t-other", entityType: "ticket", payload: { title: "t" }, deviceId: DEVICE })); });
    await opened;
    await promoting.flush();
    expect(inMain(root, "usage")).toBe(0);
    expect(filesOf(root, "usage").length).toBe(60);
  });
});

describe("change-set partition (EXPAND only)", { timeout: 30_000 }, () => {
  const changeSet = (id: string, runId: string): LocalRecord =>
    newLocalRecord({ id, entityType: "change-set", payload: { runId, repository: "r", files: [] }, deviceId: DEVICE });
  const knownStore = (root: string): DurableLocalFirstStore =>
    createDurableLocalFirstStore(root, { partitions: VSIX_KNOWN_PARTITIONS, activePartitions: (declared) => activePartitions(declared), partitionPromotion: true });

  it("is known to the store but never active until a journal declares it (THE NEXT PUSH flips it)", () => {
    expect(EXPAND_ONLY_PARTITIONS).toEqual([CHANGE_SET_PARTITION]);
    expect(VSIX_PARTITIONS).not.toContain(CHANGE_SET_PARTITION);
    expect(activePartitions([])).not.toContain(CHANGE_SET_PARTITION);
    expect(activePartitions(["change-set"])).toContain(CHANGE_SET_PARTITION);
    expect(activePartitions(["change-set"], false)).toContain(CHANGE_SET_PARTITION);
  });

  it("a fresh journal does not declare change-set, and its rows stay ordinary rows in main", async () => {
    const root = await directory();
    const store = knownStore(root);
    await store.transact(async (tx) => { await tx.put(changeSet("c1", "run-1")); });
    await store.flush();
    expect(declaredIn(root)).not.toContain("change-set");
    expect(inMain(root, "change-set")).toBe(1);
    expect(filesOf(root, "change-set")).toEqual([]);
  });

  it("a journal that declares change-set is read and routed: new rows go to the run's partition", async () => {
    const root = await directory();
    const declaring = createDurableLocalFirstStore(root, { partitions: [CHANGE_SET_PARTITION, USAGE_PARTITION, PROJECT_DATA_PARTITION], partitionPromotion: true });
    await declaring.transact(async (tx) => { await tx.put(changeSet("c1", "run-1")); });
    await declaring.flush();
    expect(declaredIn(root)).toContain("change-set");

    const store = knownStore(root);
    await store.transact(async (tx) => { await tx.put(changeSet("c2", "run-2")); });
    await store.flush();
    expect(inMain(root, "change-set")).toBe(0);
    expect(filesOf(root, "change-set").length).toBe(2);
    const runs = await knownStore(root).read(async (tx) => {
      const found: string[] = [];
      await tx.scan<{ runId: string }>("change-set", (row) => { found.push(row.payload.runId); });
      return found.sort();
    });
    expect(runs).toEqual(["run-1", "run-2"]);
  });
});
