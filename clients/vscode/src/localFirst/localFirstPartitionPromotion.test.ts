/**
 * Rows of a type newly declared partitioned move out of the main journal (AE-G077). The usage partition is
 * declared HERE over a test index (as `durableLocalFirstStore.partitions.test.ts` does); the project-data
 * partition is the real one (`projectDataSnapshots.ts`).
 */

import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defineRecordIndex,
  defineRecordPartition,
  newLocalRecord,
  partitionIdOf,
  scanJournal,
  type LocalFirstSnapshot,
  type LocalRecord,
  type RecordStub,
} from "@builderforce/local-first";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { PARTITIONS_DIR, V4_JOURNAL_FILE, encodeKeyPart } from "./localFirstPartitionNames";
import { batchesOf, pendingPartitions } from "./localFirstPartitionPromotion";
import { PROJECT_DATA_PARTITION, projectDataHomeOf } from "./projectDataSnapshots";

interface Msg { chatId: number; n: number }
interface Use { clientChatId: string; tokens: number }
interface Snap { value: string }

const BY_CHAT = defineRecordIndex<Msg>("message", "test.promotion.messageByChat", (row) => row.payload.chatId);
const MESSAGES = defineRecordPartition<Msg>({ index: BY_CHAT, homeOf: (row) => row.payload.chatId, ordinalOf: (row) => row.payload.n });
const USAGE_BY_CHAT = defineRecordIndex<Use>("usage", "test.promotion.usageByChat", (row) => row.payload.clientChatId);
const USAGE = defineRecordPartition<Use>({ index: USAGE_BY_CHAT, homeOf: (row) => row.payload.clientChatId });

const directories: string[] = [];
async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-promotion-"));
  directories.push(created);
  return created;
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const stub = (entityType: string, id: string, home: string | number): RecordStub => ({
  id, entityType: entityType as RecordStub["entityType"], home, version: 1, deleted: false, deviceId: "d1", source: "local", destinationKey: "unbound", unbound: true,
});

describe("pendingPartitions and batchesOf", () => {
  const types = new Set(["usage", "project-data-snapshot"]);

  it("a stub is pending only when its type is declared and its partition has no pointer", () => {
    const pointers = { [partitionIdOf("usage", "c2")]: { file: "usage.c2.g.journal", length: 10 } };
    const pending = pendingPartitions({
      stubs: [stub("usage", "u1", "c1"), stub("usage", "u2", "c1"), stub("usage", "u3", "c2"), stub("message", "m1", 1), stub("project-data-snapshot", "s1", "scope")],
      partitionPointers: pointers,
    }, types);
    expect([...pending.keys()].sort()).toEqual([partitionIdOf("project-data-snapshot", "scope"), partitionIdOf("usage", "c1")].sort());
    expect(pending.get(partitionIdOf("usage", "c1"))?.map((s) => s.id)).toEqual(["u1", "u2"]);
  });

  it("nothing is pending for a store without stubs", () => {
    expect(pendingPartitions({}, types).size).toBe(0);
  });

  it("a batch ends on a whole partition once it holds the row limit", () => {
    const pending = new Map<string, RecordStub[]>([
      ["a", [stub("usage", "1", "a"), stub("usage", "2", "a"), stub("usage", "3", "a")]],
      ["b", [stub("usage", "4", "b")]],
      ["c", [stub("usage", "5", "c")]],
    ]);
    expect(batchesOf(pending, 2)).toEqual([["a"], ["b", "c"]]);
    expect(batchesOf(pending, 100)).toEqual([["a", "b", "c"]]);
    expect(batchesOf(new Map(), 2)).toEqual([]);
  });
});

describe("the project-data partition's home", () => {
  it("files a snapshot under its scope key and every run-learning receipt under one home", () => {
    expect(projectDataHomeOf("abc123:tickets")).toBe("abc123");
    expect(projectDataHomeOf(JSON.stringify(["run-learning", "run-1", "policy"]))).toBe("run-learning");
    expect(projectDataHomeOf("no-colon")).toBe("run-learning");
    expect(PROJECT_DATA_PARTITION.homeOf(newLocalRecord({ id: "k1:name", entityType: "project-data-snapshot", payload: {}, deviceId: "d1" }))).toBe("k1");
  });
});

const rowsOfType = (snapshot: LocalFirstSnapshot, type: string): LocalRecord[] => snapshot.records.filter((row) => row.entityType === type);
const sorted = (snapshot: LocalFirstSnapshot) => [...snapshot.records]
  .map((row) => `${row.entityType}/${row.id}/${JSON.stringify(row.payload)}`)
  .sort();
const mainOf = (root: string): LocalFirstSnapshot | undefined => scanJournal(new Uint8Array(nodeFs.readFileSync(nodePath.join(root, V4_JOURNAL_FILE)))).latest;
const partitionFiles = (root: string, type: string): string[] => {
  const dir = nodePath.join(root, PARTITIONS_DIR);
  return nodeFs.existsSync(dir) ? nodeFs.readdirSync(dir).filter((name) => name.startsWith(`${type}.`) && name.endsWith(".journal")).sort() : [];
};

const ALL = [MESSAGES, USAGE, PROJECT_DATA_PARTITION] as const;
const BEFORE = [MESSAGES] as const;
/** These tests exercise the promotion explicitly (`PARTITION_PROMOTION_ENABLED` has been ON since the 2026-12-13 CONTRACT). */
const PROMOTE = { partitionPromotion: true } as const;

async function seedMain(root: string): Promise<LocalFirstSnapshot> {
  const legacy = createDurableLocalFirstStore(root, { partitions: BEFORE });
  await legacy.transact(async (tx) => {
    await tx.put(newLocalRecord({ id: "t1", entityType: "ticket", payload: { title: "keep" }, deviceId: "d1" }));
    await tx.put(newLocalRecord<Msg>({ id: "m1", entityType: "message", payload: { chatId: 1, n: 1 }, deviceId: "d1" }));
    for (let n = 1; n <= 5; n += 1) {
      await tx.put(newLocalRecord<Use>({ id: `u${n}`, entityType: "usage", payload: { clientChatId: n % 2 ? "c1" : "c2", tokens: n * 10 }, deviceId: "d1" }));
    }
    await tx.put(newLocalRecord<Snap>({ id: "scopeA:tickets", entityType: "project-data-snapshot", payload: { value: "A" }, deviceId: "d1" }));
    await tx.put(newLocalRecord<Snap>({ id: "scopeB:tickets", entityType: "project-data-snapshot", payload: { value: "B" }, deviceId: "d1" }));
  });
  await legacy.flush();
  return legacy.export();
}

const readUsage = (store: DurableLocalFirstStore): Promise<string[]> =>
  store.read(async (tx) => {
    const ids: string[] = [];
    await tx.scan<Use>("usage", (row) => { ids.push(`${row.id}:${row.payload.tokens}`); });
    return ids.sort();
  });

describe("rows already in the main journal move into their partitions (AE-G077)", { timeout: 30_000 }, () => {
  it("regression: usage and snapshot rows leave main for partitions, reads are unchanged, also after a crash between the partition write and the main rewrite", async () => {
    const root = await directory();
    const before = await seedMain(root);
    expect(rowsOfType(mainOf(root)!, "usage")).toHaveLength(5);
    expect(rowsOfType(mainOf(root)!, "project-data-snapshot")).toHaveLength(2);

    // CRASH: the partition frames land, the main frame never does (the main append is refused).
    const real = nodeFs.promises.open.bind(nodeFs.promises);
    const refuse = vi.spyOn(nodeFs.promises, "open").mockImplementation(((path: nodeFs.PathLike, ...rest: unknown[]) =>
      String(path).endsWith(V4_JOURNAL_FILE) && typeof rest[0] === "number"
        ? Promise.reject(new Error("disk full"))
        : (real as (...args: unknown[]) => unknown)(path, ...rest)) as never);
    // The move runs behind the read: its failure is reported (onBackgroundError), the read itself still answers.
    const reported: unknown[] = [];
    const crashing = createDurableLocalFirstStore(root, { partitions: ALL, ...PROMOTE, onBackgroundError: (error) => { reported.push(error); } });
    await crashing.read(async () => undefined);
    await crashing.flush();
    expect(reported.some((error) => String(error).includes("disk full"))).toBe(true);
    refuse.mockRestore();
    expect(partitionFiles(root, "usage").length).toBeGreaterThan(0); // the leftover a crash leaves
    expect(rowsOfType(mainOf(root)!, "usage")).toHaveLength(5); // main is exactly as it was
    // A build that does not declare the types reads the same rows: the crash changed nothing visible.
    expect(sorted(await createDurableLocalFirstStore(root, { partitions: BEFORE }).export())).toEqual(sorted(before));

    // The next open redoes the move: the leftover is set aside, the rows land in partitions, main is folded without them.
    const store = createDurableLocalFirstStore(root, { partitions: ALL, ...PROMOTE });
    expect(await readUsage(store)).toEqual(["u1:10", "u2:20", "u3:30", "u4:40", "u5:50"]);
    await store.flush(); // the fold of main queued by the move
    expect(sorted(await store.export())).toEqual(sorted(before));
    const main = mainOf(root)!;
    expect(rowsOfType(main, "usage")).toEqual([]);
    expect(rowsOfType(main, "project-data-snapshot")).toEqual([]);
    expect(rowsOfType(main, "ticket")).toHaveLength(1);
    expect(main.stubs?.filter((s) => s.entityType === "usage")).toHaveLength(5);
    expect(partitionFiles(root, "usage").map((name) => name.split(".")[1]).sort()).toEqual(["c1", "c2"]);
    expect(partitionFiles(root, "project-data-snapshot").map((name) => name.split(".")[1]).sort()).toEqual([encodeKeyPart("scopeA"), encodeKeyPart("scopeB")].sort());

    // A cold open reads only the files and sees the same rows; a third open finds nothing to move (idempotent).
    const cold = createDurableLocalFirstStore(root, { partitions: ALL, ...PROMOTE });
    expect(await readUsage(cold)).toEqual(["u1:10", "u2:20", "u3:30", "u4:40", "u5:50"]);
    expect(sorted(await cold.export())).toEqual(sorted(before));
    const filesAfter = partitionFiles(root, "usage");
    await createDurableLocalFirstStore(root, { partitions: ALL, ...PROMOTE }).read(async () => undefined);
    expect(partitionFiles(root, "usage")).toEqual(filesAfter);
  });

  it("releasing a type's partitions drops its loaded rows and the next read loads them again", async () => {
    const root = await directory();
    await seedMain(root);
    const store = createDurableLocalFirstStore(root, { partitions: ALL, ...PROMOTE });
    await store.flush();
    expect(await readUsage(store)).toHaveLength(5);
    store.releasePartitions?.("usage");
    expect(await readUsage(store)).toEqual(["u1:10", "u2:20", "u3:30", "u4:40", "u5:50"]);
    await store.flush(); // the fold of main the move queued must settle before the directory is removed
  });
});
