import nodeFs from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newLocalRecord } from "@builderforce/local-first";
import { createDurableLocalFirstStore, type DurableLocalFirstStoreOptions } from "./durableLocalFirstStore";
import { PointerTracker } from "./localFirstPartitionCommit";
import { activePartitions, VSIX_KNOWN_PARTITIONS } from "./localFirstPartitionRegistry";

const directories: string[] = [];

async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-durable-after-append-"));
  directories.push(created);
  return created;
}

const ticket = (id: string) => newLocalRecord({ id, entityType: "ticket", payload: { title: id }, deviceId: "device-1" });

const idsOf = async (store: ReturnType<typeof createDurableLocalFirstStore>): Promise<string[]> =>
  store.read(async (tx) => (await tx.list("ticket")).map((row) => row.id).sort());

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("a transaction that fails after its frame landed", { timeout: 30_000 }, () => {
  it("regression: a throwing onStageTiming observer never fails a commit: the write resolves, is durable, and the fault is reported", async () => {
    const root = await directory();
    const errors: unknown[] = [];
    const fault = new Error("observer boom");
    let armed = false;
    const store = createDurableLocalFirstStore(root, {
      onBackgroundError: (error) => errors.push(error),
      onStageTiming: (timing) => { if (armed && timing.stage === "commit.total") throw fault; },
    });
    await store.transact(async (tx) => { await tx.put(ticket("warm")); });
    armed = true;

    await expect(store.transact(async (tx) => { await tx.put(ticket("observed")); })).resolves.toBeUndefined();

    expect(errors).toContain(fault);
    expect(await idsOf(createDurableLocalFirstStore(root))).toEqual(["observed", "warm"]);
  });

  it("regression: a commit that throws AFTER its frame was appended is taken back: rejected, not in memory, not on disk, and the store keeps working", async () => {
    const root = await directory();
    const errors: unknown[] = [];
    const options: DurableLocalFirstStoreOptions = {
      partitions: VSIX_KNOWN_PARTITIONS,
      activePartitions: (declared) => activePartitions(declared),
      onBackgroundError: (error) => errors.push(error),
    };
    const store = createDurableLocalFirstStore(root, options);
    await store.transact(async (tx) => { await tx.put(ticket("warm")); });

    // Publishing the commit fails after the main frame was appended (the partition pointers' bookkeeping throws).
    const injected = new Error("injected after append");
    vi.spyOn(PointerTracker.prototype, "apply").mockImplementationOnce(() => { throw injected; });
    await expect(store.transact(async (tx) => { await tx.put(ticket("lost")); })).rejects.toBe(injected);

    expect(await idsOf(store)).toEqual(["warm"]);
    // The next commit's fsync must not carry the failed frame into the journal (before: a cold open showed "lost").
    await store.transact(async (tx) => { await tx.put(ticket("after")); });
    expect(await idsOf(store)).toEqual(["after", "warm"]);
    expect(await idsOf(createDurableLocalFirstStore(root, options))).toEqual(["after", "warm"]);
    expect(errors).toEqual([]);
  });
  it("regression: a cleanup fault after fsync leaves a durable transaction successful", async () => {
    const root = await directory();
    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, { onBackgroundError: (error) => errors.push(error) });
    await store.transact(tx => tx.put(ticket("warm")));
    const realOpen = nodeFs.promises.open.bind(nodeFs.promises);
    const closeError = new Error("injected close failure after sync");
    vi.spyOn(nodeFs.promises, "open").mockImplementation((async (path: nodeFs.PathLike, ...args: unknown[]) => {
      const handle = await (realOpen as (...args: unknown[]) => Promise<FileHandle>)(path, ...args);
      if (String(path) === store.journalFile && args[0] === "r+") {
        const close = handle.close.bind(handle);
        handle.close = async () => { await close(); throw closeError; };
      }
      return handle;
    }) as typeof nodeFs.promises.open);
    await store.transact(tx => tx.put(ticket("durable")));
    expect(errors).toContain(closeError);
    expect(await idsOf(createDurableLocalFirstStore(root))).toEqual(["durable", "warm"]);
  });

  it("regression: a reader catches up when rollback and replacement reuse its exact byte offset", async () => {
    const root = await directory();
    const writer = createDurableLocalFirstStore(root);
    const reader = createDurableLocalFirstStore(root);
    await writer.transact(tx => tx.put(ticket("warm")));
    await idsOf(reader);
    const realOpen = nodeFs.promises.open.bind(nodeFs.promises);
    let enter!: () => void;
    let resume!: () => void;
    const barrier = new Promise<void>(resolve => { enter = resolve; });
    const release = new Promise<void>(resolve => { resume = resolve; });
    let failOnce = true;
    vi.spyOn(nodeFs.promises, "open").mockImplementation((async (path: nodeFs.PathLike, ...args: unknown[]) => {
      const handle = await (realOpen as (...args: unknown[]) => Promise<FileHandle>)(path, ...args);
      if (failOnce && String(path) === writer.journalFile && args[0] === "r+") {
        failOnce = false;
        handle.sync = async () => { enter(); await release; throw new Error("fsync failed"); };
      }
      return handle;
    }) as typeof nodeFs.promises.open);
    const row = ticket("old1");
    const failed = expect(writer.transact(tx => tx.put(row))).rejects.toThrow("fsync failed");
    await barrier;
    let observedSize: number;
    try {
      expect(await idsOf(reader)).toContain("old1");
      observedSize = (await nodeFs.promises.stat(writer.journalFile)).size;
    } finally {
      resume();
      await failed;
    }
    await writer.transact(tx => tx.put({ ...row, id: "new1" }));
    expect((await nodeFs.promises.stat(writer.journalFile)).size).toBe(observedSize);
    expect(await idsOf(reader)).toEqual(["new1", "warm"]);
  });

  it("regression: double storage failure is indeterminate and requires reconciling the journal before retry", async () => {
    const root = await directory();
    const report = vi.fn();
    const store = createDurableLocalFirstStore(root, { onBackgroundError: report });
    await store.transact(tx => tx.put(ticket("warm")));
    const realOpen = nodeFs.promises.open.bind(nodeFs.promises);
    vi.spyOn(nodeFs.promises, "open").mockImplementation((async (path: nodeFs.PathLike, ...args: unknown[]) => {
      const handle = await (realOpen as (...args: unknown[]) => Promise<FileHandle>)(path, ...args);
      if (String(path) === store.journalFile && args[0] === "r+") {
        handle.sync = async () => { throw new Error("EIO fsync"); };
      } else if (String(path).startsWith(store.journalFile + ".") && args[0] === "r+") {
        handle.truncate = async () => { throw new Error("EIO truncate"); };
      }
      return handle;
    }) as typeof nodeFs.promises.open);
    await expect(store.transact(tx => tx.put(ticket("uncertain")))).rejects.toMatchObject({
      code: "local_first_commit_indeterminate", journalFile: store.journalFile,
      errors: [expect.objectContaining({ message: "EIO fsync" }), expect.objectContaining({ message: "EIO truncate" })],
    });
    expect(report).toHaveBeenCalled();
    vi.restoreAllMocks();
    await expect(store.transact(tx => tx.put(ticket("blocked")))).rejects.toThrow("rollback failed");
    await expect(store.flush()).rejects.toThrow("rollback failed");
    await expect(idsOf(store)).rejects.toMatchObject({ code: "local_first_commit_indeterminate" });
    // In this injected failure the complete frame remained readable. A fresh window can reconcile that outcome.
    expect(await idsOf(createDurableLocalFirstStore(root))).toEqual(["uncertain", "warm"]);
  });
});
