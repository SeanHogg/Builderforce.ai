/**
 * Where cassettes live: `cassettes/<promptId>/<vocabulary>/<lane>/<ordinal>.json`, one recorded model answer per (prompt, tool
 * vocabulary, lane, turn ordinal), with the masked request hash each surface sent for that turn beside it (spec §4 Modes). The
 * vocabulary keeps a surface whose tools are named differently (`surfaceProfile.json` `vocabulary`) on its own recorded turns.
 * A lane is one independent conversation of the run (`main`, `summary`, `child:<n>`, on disk `child_<n>`), each with its own
 * ordinals, so a compaction or a child run never shifts the main turns. The store is a port so the decorators stay pure and
 * testable; `fileCassetteStore` is the one on-disk implementation.
 */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CANONICAL_VOCABULARY } from "./contract.js";
import { messageOf } from "./errors.js";

/** One model answer in a form both paths read: a Brain stream result and a `ModelCompletion` convert to and from it. */
export interface CassetteResponse {
  text: string;
  toolCalls: { id: string; name: string; arguments: string }[];
  finishReason: string | null;
  model?: string;
  usage?: { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number };
}

export interface CassetteEntry {
  promptId: string;
  /** The tool vocabulary the answer was recorded in; absent ⇒ `canonical`. */
  vocabulary?: string;
  /** The conversation this turn belongs to (`main`, `summary`, `child:<spawnIndex>`). */
  lane: string;
  /** The turn's ordinal within its lane (`"0"`, `"1"`, …). */
  turn: string;
  response: CassetteResponse;
  /** Masked request hash per surface, as recorded. */
  requestHashes: Record<string, string>;
}

export interface CassetteStore {
  read(promptId: string, vocabulary: string, lane: string, turn: string): CassetteEntry | undefined;
  write(entry: CassetteEntry): void;
}

/** What `promote` did: `promoted` false ⇒ the committed cassette is unchanged. `message` (a refusal, or a leftover) is for the log. */
export interface PromoteResult {
  promoted: boolean;
  message?: string;
}

/**
 * A record run's staging (spec §4 Modes): the suites record into `root`, a fresh directory, and a (prompt, vocabulary) cassette
 * reaches the committed root only through `promote`, once every surface of its group ran it cleanly. A failed recording never
 * touches the committed cassette; `discard` removes the staging root, unless a swap failed and the root was kept.
 */
export interface CassetteStaging {
  readonly root: string;
  /**
   * Replace the committed (prompt, vocabulary) cassette with the staged one. Refused, leaving the committed one as it was, when
   * nothing was staged or a lane's ordinals have a gap; a swap that fails restores the committed one and keeps the staging root
   * (a restore that fails too is named in `message`: the committed cassette is left at `<committed>.old`, to move back by hand).
   */
  promote(promptId: string, vocabulary: string): PromoteResult;
  discard(): void;
}

/** The file system a swap touches (its three writes and the check it reads): the injectable seam, so each step is testable. */
export interface SwapFs {
  copy(from: string, to: string): void;
  rename(from: string, to: string): void;
  remove(path: string): void;
  /** Absent ⇒ `existsSync`. */
  exists?(path: string): boolean;
}

const nodeSwapFs: SwapFs = {
  copy: (from, to) => cpSync(from, to, { recursive: true }),
  rename: (from, to) => renameSync(from, to),
  remove: (path) => rmSync(path, { recursive: true, force: true }),
  exists: (path) => existsSync(path),
};

/**
 * A swap that failed. `committedAt` is set when its restore failed too: the committed cassette is no longer in place, only at
 * that path, and must be moved back by hand.
 */
class SwapError extends Error {
  constructor(message: string, readonly committedAt?: string) {
    super(message);
    this.name = "SwapError";
  }
}

const vocabularyOfEntry = (entry: CassetteEntry): string => entry.vocabulary ?? CANONICAL_VOCABULARY;

/** A path segment: anything outside `[a-zA-Z0-9._-]` (a lane's `:`) becomes `_`. */
const safeSegment = (value: string): string => value.replace(/[^a-zA-Z0-9._-]/g, "_");

/** The directory holding one (prompt, vocabulary) cassette under `root`. */
const vocabularyDirOf = (root: string, promptId: string, vocabulary: string): string => join(root, safeSegment(promptId), safeSegment(vocabulary));

const subdirs = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

/**
 * Why a staged (prompt, vocabulary) cassette must not be promoted: nothing staged (promoting it would delete the committed one),
 * or a lane whose ordinals do not run `0, 1, 2, …` (a turn that consumed its ordinal and was never recorded, as a pin mismatch
 * does): every later replay of it would miss. `undefined` ⇒ complete.
 */
export function stagedCassetteGap(dir: string): string | undefined {
  const lanes = existsSync(dir) ? subdirs(dir) : [];
  if (!lanes.length) return "nothing was staged for it";
  for (const lane of lanes.sort()) {
    const files = readdirSync(join(dir, lane)).filter((file) => file.endsWith(".json"));
    const ordinals = new Set(files.map((file) => file.slice(0, -".json".length)));
    const missing = files.map((_, n) => String(n)).find((n) => !ordinals.has(n));
    if (missing !== undefined) return `lane ${lane} has no turn ${missing} (staged: ${[...ordinals].sort((a, b) => Number(a) - Number(b)).join(", ")})`;
  }
  return undefined;
}

/**
 * Swap `staged` in for `committed` without a moment where neither is whole: copy to `<committed>.new`, rename the committed one
 * to `<committed>.old`, rename `.new` into place, then remove `.old`. A failure before the last step restores `.old` and throws a
 * {@link SwapError}; one whose restore failed too names `.old` as where the committed cassette now is.
 */
function swapIn(staged: string, committed: string, fs: SwapFs): string | undefined {
  const fresh = `${committed}.new`;
  const old = `${committed}.old`;
  const exists = fs.exists ?? existsSync;
  // An `.old` with no committed cassette beside it is an earlier swap's only copy, left by a failed restore: never delete it.
  if (exists(old) && !exists(committed)) throw new SwapError(`${old} holds the only copy of the committed cassette, left by an earlier failed swap`, old);
  fs.remove(fresh);
  fs.remove(old);
  let movedAside = false;
  try {
    fs.copy(staged, fresh);
    if (exists(committed)) { fs.rename(committed, old); movedAside = true; }
    fs.rename(fresh, committed);
  } catch (error) {
    const failures = [messageOf(error)];
    let stranded = false;
    try { if (movedAside) fs.rename(old, committed); } catch (restore) { stranded = true; failures.push(`restoring ${old} failed: ${messageOf(restore)}`); }
    try { fs.remove(fresh); } catch (cleanup) { failures.push(`removing ${fresh} failed: ${messageOf(cleanup)}`); }
    throw new SwapError(failures.join("; "), stranded ? old : undefined);
  }
  try {
    fs.remove(old);
    return undefined;
  } catch (error) {
    return `the replaced cassette was left at ${old}: ${messageOf(error)}`;
  }
}

/** Stage a recording for the committed cassettes at `committedRoot`, in a fresh temporary directory. */
export function fileCassetteStaging(
  committedRoot: string,
  makeRoot: () => string = () => mkdtempSync(join(tmpdir(), "pipeline-bench-record-")),
  fs: SwapFs = nodeSwapFs,
): CassetteStaging {
  const root = makeRoot();
  let kept = false;
  return {
    root,
    promote(promptId, vocabulary) {
      const staged = vocabularyDirOf(root, promptId, vocabulary);
      const committed = vocabularyDirOf(committedRoot, promptId, vocabulary);
      const gap = stagedCassetteGap(staged);
      if (gap) return { promoted: false, message: `${gap}; its committed cassette is unchanged` };
      try {
        const leftover = swapIn(staged, committed, fs);
        return { promoted: true, ...(leftover ? { message: leftover } : {}) };
      } catch (error) {
        kept = true;
        const stranded = error instanceof SwapError ? error.committedAt : undefined;
        const committedState = stranded ? `its committed cassette is at ${stranded} and must be moved back to ${committed} by hand` : "its committed cassette is as it was";
        return { promoted: false, message: `the swap failed (${messageOf(error)}); ${committedState}, and the recording is kept at ${root}` };
      }
    },
    discard() {
      if (!kept) rmSync(root, { recursive: true, force: true });
    },
  };
}

/** The on-disk store under `root` (`packages/pipeline-bench/cassettes`). */
export function fileCassetteStore(root: string): CassetteStore {
  const dirOf = (promptId: string, vocabulary: string, lane: string) => join(vocabularyDirOf(root, promptId, vocabulary), safeSegment(lane));
  const fileOf = (promptId: string, vocabulary: string, lane: string, turn: string) => join(dirOf(promptId, vocabulary, lane), `${safeSegment(turn)}.json`);
  return {
    read(promptId, vocabulary, lane, turn) {
      const file = fileOf(promptId, vocabulary, lane, turn);
      if (!existsSync(file)) return undefined;
      return JSON.parse(readFileSync(file, "utf8")) as CassetteEntry;
    },
    write(entry) {
      const vocabulary = vocabularyOfEntry(entry);
      mkdirSync(dirOf(entry.promptId, vocabulary, entry.lane), { recursive: true });
      writeFileSync(fileOf(entry.promptId, vocabulary, entry.lane, entry.turn), `${JSON.stringify({ ...entry, vocabulary }, null, 2)}\n`);
    },
  };
}

/** An in-memory store (tests, and a live run that records nothing). */
export function memoryCassetteStore(seed: readonly CassetteEntry[] = []): CassetteStore & { entries(): CassetteEntry[] } {
  const key = (promptId: string, vocabulary: string, lane: string, turn: string) => `${promptId}/${vocabulary}/${lane}/${turn}`;
  const keyOf = (e: CassetteEntry) => key(e.promptId, vocabularyOfEntry(e), e.lane, e.turn);
  const entries = new Map<string, CassetteEntry>(seed.map((e) => [keyOf(e), e]));
  return {
    read: (promptId, vocabulary, lane, turn) => entries.get(key(promptId, vocabulary, lane, turn)),
    write: (entry) => { entries.set(keyOf(entry), entry); },
    entries: () => [...entries.values()],
  };
}
