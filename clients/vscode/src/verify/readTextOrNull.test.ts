import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readTextOrNull } from "./readTextOrNull";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "bf-read-text-"));
  await writeFile(path.join(dir, "package.json"), "{}");
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

describe("readTextOrNull", () => {
  it("reads a file, and answers null for an absent one without logging", async () => {
    const log = vi.fn();
    const read = readTextOrNull(log);
    expect(await read(path.join(dir, "package.json"))).toBe("{}");
    expect(await read(path.join(dir, "yarn.lock"))).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });

  it("regression: a file that is there but cannot be read is logged, and still reads as null", async () => {
    const log = vi.fn();
    // Reading a directory fails with EISDIR on every platform: present, not readable.
    expect(await readTextOrNull(log)(dir)).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain(dir);
    expect(await readTextOrNull()(dir)).toBeNull();
  });
});
