import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pruneSnapshots } from "./heapSnapshots";

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "prune-ext-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

async function seed(name: string, secs: number): Promise<void> {
  await writeFile(join(dir, name), "x");
  await utimes(join(dir, name), new Date(secs * 1000), new Date(secs * 1000));
}

describe("pruneSnapshots extension argument", () => {
  it("regression: prunes only files of the given extension and prefix, leaving heap snapshots alone", async () => {
    await seed("stall-1.cpuprofile", 1);
    await seed("stall-2.cpuprofile", 2);
    await seed("stall-3.cpuprofile", 3);
    await seed("stall-0.heapsnapshot", 0);
    await seed("other-0.cpuprofile", 0);
    const removed = await pruneSnapshots(dir, 2, vi.fn(), "stall-", ".cpuprofile");
    expect(removed).toEqual([join(dir, "stall-1.cpuprofile")]);
    expect((await readdir(dir)).sort()).toEqual(["other-0.cpuprofile", "stall-0.heapsnapshot", "stall-2.cpuprofile", "stall-3.cpuprofile"]);
  });

  it("the default extension is still `.heapsnapshot`: cpu profiles are not touched", async () => {
    await seed("a.heapsnapshot", 1);
    await seed("b.heapsnapshot", 2);
    await seed("c.cpuprofile", 0);
    expect(await pruneSnapshots(dir, 1, vi.fn())).toEqual([join(dir, "a.heapsnapshot")]);
    expect((await readdir(dir)).sort()).toEqual(["b.heapsnapshot", "c.cpuprofile"]);
  });
});
