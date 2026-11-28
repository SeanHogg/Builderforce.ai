/** The disk behind target detection: node's own fs (a reviewed root is a real folder, and the recorder writes under it). */

import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { MergeFs } from "./mergeRecording";
import type { TraceTargetsFs } from "./traceTargets";

/** A path that is not there (or not a folder): normal for detection. Anything else (access, I/O) is a real failure and is thrown. */
const isMissing = (error: unknown): boolean => {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
};

export const nodeTraceFs: TraceTargetsFs = {
  async readDir(path) {
    try {
      return (await readdir(path, { withFileTypes: true })).map((e) => ({ name: e.name, dir: e.isDirectory() }));
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
  },
  async readText(path) {
    try {
      return await readFile(path, "utf8");
    } catch (error) {
      if (isMissing(error) || (error as NodeJS.ErrnoException | undefined)?.code === "EISDIR") return null;
      throw error;
    }
  },
};

/** The disk behind the recording's files: node's own fs. A folder that is not there is empty; anything else (access, I/O) is thrown. */
export const nodeMergeFs: MergeFs = {
  readDir: nodeTraceFs.readDir,
  readText: nodeTraceFs.readText,
  async writeText(path, text) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text, "utf8");
  },
  remove: (path) => rm(path, { recursive: true, force: true }),
};
