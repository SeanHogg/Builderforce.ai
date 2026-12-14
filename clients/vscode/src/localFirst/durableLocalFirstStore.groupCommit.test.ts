import nodeFs from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newLocalRecord } from "@builderforce/local-first";
import { createDurableLocalFirstStore } from "./durableLocalFirstStore";
import type { JournalStageTiming } from "./localFirstJournalTypes";

const directories: string[] = [];

async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-durable-group-"));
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

// Every commit takes the store lock and fsyncs real files; generous on a slow Windows disk.
describe("group commit over the real journal", { timeout: 30_000 }, () => {
  it("regression: commits that land together share fsyncs (fewer fsyncs than commits), and every one is durable", async () => {
    const root = await directory();
    const timings: JournalStageTiming[] = [];
    const store = createDurableLocalFirstStore(root, { onStageTiming: (timing) => timings.push(timing) });
    await store.transact(async (tx) => { await tx.put(ticket("warm")); }); // the open and the base frame
    timings.length = 0;

    const ids = Array.from({ length: 12 }, (_, index) => `t${index}`);
    await Promise.all(ids.map((id) => store.transact(async (tx) => { await tx.put(ticket(id)); })));

    const fsyncs = timings.filter((timing) => timing.stage === "commit.fsync").length;
    const commits = timings.filter((timing) => timing.stage === "commit.total").length;
    expect(commits).toBe(12);
    expect(fsyncs).toBeGreaterThan(0);
    expect(fsyncs).toBeLessThan(commits);
    // A cold open of the files (another window, the next activation) sees every commit that resolved.
    expect(await idsOf(createDurableLocalFirstStore(root))).toEqual(["warm", ...ids].sort());
  });

  it("regression: dispose (flush) still persists: a burst left in flight is on disk once flush resolves", async () => {
    const root = await directory();
    const store = createDurableLocalFirstStore(root);
    const writes = Array.from({ length: 6 }, (_, index) => store.transact(async (tx) => { await tx.put(ticket(`late-${index}`)); }));
    await store.flush(); // what the extension's deactivate awaits
    await Promise.all(writes);
    expect(await idsOf(createDurableLocalFirstStore(root))).toEqual(Array.from({ length: 6 }, (_, index) => `late-${index}`).sort());
  });

  it("regression: a failed fsync rejects the batch, takes its frames back, and the store keeps working", async () => {
    const root = await directory();
    const errors: unknown[] = [];
    const store = createDurableLocalFirstStore(root, { onBackgroundError: (error) => errors.push(error) });
    await store.transact(async (tx) => { await tx.put(ticket("kept")); });

    const realOpen = nodeFs.promises.open.bind(nodeFs.promises);
    let failNext = true;
    vi.spyOn(nodeFs.promises, "open").mockImplementation((async (path: nodeFs.PathLike, ...rest: unknown[]) => {
      const handle = await (realOpen as (...args: unknown[]) => Promise<FileHandle>)(path, ...rest);
      // The group commit's barrier opens the journal "r+" to fsync it: fail that one fsync.
      if (failNext && String(path) === store.journalFile && rest[0] === "r+") {
        failNext = false;
        handle.sync = async () => { throw new Error("EIO: injected fsync failure"); };
      }
      return handle;
    }) as typeof nodeFs.promises.open);

    const outcomes = await Promise.allSettled([
      store.transact(async (tx) => { await tx.put(ticket("lost-a")); }),
      store.transact(async (tx) => { await tx.put(ticket("lost-b")); }),
    ]);
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["rejected", "rejected"]);
    expect(String((outcomes[0] as PromiseRejectedResult).reason)).toContain("EIO: injected fsync failure");
    // Memory follows the file again: nothing of the failed batch is readable, here or in a cold open.
    expect(await idsOf(store)).toEqual(["kept"]);
    expect(await idsOf(createDurableLocalFirstStore(root))).toEqual(["kept"]);

    await store.transact(async (tx) => { await tx.put(ticket("after")); });
    expect(await idsOf(createDurableLocalFirstStore(root))).toEqual(["after", "kept"]);
    expect(errors).toEqual([]);
  });
});
