import fs from "node:fs";
import os from "node:os";
import type { FileHandle } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import { fsyncDirectory } from "./localFirstAtomicFile";

afterEach(() => { vi.restoreAllMocks(); });

it.each(["EACCES", "EPERM"])("regression: %s on directory open is propagated on Linux and allowed on Windows", async code => {
  const error = Object.assign(new Error(code), { code });
  vi.spyOn(fs.promises, "open").mockRejectedValue(error);
  const platform = vi.spyOn(os, "platform").mockReturnValue("linux");
  await expect(fsyncDirectory("dir")).rejects.toBe(error);
  platform.mockReturnValue("win32");
  await expect(fsyncDirectory("dir")).resolves.toBeUndefined();
});

it.each(["linux", "win32"] as const)("regression: an open directory's sync and close errors propagate on %s", async platform => {
  vi.spyOn(os, "platform").mockReturnValue(platform);
  const syncError = Object.assign(new Error("sync denied"), { code: "EIO" });
  const closeError = Object.assign(new Error("close denied"), { code: "EACCES" });
  const close = vi.fn(async () => undefined);
  const sync = vi.fn(async (): Promise<void> => { throw syncError; });
  vi.spyOn(fs.promises, "open").mockResolvedValue({ sync, close } as unknown as FileHandle);
  await expect(fsyncDirectory("dir")).rejects.toBe(syncError);
  expect(close).toHaveBeenCalledOnce();
  close.mockRejectedValueOnce(closeError);
  await expect(fsyncDirectory("dir")).rejects.toMatchObject({ errors: [syncError, closeError] });
  sync.mockResolvedValueOnce(undefined);
  close.mockRejectedValueOnce(closeError);
  await expect(fsyncDirectory("dir")).rejects.toBe(closeError);
});

it("accepts EPERM flushing a Windows directory only, still checking close", async () => {
  const platform = vi.spyOn(os, "platform").mockReturnValue("win32");
  const error = Object.assign(new Error("fsync"), { code: "EPERM" });
  const close = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(fs.promises, "open").mockResolvedValue({ sync: vi.fn().mockRejectedValue(error), close } as unknown as FileHandle);
  await expect(fsyncDirectory("dir")).resolves.toBeUndefined();
  expect(close).toHaveBeenCalledOnce();
  close.mockRejectedValueOnce(new Error("close"));
  await expect(fsyncDirectory("dir")).rejects.toBeInstanceOf(AggregateError);
  platform.mockReturnValue("linux");
  await expect(fsyncDirectory("dir")).rejects.toBe(error);
});
