import fs from "node:fs";
import { serializeByKey } from "../agents/skills/serialize.js";
import { type FileLockOptions, resolveNormalizedFilePath, withFileLock } from "./file-lock.js";
import { writeJsonFileAtomically } from "./json-store.js";

const JSON_STORE_LOCK_OPTIONS: FileLockOptions = {
  retries: {
    retries: 10,
    factor: 2,
    minTimeout: 100,
    maxTimeout: 10_000,
    randomize: true,
  },
  stale: 30_000,
};

/**
 * Runs `fn` while holding the lock of a JSON store file, first creating the file from `fallback` when it is missing.
 *
 * The file lock is re-entrant within a process, so it only keeps other processes out; calls of this process
 * for the same file wait for each other here. `fn` must not call this again for the same file: it would wait forever.
 */
export async function withLockedJsonFile<T>(
  filePath: string,
  fallback: unknown,
  fn: () => Promise<T>,
): Promise<T> {
  const key = `jsonFile:${await resolveNormalizedFilePath(filePath)}`;
  return await serializeByKey(key, async () => {
    try {
      await fs.promises.access(filePath);
    } catch {
      await writeJsonFileAtomically(filePath, fallback);
    }
    return await withFileLock(filePath, JSON_STORE_LOCK_OPTIONS, fn);
  });
}
