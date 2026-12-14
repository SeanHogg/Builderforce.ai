/**
 * The Knowledge view's "last seen" file (the view package's `KnowledgeGraphSource.lastSeen`):
 * the scopes and the graph of the last FULL load, one JSON file per workspace under the
 * extension's global storage, so a reopened panel paints its first frame from disk while the
 * fresh read runs. Plain `node:fs` and no `vscode`, so it is tested without an editor.
 *
 * A write is atomic (temp file, then rename) and skipped when the graph is too big to be a
 * quick local read. A read returns null on ANY error: a missing, torn or foreign file is
 * "nothing remembered", never a failure.
 */

import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { writeFileAtomically } from "../localFirst/localFirstAtomicFile";
import { yieldToEventLoop } from "@builderforce/agent-tools/knowledge";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import type { KnowledgeScopeRow } from "./knowledgeProtocol";
import { deltaBetween, deltaFileFor, dueForCompaction, overlayDeltas, sha1, stateOf, type DeltaState } from "./lastSeenDelta";

/** A graph whose JSON is larger than this is not remembered (the read must stay fast). Room for a 20k-file outline. */
export const LAST_SEEN_MAX_BYTES = 24 * 1024 * 1024;

export interface LastSeenRecord {
  scopes: KnowledgeScopeRow[];
  rootId: string;
  graph: KnowledgeGraph;
}

/**
 * One key per workspace AND account: the folders (order-independent) behind who is signed in
 * (`identity`: the acting tenant and linked project; "local" for an unlinked workspace), so one
 * account's graph is never painted for another.
 */
export const workspaceKey = (folders: readonly { path: string }[], identity = "local"): string =>
  `${identity}#${folders.map((f) => f.path).sort().join("|")}`;

/**
 * Forgets what THIS thread remembers of the last-seen files under `storageDir` (the writer's reference states). The graph worker
 * has its own copy of this module and its own states: `clearLastSeen` on the host does not reach them, so the host tells the worker
 * (`clearLastSeen` message, `graphWorkerEntry.ts`), which calls this.
 */
export function forgetLastSeenStates(storageDir: string): void {
  for (const file of [...states.keys()]) if (file.startsWith(join(storageDir, "knowledge-last-seen"))) states.delete(file);
}

/** Forgets every remembered graph (sign-out): this thread's states and the files. Never throws. */
export async function clearLastSeen(storageDir: string): Promise<void> {
  forgetLastSeenStates(storageDir);
  await rm(join(storageDir, "knowledge-last-seen"), { recursive: true, force: true }).catch(() => undefined);
}

const fileFor = (storageDir: string, key: string): string =>
  join(storageDir, "knowledge-last-seen", `${createHash("sha1").update(key).digest("hex")}.json`);

/** The tail of each file's write chain: writes to ONE key run strictly in order, never interleaved. */
const chains = new Map<string, Promise<unknown>>();

/** How a write ended, for the log: never silent (a skip says why, with sizes). */
export interface LastSeenWriteReport {
  outcome: "written" | "oversize" | "error";
  /** Bytes serialised (for `oversize`: at least this many, serialising stopped at the cap). A `delta` write counts only its line. */
  bytes: number;
  /** `full`: the whole record was written; `delta`: only what moved was appended. Absent on a skip or an error. */
  mode?: "full" | "delta";
  ms: number;
  error?: string;
  /** What went wrong on the way to a write that still succeeded (a failed delta append, an unreadable base): never silent. */
  notes?: string[];
}

/** Array members serialised per slice, and the pause between slices: a huge graph never holds the host's thread for seconds. */
const SLICE = 4000;
const yieldThread = yieldToEventLoop;

/**
 * `JSON.stringify(record)` in slices: each large array of the graph is serialised {@link SLICE} members at a time with the
 * event loop released between slices, and it stops as soon as the cap is passed (the rest would be discarded anyway).
 * Returns the JSON, or the bytes counted when it stopped over the cap.
 */
async function serialise(record: LastSeenRecord): Promise<{ json: string } | { over: number }> {
  let bytes = 0;
  const parts: string[] = [];
  const add = (s: string): boolean => { parts.push(s); bytes += Buffer.byteLength(s); return bytes <= LAST_SEEN_MAX_BYTES; };
  const { graph, ...rest } = record;
  if (!add(`{${Object.entries(rest).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",")},"graph":{`)) return { over: bytes };
  let first = true;
  for (const [k, v] of Object.entries(graph as unknown as Record<string, unknown>)) {
    if (v === undefined) continue;
    if (!add(`${first ? "" : ","}${JSON.stringify(k)}:`)) return { over: bytes };
    first = false;
    if (Array.isArray(v) && v.length > SLICE) {
      if (!add("[")) return { over: bytes };
      for (let i = 0; i < v.length; i += SLICE) {
        const slice = JSON.stringify(v.slice(i, i + SLICE));
        if (!add(`${i === 0 ? "" : ","}${slice.slice(1, -1)}`)) return { over: bytes };
        await yieldThread();
      }
      if (!add("]")) return { over: bytes };
    } else if (!add(JSON.stringify(v))) return { over: bytes };
  }
  add("}}");
  return bytes > LAST_SEEN_MAX_BYTES ? { over: bytes } : { json: parts.join("") };
}

/** True when written; false when skipped (too big) or the write failed. Never throws; `report` says which, with sizes and time. */
export function writeLastSeen(storageDir: string, key: string, record: LastSeenRecord, report?: (r: LastSeenWriteReport) => void): Promise<boolean> {
  const file = fileFor(storageDir, key);
  const run = (chains.get(file) ?? Promise.resolve()).then(() => writeOnce(storageDir, file, record, report));
  const tail = run.finally(() => { if (chains.get(file) === tail) chains.delete(file); });
  chains.set(file, tail);
  return run;
}

/** What each file's last write left (per thread): the reference the next write is a delta against (`lastSeenDelta.ts`). */
const states = new Map<string, DeltaState>();

/**
 * The state of a file this thread has not written yet: a plain base with no deltas; anything else is rewritten whole once. A base
 * that exists but cannot be read or parsed is told to `note` (a file that does not exist yet is the normal first write).
 */
async function primeState(file: string, note: (line: string) => void): Promise<DeltaState | undefined> {
  try {
    if (await stat(deltaFileFor(file)).then(() => true, () => false)) return undefined;
    const text = await readFile(file, "utf8");
    const parsed = JSON.parse(text) as Partial<LastSeenRecord> | null;
    return isRecord(parsed) ? stateOf(parsed, sha1(text), Buffer.byteLength(text)) : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") note(`could not read the last-seen base to diff against (${error instanceof Error ? error.message : String(error)}); wrote it whole`);
    return undefined;
  }
}

const isRecord = (p: Partial<LastSeenRecord> | null): p is LastSeenRecord =>
  !!p && typeof p.rootId === "string" && Array.isArray(p.scopes) && !!p.graph && Array.isArray(p.graph.nodes);

/**
 * One write: a DELTA appended to the file's delta log when this thread knows what the file holds (only what moved is
 * serialised and written), else the whole record (the first write, a compaction, a failed append). The whole record is the
 * form older builds wrote and still reads.
 */
async function writeOnce(storageDir: string, file: string, record: LastSeenRecord, onReport?: (r: LastSeenWriteReport) => void): Promise<boolean> {
  const t0 = Date.now();
  let bytes = 0;
  // What went wrong on the way to a write that still succeeded (a failed append, an unreadable base): carried by the report.
  const notes: string[] = [];
  const report = (r: Omit<LastSeenWriteReport, "ms" | "notes">): void => onReport?.({ ...r, ms: Date.now() - t0, ...(notes.length > 0 ? { notes } : {}) });
  try {
    const state = states.get(file) ?? await primeState(file, (line) => notes.push(line));
    if (state) {
      const next = deltaBetween(state, record);
      if (!next) { states.set(file, state); report({ outcome: "written", bytes: 0, mode: "delta" }); return true; }
      bytes = Buffer.byteLength(next.line);
      if (!dueForCompaction(state, bytes)) {
        try {
          await appendFile(deltaFileFor(file), next.line, "utf8");
          states.set(file, next.next);
          report({ outcome: "written", bytes, mode: "delta" });
          return true;
        } catch (error) {
          notes.push(`delta append failed (${error instanceof Error ? error.message : String(error)}); wrote the whole record`);
          states.delete(file); // the log is in an unknown state: this write goes whole
        }
      }
    }
    const out = await serialise(record);
    if ("over" in out) { states.delete(file); report({ outcome: "oversize", bytes: out.over }); return false; }
    bytes = Buffer.byteLength(out.json);
    await mkdir(join(storageDir, "knowledge-last-seen"), { recursive: true });
    await writeFileAtomically(file, out.json);
    await rm(deltaFileFor(file), { force: true }); // its lines named the base just replaced
    states.set(file, stateOf(record, sha1(out.json), bytes));
    report({ outcome: "written", bytes, mode: "full" });
    return true;
  } catch (error) {
    states.delete(file);
    report({ outcome: "error", bytes, error: error instanceof Error ? error.message : String(error) });
    return false;
  }
}

/** The remembered record of this workspace, or null on any error; `onMiss` says why (absent file, an unexpected shape, or the error). */
export async function readLastSeen(storageDir: string, key: string, onMiss?: (reason: string) => void): Promise<LastSeenRecord | null> {
  try {
    const file = fileFor(storageDir, key);
    const text = await readFile(file, "utf8");
    const parsed = JSON.parse(text) as Partial<LastSeenRecord> | null;
    if (!isRecord(parsed)) { onMiss?.("unreadable: the file's shape is not a last-seen record"); return null; }
    // The base alone is the older form; its delta log (when there is one) is applied over it (`lastSeenDelta.ts`).
    const deltas = await readFile(deltaFileFor(file), "utf8").catch(() => undefined);
    return overlayDeltas(parsed, text, deltas);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    onMiss?.(code === "ENOENT" ? "absent: nothing was written for this workspace key (a version/key change, or no earlier write finished)" : `error: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
