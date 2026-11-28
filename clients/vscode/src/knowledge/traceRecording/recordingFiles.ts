/**
 * The files around one recording, over {@link MergeFs}: before a run the trace folder gets its privacy `.gitignore` and the
 * parts a DEAD run left are merged (or deleted); when the run ends its parts become the one recording file and the oldest
 * recordings are pruned.
 *
 * A parts folder is never taken from a live run: another window's, or one this window has started but not adopted yet. Each
 * folder carries an owner file (the extension host's pid), and only a folder whose owner is gone (no such process, or no owner
 * written) AND whose newest file is older than {@link STALE_AFTER_MS} is recovered.
 */

import { join } from "node:path";
import { mergeRecording, pruneRecordings, PARTS_DIR, stalePrefixes, tracesDirOf, TRACE_IGNORE_FILE, TRACE_IGNORE_TEXT, type MergeFs, type MergeResult } from "./mergeRecording";

export interface RecordingFiles {
  /** Before a recording: the trace folder is ignored by version control, and parts left behind by a dead run are recovered. */
  prepare(rootPath: string): Promise<void>;
  /** Marks the run's parts folder as this process's, so no other window's `prepare` takes it. */
  claim(rootPath: string, runId: string): Promise<void>;
  /** After a recording (any exit): its parts are merged into one run file and the oldest recordings are pruned. */
  finish(rootPath: string, runId: string): Promise<MergeResult>;
}

/** The owner file of a parts folder (not `.jsonl`, so it is never read as a part). */
export const OWNER_FILE = ".owner";
/** A parts folder whose newest file is younger than this is never recovered, whoever owns it. */
export const STALE_AFTER_MS = 2 * 60_000;

/** What recovery needs to know about the machine. */
export interface Liveness {
  /** This process's id (written as the owner). */
  pid: number;
  /** True when a process with this id exists (`process.kill(pid, 0)` does not throw ESRCH). */
  alive(pid: number): boolean;
  /** The newest modification time (ms) of the files in a folder; null when there are none. */
  newestMs(dir: string): Promise<number | null>;
  now(): number;
}

const ownerPid = async (fs: MergeFs, dir: string): Promise<number | null> => {
  const text = await fs.readText(join(dir, OWNER_FILE));
  if (text === null) return null;
  try {
    const pid = (JSON.parse(text) as { pid?: unknown }).pid;
    return typeof pid === "number" && Number.isInteger(pid) ? pid : null;
  } catch {
    return null;
  }
};

/** `report`: where a failure to recover one stale folder goes (the log); the others and the new recording go on. */
export function recordingFiles(fs: MergeFs, report: (what: string, error: unknown) => void, live: Liveness): RecordingFiles {
  const recoverable = async (partsDir: string): Promise<boolean> => {
    const pid = await ownerPid(fs, partsDir);
    if (pid !== null && live.alive(pid)) return false;
    const newest = await live.newestMs(partsDir);
    return newest === null || live.now() - newest > STALE_AFTER_MS;
  };
  return {
    async prepare(rootPath) {
      const dir = tracesDirOf(rootPath);
      await fs.writeText(join(dir, TRACE_IGNORE_FILE), TRACE_IGNORE_TEXT);
      for (const prefix of await stalePrefixes(fs, dir)) {
        try {
          if (await recoverable(join(dir, PARTS_DIR, prefix))) await mergeRecording(fs, dir, prefix);
        } catch (error) {
          report(`record traces: recovering ${prefix}`, error);
        }
      }
    },
    async claim(rootPath, runId) {
      await fs.writeText(join(tracesDirOf(rootPath), PARTS_DIR, runId, OWNER_FILE), JSON.stringify({ pid: live.pid }));
    },
    async finish(rootPath, runId) {
      const dir = tracesDirOf(rootPath);
      const merged = await mergeRecording(fs, dir, runId);
      await pruneRecordings(fs, dir);
      return merged;
    },
  };
}
