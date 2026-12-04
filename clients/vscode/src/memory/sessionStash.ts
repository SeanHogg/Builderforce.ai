/**
 * The SHORT-TERM stash of what finished runs learned: JSON lines under `.builderforce/memory/session/`
 * (machine-local, git-ignored), until a consolidation promotes them to the committed long-term areas
 * (`longTermPromotion.ts`).
 *
 *   maps.jsonl   one `{key, content, at}` per run code map (`codemap:<area>`, the `consolidate` format)
 *   facts.jsonl  one `{area?, text, at}` per learned fact; `area` is the run's map area when it had one
 *
 * `stashRunKnowledge` is the VSIX's `MemoryCommitDeps.stashMap` (`@builderforce/agent-run/memory`). It reports a
 * failed write and never rejects. No `vscode` import.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { CONSOLIDATED_KEY_PREFIX } from "@seanhogg/builderforce-memory/working";
import { MEMORY_SESSION_DIR } from "@seanhogg/builderforce-memory/workspace";
import { KNOWLEDGE_DIRS } from "@builderforce/agent-tools";
import { hostLog } from "../host/hostLog";

export const STASH_MAPS_FILE = "maps.jsonl";
export const STASH_FACTS_FILE = "facts.jsonl";

export interface StashedMap { key: string; content: string; at: string }
export interface StashedFact { area?: string; text: string; at: string }

/** What the run-end commit hands the stash (`StashedRunKnowledge`, structurally). */
export interface StashEntry {
  key?: string;
  content?: string;
  facts: readonly { content: string }[];
  at: string;
}

const sessionDir = (root: string): string => path.join(root, KNOWLEDGE_DIRS.root, ...MEMORY_SESSION_DIR.split("/"));
export const stashPath = (root: string, file: string): string => path.join(sessionDir(root), file);

/** The area a `codemap:<area>` key names; `undefined` for any other key. */
export function areaOfMapKey(key: string | undefined): string | undefined {
  return key && key.startsWith(CONSOLIDATED_KEY_PREFIX) ? key.slice(CONSOLIDATED_KEY_PREFIX.length) : undefined;
}

/** Pure: the JSON lines (each newline-terminated) a run's entry stashes, as `{maps, facts}` text. */
export function stashLines(entry: StashEntry): { maps: string; facts: string } {
  const maps = entry.key && entry.content ? `${JSON.stringify({ key: entry.key, content: entry.content, at: entry.at } satisfies StashedMap)}\n` : "";
  const area = areaOfMapKey(entry.key);
  const facts = entry.facts
    .filter((f) => f.content.trim())
    .map((f) => `${JSON.stringify({ ...(area ? { area } : {}), text: f.content, at: entry.at } satisfies StashedFact)}\n`)
    .join("");
  return { maps, facts };
}

export async function stashRunKnowledge(root: string, entry: StashEntry, log: (line: string) => void = hostLog): Promise<void> {
  const { maps, facts } = stashLines(entry);
  if (!maps && !facts) return;
  try {
    await fs.mkdir(sessionDir(root), { recursive: true });
    if (maps) await fs.appendFile(stashPath(root, STASH_MAPS_FILE), maps, "utf-8");
    if (facts) await fs.appendFile(stashPath(root, STASH_FACTS_FILE), facts, "utf-8");
  } catch (e) {
    log(`[memory] could not stash the run's map/facts under ${sessionDir(root)}: ${String(e)}`);
  }
}

export interface ReadStash {
  maps: StashedMap[];
  facts: StashedFact[];
  /** Lines consumed per file (blank and unparseable lines count), for {@link dropStashed}. */
  mapLines: number;
  factLines: number;
}

async function readLines(file: string): Promise<string[]> {
  try {
    return (await fs.readFile(file, "utf-8")).split("\n").filter((l) => l.trim() !== "");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

function parseLines<T>(lines: readonly string[], ok: (v: unknown) => v is T, log: (line: string) => void): T[] {
  const out: T[] = [];
  for (const line of lines) {
    try {
      const v: unknown = JSON.parse(line);
      if (ok(v)) out.push(v);
    } catch (e) {
      log(`[memory] skipped an unreadable stash line: ${String(e)}`);
    }
  }
  return out;
}

const isMap = (v: unknown): v is StashedMap => !!v && typeof (v as StashedMap).key === "string" && typeof (v as StashedMap).content === "string";
const isFact = (v: unknown): v is StashedFact => !!v && typeof (v as StashedFact).text === "string";

export async function readStash(root: string, log: (line: string) => void = hostLog): Promise<ReadStash> {
  const [mapLines, factLines] = await Promise.all([readLines(stashPath(root, STASH_MAPS_FILE)), readLines(stashPath(root, STASH_FACTS_FILE))]);
  return {
    maps: parseLines(mapLines, isMap, log),
    facts: parseLines(factLines, isFact, log),
    mapLines: mapLines.length,
    factLines: factLines.length,
  };
}

async function dropFirst(file: string, count: number): Promise<void> {
  if (count <= 0) return;
  const rest = (await readLines(file)).slice(count);
  // Lines appended while promotion ran sit after the consumed ones and survive.
  if (rest.length === 0) await fs.rm(file, { force: true });
  else await fs.writeFile(file, `${rest.join("\n")}\n`, "utf-8");
}

/** Remove the lines a promotion consumed; anything stashed since stays. */
export async function dropStashed(root: string, consumed: { mapLines: number; factLines: number }): Promise<void> {
  await dropFirst(stashPath(root, STASH_MAPS_FILE), consumed.mapLines);
  await dropFirst(stashPath(root, STASH_FACTS_FILE), consumed.factLines);
}
