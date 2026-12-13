import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryLocalFirstStore, newLocalRecord, scanJournal, type DroppedRow } from "@builderforce/local-first";
import { V4_JOURNAL_FILE } from "./localFirstPartitionNames";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { createCommitStages } from "./localFirstCommitStages";
import { activePartitions, VSIX_KNOWN_PARTITIONS } from "./localFirstPartitionRegistry";
import { dropRetainedRows } from "./localFirstRetentionDrop";
import { VSIX_JOURNAL_RETENTION } from "./localFirstRetentionRules";

const directories: string[] = [];
const directory = async (): Promise<string> => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-retention-"));
  directories.push(root);
  return root;
};
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const OLD = "2020-01-01T00:00:00.000Z";
const RECEIPT = '["run-learning","r1","p"]';
const aged = (entityType: "project-data-snapshot" | "run-outcome", id: string, payload: unknown) =>
  ({ ...newLocalRecord({ id, entityType, payload, deviceId: "d" }), occurredAt: OLD, updatedAt: OLD });

/** The PRODUCTION configuration: every known partition, the registry's selection, promotion on. */
const production = (root: string, extra: Record<string, unknown> = {}): DurableLocalFirstStore =>
  createDurableLocalFirstStore(root, {
    partitions: VSIX_KNOWN_PARTITIONS, activePartitions: (declared) => activePartitions(declared), partitionPromotion: true, ...extra,
  });

const idsOf = async (store: DurableLocalFirstStore, type: string): Promise<string[]> =>
  store.read(async (tx) => {
    const found: string[] = [];
    await tx.scan(type as "run-outcome", (row) => { found.push(row.id); });
    return found.sort();
  });

describe("retention table", () => {
  it("governs run-learning receipts and device-only run-outcome rows only, never usage, change-set or synced run-outcome rows", () => {
    expect(VSIX_JOURNAL_RETENTION.map((rule) => rule.entityType).sort()).toEqual(["project-data-snapshot", "run-outcome"]);
    expect(VSIX_JOURNAL_RETENTION.every((rule) => rule.sync === "device-only")).toBe(true);
    const receipt = VSIX_JOURNAL_RETENTION.find((rule) => rule.entityType === "project-data-snapshot")!;
    expect(receipt.applies?.(aged("project-data-snapshot", RECEIPT, {}))).toBe(true);
    expect(receipt.applies?.(aged("project-data-snapshot", "abc:overview", {}))).toBe(false);
    const outcome = VSIX_JOURNAL_RETENTION.find((rule) => rule.entityType === "run-outcome")!;
    expect(outcome.applies?.(aged("run-outcome", "gate", { kind: "gate" }))).toBe(true);
    expect(outcome.applies?.(aged("run-outcome", "synced", { kind: "run-outcome" }))).toBe(false);
  });
});

describe("compaction applies retention", { timeout: 30_000 }, () => {
  it("regression: the main fold drops an expired device-only run-outcome row, keeps the synced-kind and the fresh ones, and the window matches", async () => {
    const root = await directory();
    const store = production(root, { compaction: { maxFrames: 1 } });
    await store.transact(async (tx) => {
      await tx.put(aged("run-outcome", "gate-old", { kind: "gate" }));
      await tx.put(aged("run-outcome", "synced-old", { kind: "run-outcome" }));
    });
    await store.transact(async (tx) => { await tx.put(newLocalRecord({ id: "gate-new", entityType: "run-outcome", payload: { kind: "gate" }, deviceId: "d" })); });
    await store.flush();
    const expected = ["gate-new", "synced-old"];
    expect(await idsOf(production(root), "run-outcome")).toEqual(expected);
    expect(await idsOf(store, "run-outcome")).toEqual(expected);
  });

  it("regression: reopening a store that holds expired rows folds at the open, with NO commit", async () => {
    const root = await directory();
    const first = production(root);
    await first.transact(async (tx) => { await tx.put(aged("run-outcome", "gate-old", { kind: "gate" })); });
    await first.flush();
    const mainIds = (): string[] =>
      (scanJournal(new Uint8Array(nodeFs.readFileSync(nodePath.join(root, V4_JOURNAL_FILE)))).latest?.records ?? []).map((row) => row.id);
    expect(mainIds()).toContain("gate-old");
    const reopened = production(root);
    await reopened.read(async () => undefined); // the open only: no write
    await reopened.flush(); // waits for the fold the open queued
    expect(mainIds()).not.toContain("gate-old");
    expect(await idsOf(reopened, "run-outcome")).toEqual([]);
  });

  it("regression: the PARTITION fold drops an expired run-learning receipt (the production config keeps them in a partition), keeps a named snapshot", async () => {
    const root = await directory();
    const store = production(root, { partitionCompaction: { maxFrames: 1 } });
    await store.transact(async (tx) => {
      await tx.put(aged("project-data-snapshot", RECEIPT, { runId: "r1" }));
      await tx.put(aged("project-data-snapshot", "abc:overview", { facts: 1 })); // another partition (scope abc)
    });
    await store.transact(async (tx) => { await tx.put(aged("project-data-snapshot", '["run-learning","r2","p"]', { runId: "r2" })); });
    await store.flush();
    const reopened = production(root);
    expect(await idsOf(reopened, "project-data-snapshot")).toEqual(["abc:overview"]);
    expect(await idsOf(store, "project-data-snapshot")).toEqual(["abc:overview"]);
  });
});

describe("regression: a row another window updated is never lost to the fold's judgement", () => {
  const judged = (version: number, updatedAt: string): DroppedRow => ({ entityType: "run-outcome", id: "r", version, updatedAt });

  it("regression: the host deletes its copy only while it is still the version judged", async () => {
    const memory = createMemoryLocalFirstStore();
    await memory.transact(async (tx) => { await tx.put(aged("run-outcome", "r", { kind: "gate" })); });
    const v1 = await memory.read((tx) => tx.get("run-outcome", "r"));
    // Another window's update arrives (as a tailed delta) between the judgement and the publish: version 2.
    memory.applyDelta({ records: [{ ...v1!, version: v1!.version + 1, updatedAt: "2026-12-13T00:00:00.000Z" }] });
    await dropRetainedRows(memory, [judged(v1!.version, v1!.updatedAt)]);
    expect((await memory.read((tx) => tx.get("run-outcome", "r")))?.version).toBe(v1!.version + 1);
    // An unchanged row IS dropped.
    await dropRetainedRows(memory, [judged(v1!.version + 1, "2026-12-13T00:00:00.000Z")]);
    expect(await memory.read((tx) => tx.get("run-outcome", "r"))).toBeUndefined();
  });
});

describe("commit stage breakdown", () => {
  it("collects stages of the current commit only and renders them in order", () => {
    const seen: string[] = [];
    const stages = createCommitStages((timing) => seen.push(timing.stage));
    stages.sink({ stage: "old", ms: 1 });
    stages.begin();
    stages.sink({ stage: "commit.lock", ms: 3 });
    stages.sink({ stage: "commit.reload", ms: 900, detail: "another window compacted" });
    expect(stages.summary()).toBe("commit.lock 3ms, commit.reload 900ms (another window compacted)");
    expect(seen).toEqual(["old", "commit.lock", "commit.reload"]);
  });

  it("regression: a slow commit's report carries the stage breakdown", async () => {
    const root = await directory();
    const reports: string[] = [];
    const store = createDurableLocalFirstStore(root, { onSlowCommit: (_ms, _bytes, stages) => reports.push(stages) });
    await store.transact(async (tx) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.put(newLocalRecord({ id: "slow", entityType: "ticket", payload: { title: "slow" }, deviceId: "d" }));
    });
    expect(reports).toHaveLength(1);
    for (const stage of ["commit.lock", "commit.refresh", "commit.serialize", "commit.write", "commit.fsync"]) {
      expect(reports[0]).toContain(stage);
    }
  });

  it("regression: a commit that reloads because another window compacted reports commit.reload and the load stages", async () => {
    const root = await directory();
    const reports: string[] = [];
    const one = createDurableLocalFirstStore(root, { onSlowCommit: (_ms, _bytes, stages) => reports.push(stages) });
    const two = createDurableLocalFirstStore(root, { compaction: { maxFrames: 1 } });
    const put = (store: DurableLocalFirstStore, id: string) =>
      store.transact(async (tx) => { await tx.put(newLocalRecord({ id, entityType: "ticket", payload: { title: id }, deviceId: "d" })); });
    await put(one, "a");
    await put(two, "b");
    await put(two, "c"); // the frame after the base trips window two's compaction
    await two.flush();
    // Window one's next commit finds a replaced journal: it reloads. A slow one reports where the time went.
    await one.transact(async (tx) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.put(newLocalRecord({ id: "d", entityType: "ticket", payload: { title: "d" }, deviceId: "d" }));
    });
    expect(reports.at(-1)).toContain("commit.reload");
    expect(reports.at(-1)).toContain("import.load");
  });
});
