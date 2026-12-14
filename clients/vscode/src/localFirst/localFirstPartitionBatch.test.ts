import nodeFs from "node:fs";
import { mkdtemp, rm, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { EMPTY_LOCAL_FIRST_SNAPSHOT, encodeJournalFrame, newLocalRecord } from "@builderforce/local-first";
import { MESSAGE_PARTITION } from "@seanhogg/builderforce-brain-embedded";
import { createDurableLocalFirstStore } from "./durableLocalFirstStore";
import { createNodeJournalIo } from "./localFirstJournalIo";

const directories: string[] = [];
async function directory() {
  const dir = await mkdtemp(nodePath.join(tmpdir(), "bf-partition-barrier-"));
  directories.push(dir);
  return dir;
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true })));
});

/** Observe real file barriers and emulate a directory handle on Windows. */
function observeSync(dir: string, onSync: (path: string) => void) {
  const open = nodeFs.promises.open.bind(nodeFs.promises);
  return vi.spyOn(nodeFs.promises, "open").mockImplementation((async (path: nodeFs.PathLike, ...args: unknown[]) => {
    if (String(path) === dir && args[0] === "r") {
      return { sync: async () => onSync(dir), close: async () => undefined };
    }
    const handle = await (open as (...args: unknown[]) => Promise<FileHandle>)(path, ...args);
    const sync = handle.sync.bind(handle);
    handle.sync = async () => { onSync(String(path)); await sync(); };
    return handle;
  }) as typeof nodeFs.promises.open);
}

it("regression: first main barrier fsyncs the file then its directory, propagates directory I/O errors and retries", async () => {
  const dir = await directory();
  const io = createNodeJournalIo(dir);
  const frame = encodeJournalFrame(EMPTY_LOCAL_FIRST_SNAPSHOT);
  let fail = true;
  const synced: string[] = [];
  observeSync(dir, path => {
    synced.push(path);
    if (path === dir && fail) throw Object.assign(new Error("directory EIO"), { code: "EIO" });
  });
  await io.append(frame, { sync: false });
  expect(synced).toEqual([]);
  await expect(io.sync()).rejects.toThrow("directory EIO");
  expect(synced).toEqual([io.journalFile, dir]);
  fail = false;
  await io.sync();
  await io.append(frame);
  expect(synced).toEqual([io.journalFile, dir, io.journalFile, dir, io.journalFile]);
});

const message = (id: number) => newLocalRecord({
  id: String(id), entityType: "message", deviceId: "d",
  payload: { chatId: 1, message: { id, role: "user", content: String(id) } },
});

it("regression: one file barrier per touched chat ahead of main, and a failed partition barrier publishes no pointers", async () => {
  const dir = await directory();
  const open = () => createDurableLocalFirstStore(dir, { partitions: [MESSAGE_PARTITION] });
  const store = open();
  const put = (id: number) => store.transact(tx => tx.put(message(id)));
  await put(1);
  const synced: string[] = [];
  let fail = false;
  const observe = observeSync(dir, path => {
    if (path.includes("message.1.")) {
      synced.push("chat");
      if (fail) throw new Error("partition EIO");
    } else if (path === store.journalFile) synced.push("main");
  });
  await Promise.all([put(2), put(3), put(4)]);
  expect(synced).toEqual(["chat", "main"]);
  synced.length = 0;
  fail = true;
  const failed = await Promise.allSettled([put(5), put(6)]);
  expect(failed.every(result => result.status === "rejected" && String(result.reason).includes("partition EIO"))).toBe(true);
  expect(synced).toEqual(["chat"]);
  observe.mockRestore();
  await put(7);
  const rows = await open().read(tx => tx.list("message"));
  expect(rows.map(row => row.id).sort()).toEqual(["1", "2", "3", "4", "7"]);
});
