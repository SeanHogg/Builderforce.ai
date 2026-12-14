import { mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileInChunks } from "./localFirstFileRead";

const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("readFileInChunks", () => {
  const fileOf = async (bytes: Buffer): Promise<string> => {
    const root = await mkdtemp(nodePath.join(tmpdir(), "bf-file-read-"));
    directories.push(root);
    const path = nodePath.join(root, "journal");
    await writeFile(path, bytes);
    return path;
  };

  it("regression: reads the whole file with ceil(size / chunk) reads into ONE buffer and pauses between chunks", async () => {
    const content = Buffer.from(Array.from({ length: 1000 }, (_, n) => n % 251));
    const handle = await open(await fileOf(content), "r");
    const read = vi.spyOn(handle, "read");
    const concat = vi.spyOn(Buffer, "concat");
    let pauses = 0;
    const result = await readFileInChunks(handle, content.length, async () => { pauses += 1; }, 128);
    await handle.close();
    expect(result.equals(content)).toBe(true);
    expect(read).toHaveBeenCalledTimes(8); // ceil(1000 / 128)
    expect(pauses).toBe(8);
    expect(concat).not.toHaveBeenCalled();
  });

  it("returns what is there when the file shrank since the stat, and an empty buffer for an empty file", async () => {
    const handle = await open(await fileOf(Buffer.from("abcdef")), "r");
    expect((await readFileInChunks(handle, 10, async () => undefined, 4)).toString()).toBe("abcdef");
    await handle.close();
    const empty = await open(await fileOf(Buffer.alloc(0)), "r");
    expect((await readFileInChunks(empty, 0, async () => undefined)).byteLength).toBe(0);
    await empty.close();
  });
});
