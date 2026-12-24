import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { promises as fsp } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { renameWithRetry, sweepOrphanParts } from "./partFile.js";

/** The orphan sweep's legacy switch, and THE shared rename retry's own options (delays, every platform). */

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-sweep-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** pid 2^31-2 is never a live process: a crashed writer's part file. */
const DEAD_PART = "model.gguf.part-2147483646-deadbeef";

describe("sweepOrphanParts", () => {
  it("by default removes the plain legacy <name>.part and a dead writer's pid-owned part", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "model.gguf.part"), "legacy");
    writeFileSync(path.join(dir, DEAD_PART), "orphan");
    await sweepOrphanParts(path.join(dir, "model.gguf"));
    expect(readdirSync(dir)).toEqual([]);
  });

  it("regression: with includeLegacy:false a plain <name>.part survives and a pid-owned orphan is removed", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "model.gguf.part"), "another program's download");
    writeFileSync(path.join(dir, DEAD_PART), "orphan");
    await sweepOrphanParts(path.join(dir, "model.gguf"), { includeLegacy: false });
    expect(readdirSync(dir)).toEqual(["model.gguf.part"]);
  });

  it("never removes a live writer's part, either way", async () => {
    const dir = tempDir();
    const live = `model.gguf.part-${process.pid}-cafe`;
    writeFileSync(path.join(dir, live), "in progress");
    await sweepOrphanParts(path.join(dir, "model.gguf"), { includeLegacy: false });
    await sweepOrphanParts(path.join(dir, "model.gguf"));
    expect(readdirSync(dir)).toEqual([live]);
  });
});

const errno = (code: string): NodeJS.ErrnoException => Object.assign(new Error(`${code}: rename`), { code });

describe("renameWithRetry", () => {
  it("regression: anyPlatform retries a blocked rename off Windows, with the caller's own delays", async () => {
    let calls = 0;
    const rename = vi.spyOn(fsp, "rename").mockImplementation(async () => {
      if (++calls <= 2) throw errno("EBUSY");
    });
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(renameWithRetry("a.part", "a", { platform: "linux", anyPlatform: true, delays: [20, 40, 80, 160], sleep })).resolves.toBeUndefined();
    expect(rename).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((call) => call[0])).toEqual([20, 40]);
  });

  it("gives up after one more try than delays, throwing the last refusal", async () => {
    const rename = vi.spyOn(fsp, "rename").mockRejectedValue(errno("EACCES"));
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(renameWithRetry("a.part", "a", { anyPlatform: true, delays: [1, 2], sleep })).rejects.toMatchObject({ code: "EACCES" });
    expect(rename).toHaveBeenCalledTimes(3);
  });

  it("off Windows without anyPlatform, a blocked rename is not retried", async () => {
    const rename = vi.spyOn(fsp, "rename").mockRejectedValue(errno("EPERM"));
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(renameWithRetry("a.part", "a", { platform: "darwin", sleep })).rejects.toMatchObject({ code: "EPERM" });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
