/**
 * Counts of the synchronous file-system calls the tenant store makes, for its budget and growth
 * tests: `vi.mock("node:fs", async (original) => (await import("./fsCalls.testUtil.js")).countedFs(await original()))`.
 * It imports nothing at run time, so a mock factory can load it.
 */
import type * as NodeFs from "node:fs";

/** The calls since {@link resetSyncCalls}: folder scans, path checks, whole-file reads. */
export const syncCalls = { readdir: 0, lstat: 0, open: 0 };

export function resetSyncCalls(): void {
  syncCalls.readdir = syncCalls.lstat = syncCalls.open = 0;
}

function counted<T>(key: keyof typeof syncCalls, call: T): T {
  return ((...args: unknown[]) => {
    syncCalls[key] += 1;
    return (call as (...a: unknown[]) => unknown)(...args);
  }) as T;
}

/** `fs` with its three sync reads counted. */
export function countedFs(fs: typeof NodeFs): typeof NodeFs {
  return { ...fs, readdirSync: counted("readdir", fs.readdirSync), lstatSync: counted("lstat", fs.lstatSync), readFileSync: counted("open", fs.readFileSync) };
}
