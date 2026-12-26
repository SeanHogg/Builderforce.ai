import { expect, it, vi } from "vitest";
import { MemoryIndexManager } from "./manager.js";
import type { MemorySyncProgressUpdate } from "./types.js";

it("regression: a reindex joining a running sync gets the latest and subsequent progress", async () => {
  let publish: ((update: MemorySyncProgressUpdate) => void) | undefined;
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  const manager = Object.create(MemoryIndexManager.prototype) as MemoryIndexManager;
  const run = vi.fn(async (options: { progress?: typeof publish }) => {
    publish = options.progress;
    publish?.({ completed: 1, total: 2 });
    await waiting;
    publish?.({ completed: 2, total: 2 });
  });
  Object.assign(manager, { runSync: run });
  const background = manager.sync({ reason: "watch" });
  await Promise.resolve();
  const progress = vi.fn();
  const joined = manager.sync({ reason: "manual", progress });
  release();
  await Promise.all([background, joined]);
  expect(run).toHaveBeenCalledTimes(1);
  expect(progress.mock.calls.map(([update]) => update.completed)).toEqual([1, 2]);
  await manager.sync({ reason: "watch" });
  expect(progress).toHaveBeenCalledTimes(2);
});

it("regression: reentrant progress joins the running sync and a forced reindex follows it", async () => {
  const manager = Object.create(MemoryIndexManager.prototype) as MemoryIndexManager;
  const run = vi.fn(async (options: { progress?: (update: MemorySyncProgressUpdate) => void; force?: boolean }) => {
    options.progress?.({ completed: 1, total: 1 });
  });
  Object.assign(manager, { runSync: run });
  const second = vi.fn();
  let reentrant: Promise<void> | undefined;
  const first = manager.sync({ progress: () => { reentrant = manager.sync({ progress: second }); } });
  const forced = manager.sync({ force: true });
  await Promise.all([first, forced]);
  await reentrant;
  expect(second).toHaveBeenCalledTimes(1);
  expect(run.mock.calls.map(([opts]) => opts.force)).toEqual([undefined, true]);
});
