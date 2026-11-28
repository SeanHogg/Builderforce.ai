/**
 * One recording = one run file. The recorder writes one `<run>.jsonl` per process into a parts folder
 * (`<root>/.builderforce/traces/.parts/<prefix>/`); when the task ends this merges them into
 * `<root>/.builderforce/traces/<prefix>.jsonl` (what `readRunTraces` reads), removes the parts, and keeps only the newest
 * {@link MAX_TRACE_FILES} recording files. Pure over a small file-system port, so it is tested without a disk.
 */

import { join } from "node:path";
import { MAX_TOTAL_STEPS, MAX_TRACE_FILE_BYTES, MAX_TRACE_FILES, TRACE_DIR } from "@builderforce/agent-tools/knowledge";

/** Where the per-process files of the recordings in flight are written, under the trace folder. */
export const PARTS_DIR = ".parts";
/** Written beside the traces so a recording never reaches version control by accident. */
export const TRACE_IGNORE_FILE = ".gitignore";
export const TRACE_IGNORE_TEXT = "*\n";

/** A recording's file: its id (a compact UTC timestamp, so names sort by time) and `.jsonl`; the host's own naming only. */
const RECORDING_FILE = /^\d{8}T\d{6,9}Z\.jsonl$/;

export interface MergeFs {
  /** The entries of a folder; a folder that is not there is empty. */
  readDir(path: string): Promise<{ name: string; dir: boolean }[]>;
  readText(path: string): Promise<string | null>;
  /** Writes a file, making its folders. */
  writeText(path: string, text: string): Promise<void>;
  /** Removes a file or folder tree; nothing there is fine. */
  remove(path: string): Promise<void>;
}

export interface MergeResult {
  /** Processes' runs written into the merged file. */
  runs: number;
  /** Lines written. */
  lines: number;
  /** Processes' runs left out because the merged file would have passed its limits. */
  droppedRuns: number;
}

interface Part { name: string; first: string; lines: string[]; bytes: number }

const firstAt = (line: string | undefined): string => {
  try {
    const at = (JSON.parse(line ?? "") as { at?: unknown }).at;
    return typeof at === "string" ? at : "";
  } catch {
    return "";
  }
};

async function readParts(fs: MergeFs, dir: string): Promise<Part[]> {
  const parts: Part[] = [];
  for (const entry of await fs.readDir(dir)) {
    if (entry.dir || !entry.name.endsWith(".jsonl")) continue;
    const text = await fs.readText(join(dir, entry.name));
    const lines = (text ?? "").split(/\r?\n/).filter((l) => l.trim() !== "");
    if (lines.length === 0) continue;
    parts.push({ name: entry.name, first: firstAt(lines[0]), lines, bytes: Buffer.byteLength(`${lines.join("\n")}\n`, "utf8") });
  }
  return parts.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : a.name < b.name ? -1 : 1));
}

/**
 * Merges `<tracesDir>/.parts/<prefix>/*.jsonl` into `<tracesDir>/<prefix>.jsonl` — whole per-process runs, in the order of
 * each one's first `at`, stopping before the file would pass the reader's size or step limit — then deletes the parts folder.
 * Nothing is written when there is nothing to keep. A read or write that fails throws, and the parts stay for the next try.
 */
export async function mergeRecording(fs: MergeFs, tracesDir: string, prefix: string): Promise<MergeResult> {
  const partsDir = join(tracesDir, PARTS_DIR, prefix);
  const parts = await readParts(fs, partsDir);
  const kept: Part[] = [];
  let bytes = 0;
  let lines = 0;
  for (const part of parts) {
    if (bytes + part.bytes > MAX_TRACE_FILE_BYTES || lines + part.lines.length > MAX_TOTAL_STEPS) break;
    kept.push(part);
    bytes += part.bytes;
    lines += part.lines.length;
  }
  if (kept.length > 0) await fs.writeText(join(tracesDir, `${prefix}.jsonl`), `${kept.flatMap((p) => p.lines).join("\n")}\n`);
  await fs.remove(partsDir);
  return { runs: kept.length, lines, droppedRuns: parts.length - kept.length };
}

/** Parts folders (their prefixes) left behind, e.g. by a window that was killed mid-run. */
export async function stalePrefixes(fs: MergeFs, tracesDir: string): Promise<string[]> {
  return (await fs.readDir(join(tracesDir, PARTS_DIR))).filter((e) => e.dir).map((e) => e.name);
}

/** Deletes the recording files beyond the newest {@link MAX_TRACE_FILES}; only files named as this host names its own. */
export async function pruneRecordings(fs: MergeFs, tracesDir: string): Promise<string[]> {
  const names = (await fs.readDir(tracesDir)).filter((e) => !e.dir && RECORDING_FILE.test(e.name)).map((e) => e.name).sort().reverse();
  const old = names.slice(MAX_TRACE_FILES);
  for (const name of old) await fs.remove(join(tracesDir, name));
  return old;
}

/** The trace folder under a root. */
export const tracesDirOf = (rootPath: string): string => join(rootPath, TRACE_DIR);
