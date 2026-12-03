import { mkdtemp, mkdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeapCost } from "./heapCost";
import { heapFolder, installNearLimitSnapshot, newestSnapshot, nodeSnapshotFolder, snapshotFolders, writeSnapshot } from "./heapSnapshots";
import { hostHeapLine } from "./hostHeapLine";

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "heap-snap-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const proc = (over: { cwd?: string; env?: NodeJS.ProcessEnv; execArgv?: string[] } = {}) => ({ cwd: () => over.cwd ?? "/work", env: over.env ?? {}, execArgv: over.execArgv ?? [] });

describe("the folder Node writes a near-limit snapshot to", () => {
  it("is the working directory unless a diagnostic dir was given", () => {
    expect(nodeSnapshotFolder(proc())).toBe("/work");
    expect(nodeSnapshotFolder(proc({ execArgv: ["--diagnostic-dir", "diag"] }))).toBe(resolve("/work", "diag"));
    expect(nodeSnapshotFolder(proc({ execArgv: ["--diagnostic-dir=/var/diag"] }))).toBe(resolve("/var/diag"));
    expect(nodeSnapshotFolder(proc({ env: { NODE_OPTIONS: "--max-old-space-size=4096 --diagnostic-dir=/opt/d" } }))).toBe(resolve("/opt/d"));
  });

  it("is searched together with the extension's own heap folder", () => {
    expect(snapshotFolders("/storage", proc())).toEqual([heapFolder("/storage"), "/work"]);
    expect(snapshotFolders("/storage", proc({ cwd: heapFolder("/storage") }))).toEqual([heapFolder("/storage")]);
  });
});

describe("installNearLimitSnapshot", () => {
  it("asks V8 for ONE snapshot near the limit", () => {
    const set = vi.fn();
    expect(installNearLimitSnapshot({ setHeapSnapshotNearHeapLimit: set })).toBe(true);
    expect(set).toHaveBeenCalledWith(1);
  });

  it("is false (never a throw) on a runtime that cannot", () => {
    expect(installNearLimitSnapshot({ setHeapSnapshotNearHeapLimit: () => { throw new Error("unsupported"); } })).toBe(false);
  });
});

describe("snapshots on disk", () => {
  it("writeSnapshot creates the folder and names the file by time", async () => {
    const writeHeapSnapshot = vi.fn((file: string) => file);
    const path = await writeSnapshot(join(dir, "heap"), () => new Date("2026-12-02T21:01:46.123Z"), { writeHeapSnapshot });
    expect(path).toBe(join(dir, "heap", "host-2026-12-02T21-01-46-123Z.heapsnapshot"));
    expect(writeHeapSnapshot).toHaveBeenCalledWith(path);
  });

  it("newestSnapshot picks the most recently modified .heapsnapshot across folders, and none when there is none", async () => {
    const a = join(dir, "a");
    const b = join(dir, "b");
    await mkdir(a);
    await mkdir(b);
    await writeFile(join(a, "old.heapsnapshot"), "x");
    await writeFile(join(b, "new.heapsnapshot"), "x");
    await writeFile(join(b, "ignored.txt"), "x");
    await utimes(join(a, "old.heapsnapshot"), new Date(1_000_000), new Date(1_000_000));
    await utimes(join(b, "new.heapsnapshot"), new Date(2_000_000), new Date(2_000_000));
    await utimes(join(b, "ignored.txt"), new Date(3_000_000), new Date(3_000_000));
    expect(await newestSnapshot([a, b, join(dir, "missing")])).toBe(join(b, "new.heapsnapshot"));
    expect(await newestSnapshot([join(dir, "missing")])).toBeUndefined();
  });
});

describe("hostHeapLine (Copy diagnostics)", () => {
  const MB = 1048576;
  const cost = (op: string, delta: number): HeapCost => ({ op, heapUsed: 900 * MB, delta, lagMax: 40, ms: 5 });

  it("names used, limit, the largest costs and the newest snapshot", async () => {
    const line = await hostHeapLine("/storage", {
      stats: () => ({ used_heap_size: 812.3 * MB, heap_size_limit: 4396 * MB }),
      largest: () => [cost("review.run", 600 * MB), cost("factIndex.restore", 120 * MB)],
      newest: async () => "/storage/heap/host-1.heapsnapshot",
    });
    expect(line).toBe(
      "heap used=812.3MB limit=4396.0MB · largest: review.run heapUsed=900.0MB delta=+600.0MB lagMax=40ms; factIndex.restore heapUsed=900.0MB delta=+120.0MB lagMax=40ms · snapshot=/storage/heap/host-1.heapsnapshot",
    );
  });

  it("says none when nothing was measured and no snapshot exists", async () => {
    const line = await hostHeapLine("/storage", { stats: () => ({ used_heap_size: MB, heap_size_limit: 2 * MB }), largest: () => [], newest: async () => undefined });
    expect(line).toBe("heap used=1.0MB limit=2.0MB · largest: none yet · snapshot=none");
  });
});
