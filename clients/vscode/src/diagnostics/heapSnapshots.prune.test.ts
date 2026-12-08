import { writeFileSync } from "node:fs";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pruneSnapshots, SNAPSHOTS_KEPT, writeSnapshot } from "./heapSnapshots";

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "heap-prune-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

async function seed(name: string, secs: number): Promise<void> {
  await writeFile(join(dir, name), "x");
  await utimes(join(dir, name), new Date(secs * 1000), new Date(secs * 1000));
}

describe("pruneSnapshots", () => {
  it("keeps the newest files and deletes the oldest, leaving other files alone", async () => {
    await seed("a.heapsnapshot", 1);
    await seed("b.heapsnapshot", 2);
    await seed("c.heapsnapshot", 3);
    await seed("d.heapsnapshot", 4);
    await seed("note.txt", 0);
    const removed = await pruneSnapshots(dir, 3, vi.fn());
    expect(removed).toEqual([join(dir, "a.heapsnapshot")]);
    expect((await readdir(dir)).sort()).toEqual(["b.heapsnapshot", "c.heapsnapshot", "d.heapsnapshot", "note.txt"]);
  });

  it("regression: pruning the auto- prefix leaves host- files alone", async () => {
    await seed("host-1.heapsnapshot", 1);
    await seed("auto-1.heapsnapshot", 2);
    await seed("auto-2.heapsnapshot", 3);
    const removed = await pruneSnapshots(dir, 1, vi.fn(), "auto-");
    expect(removed).toEqual([join(dir, "auto-1.heapsnapshot")]);
    expect((await readdir(dir)).sort()).toEqual(["auto-2.heapsnapshot", "host-1.heapsnapshot"]);
  });

  it("a folder that does not exist is nothing to prune (no error)", async () => {
    const onError = vi.fn();
    expect(await pruneSnapshots(join(dir, "missing"), 3, onError)).toEqual([]);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("writeSnapshot retention", () => {
  it("regression: writing a fourth snapshot leaves at most three files in the heap folder", async () => {
    for (let i = 1; i <= SNAPSHOTS_KEPT; i += 1) await seed(`host-old-${i}.heapsnapshot`, i);
    const writeHeapSnapshot = vi.fn((file = "") => { writeFileSync(file, "x"); return file; });
    const path = await writeSnapshot(dir, () => new Date("2026-12-02T21:01:46.123Z"), { writeHeapSnapshot });
    const left = (await readdir(dir)).filter((n) => n.endsWith(".heapsnapshot"));
    expect(left).toHaveLength(SNAPSHOTS_KEPT);
    expect(left).toContain("host-2026-12-02T21-01-46-123Z.heapsnapshot");
    expect(left).not.toContain("host-old-1.heapsnapshot");
    expect(path.endsWith("host-2026-12-02T21-01-46-123Z.heapsnapshot")).toBe(true);
  });
});
