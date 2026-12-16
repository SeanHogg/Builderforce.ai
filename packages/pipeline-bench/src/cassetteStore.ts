/**
 * Where cassettes live: `cassettes/<promptId>/<lane>/<ordinal>.json`, one recorded model answer per (prompt, lane, turn
 * ordinal), with the masked request hash each surface sent for that turn beside it (spec §4 Modes). A lane is one independent
 * conversation of the run (`main`, `summary`, `child:<n>`), each with its own ordinals, so a compaction or a child run never
 * shifts the main turns. The store is a port so the decorators stay pure and testable; `fileCassetteStore` is the one on-disk
 * implementation.
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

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
  /** The conversation this turn belongs to (`main`, `summary`, `child:<spawnIndex>`). */
  lane: string;
  /** The turn's ordinal within its lane (`"0"`, `"1"`, …). */
  turn: string;
  response: CassetteResponse;
  /** Masked request hash per surface, as recorded. */
  requestHashes: Record<string, string>;
}

export interface CassetteStore {
  read(promptId: string, lane: string, turn: string): CassetteEntry | undefined;
  write(entry: CassetteEntry): void;
  /** Forget a prompt's whole cassette before it is recorded afresh. */
  clear(promptId: string): void;
}

/** A path segment: anything outside `[a-zA-Z0-9._-]` (a lane's `:`) becomes `_`. */
export const safeSegment = (value: string): string => value.replace(/[^a-zA-Z0-9._-]/g, "_");

/** The on-disk store under `root` (`packages/pipeline-bench/cassettes`). */
export function fileCassetteStore(root: string): CassetteStore {
  const dirOf = (promptId: string, lane: string) => join(root, safeSegment(promptId), safeSegment(lane));
  const fileOf = (promptId: string, lane: string, turn: string) => join(dirOf(promptId, lane), `${safeSegment(turn)}.json`);
  return {
    read(promptId, lane, turn) {
      const file = fileOf(promptId, lane, turn);
      if (!existsSync(file)) return undefined;
      return JSON.parse(readFileSync(file, "utf8")) as CassetteEntry;
    },
    write(entry) {
      mkdirSync(dirOf(entry.promptId, entry.lane), { recursive: true });
      writeFileSync(fileOf(entry.promptId, entry.lane, entry.turn), `${JSON.stringify(entry, null, 2)}\n`);
    },
    clear(promptId) {
      rmSync(join(root, safeSegment(promptId)), { recursive: true, force: true });
    },
  };
}

/** An in-memory store (tests, and a live run that records nothing). */
export function memoryCassetteStore(seed: readonly CassetteEntry[] = []): CassetteStore & { entries(): CassetteEntry[] } {
  const key = (promptId: string, lane: string, turn: string) => `${promptId}/${lane}/${turn}`;
  const entries = new Map<string, CassetteEntry>(seed.map((e) => [key(e.promptId, e.lane, e.turn), e]));
  return {
    read: (promptId, lane, turn) => entries.get(key(promptId, lane, turn)),
    write: (entry) => { entries.set(key(entry.promptId, entry.lane, entry.turn), entry); },
    clear: (promptId) => { for (const [k, e] of [...entries]) if (e.promptId === promptId) entries.delete(k); },
    entries: () => [...entries.values()],
  };
}
