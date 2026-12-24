import { describe, expect, it, vi } from "vitest";
import { isRenameBlocked, RENAME_RETRY_DELAYS_MS, retryBlockedRename } from "./renameRetry.js";

/** THE blocked-rename retry policy, pure: the rename is injected, so no file system is touched. */

const errno = (code: string): Error => Object.assign(new Error(`${code}: rename`), { code });

describe("isRenameBlocked", () => {
  it("is true only for the held-open refusals", () => {
    expect(["EPERM", "EBUSY", "EACCES"].map((code) => isRenameBlocked(errno(code)))).toEqual([true, true, true]);
    expect(isRenameBlocked(errno("ENOENT"))).toBe(false);
    expect(isRenameBlocked(new Error("no code"))).toBe(false);
    expect(isRenameBlocked(null)).toBe(false);
    expect(isRenameBlocked(undefined)).toBe(false);
  });
});

describe("retryBlockedRename", () => {
  it("regression: retries an injected rename on win32 by default, after each of the default delays", async () => {
    const rename = vi.fn(async () => {
      throw errno("EBUSY");
    });
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(retryBlockedRename(rename, { platform: "win32", sleep })).rejects.toMatchObject({ code: "EBUSY" });
    expect(rename).toHaveBeenCalledTimes(RENAME_RETRY_DELAYS_MS.length + 1);
    expect(sleep.mock.calls.map((call) => call[0])).toEqual([...RENAME_RETRY_DELAYS_MS]);
  });

  it("regression: retries on any platform with anyPlatform and returns once the rename goes through", async () => {
    let calls = 0;
    const rename = vi.fn(async () => {
      calls += 1;
      if (calls < 3) throw errno("EPERM");
    });
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(retryBlockedRename(rename, { platform: "linux", anyPlatform: true, delays: [20, 40, 80, 160], sleep })).resolves.toBeUndefined();
    expect(rename).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((call) => call[0])).toEqual([20, 40]);
  });

  it("does not retry off win32 without anyPlatform", async () => {
    const rename = vi.fn(async () => {
      throw errno("EACCES");
    });
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(retryBlockedRename(rename, { platform: "darwin", sleep })).rejects.toMatchObject({ code: "EACCES" });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("never retries a refusal that is not a held-open file", async () => {
    const rename = vi.fn(async () => {
      throw errno("ENOSPC");
    });
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(retryBlockedRename(rename, { anyPlatform: true, sleep })).rejects.toMatchObject({ code: "ENOSPC" });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
