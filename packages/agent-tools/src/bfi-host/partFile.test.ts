import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { promises as fsp } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { RENAME_RETRY_DELAYS_MS } from "../renameRetry.js";
import { partsOf, renameOverTarget } from "./partFile.js";

/** The store's rename (bounded backoff on a blocked Windows rename) and its part-file listing (reports, never swallows). */

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-partfile-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const errno = (code: string): NodeJS.ErrnoException => Object.assign(new Error(`${code}: rename`), { code });

/** `rename` refused with `code` for the first `times` calls, then it succeeds. */
function renameRefused(code: string, times: number) {
  let calls = 0;
  return vi.spyOn(fsp, "rename").mockImplementation(async () => {
    calls++;
    if (calls <= times) throw errno(code);
  });
}

describe("renameOverTarget's Windows backoff", () => {
  it("regression: a blocked rename on win32 is retried, and lands once the holder lets go", async () => {
    const rename = renameRefused("EBUSY", 2);
    const sleep = vi.fn(async (_ms: number) => undefined);
    const targetIsSame = vi.fn(async () => false);
    await expect(renameOverTarget("a.part", "a", targetIsSame, { platform: "win32", sleep })).resolves.toBeUndefined();
    expect(rename).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((call) => call[0])).toEqual([100, 200]);
    expect(targetIsSame).not.toHaveBeenCalled();
  });

  it("regression: five tries over about a second, THEN targetIsSame decides", async () => {
    const rename = renameRefused("EPERM", Infinity);
    const sleep = vi.fn(async (_ms: number) => undefined);
    const targetIsSame = vi.fn(async () => true);
    await expect(renameOverTarget("a.part", "a", targetIsSame, { platform: "win32", sleep })).resolves.toBeUndefined();
    expect(rename).toHaveBeenCalledTimes(5);
    expect(sleep.mock.calls.map((call) => call[0])).toEqual([...RENAME_RETRY_DELAYS_MS]);
    expect(RENAME_RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0)).toBe(1000);
    expect(targetIsSame).toHaveBeenCalledTimes(1);
  });

  it("the last refusal is rethrown when the target is not the same", async () => {
    renameRefused("EACCES", Infinity);
    await expect(renameOverTarget("a.part", "a", async () => false, { platform: "win32", sleep: async () => undefined })).rejects.toMatchObject({
      code: "EACCES",
    });
  });

  it("another platform does not retry", async () => {
    const rename = renameRefused("EBUSY", Infinity);
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(renameOverTarget("a.part", "a", async () => true, { platform: "linux", sleep })).resolves.toBeUndefined();
    expect(rename).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("a failure that is not a blocked rename is never retried", async () => {
    const rename = renameRefused("ENOSPC", Infinity);
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(renameOverTarget("a.part", "a", async () => true, { platform: "win32", sleep })).rejects.toMatchObject({ code: "ENOSPC" });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe("partsOf", () => {
  it("a folder that does not exist yet has no part files, and nothing is reported", async () => {
    const report = vi.fn();
    expect(await partsOf(path.join(tempDir(), "missing", "model.gguf"), true, report)).toEqual([]);
    expect(report).not.toHaveBeenCalled();
  });

  it("regression: a readdir failure other than ENOENT is reported, and reads as none", async () => {
    vi.spyOn(fsp, "readdir").mockRejectedValue(errno("EACCES"));
    const report = vi.fn();
    expect(await partsOf(path.join(tempDir(), "model.gguf"), true, report)).toEqual([]);
    expect(report).toHaveBeenCalledTimes(1);
    expect(String(report.mock.calls[0]![0])).toContain("EACCES");
  });
});
