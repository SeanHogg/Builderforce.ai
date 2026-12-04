/**
 * The committed LONG-TERM memory (`.builderforce/memory/long-term/`, shared through git) as compact grounding:
 * one block per code area, the areas most relevant to the run's touched paths first (else the most recently
 * updated), capped at {@link LONG_TERM_GROUNDING_CHARS}. No `vscode` import.
 */

import * as path from "node:path";
import { nodeBuilderforceFs } from "@builderforce/agent-tools/node-workspace-fs";
import { KNOWLEDGE_DIRS } from "@builderforce/agent-tools";
import { CONSOLIDATED_ROOT_AREA } from "@seanhogg/builderforce-memory/working";
import { readLongTermAreas, type LongTermArea } from "@seanhogg/builderforce-memory/workspace";
import { builderforceScopes } from "../workspace/builderforceScopes";
import { hostLog } from "../host/hostLog";

export const LONG_TERM_GROUNDING_CHARS = 2_000;
const MAP_LINES = 6;
const FACTS_PER_AREA = 3;

/** An area as the OPEN folder knows it (a checkout's areas are prefixed with its path). */
export interface GroundingArea extends LongTermArea {
  /** `area` relative to the open folder. */
  path: string;
}

const underOrOver = (a: string, b: string): boolean => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

/** Pure: areas the touched paths fall in (or contain) come first; the rest newest-first. Stable and deterministic. */
export function orderAreas(areas: readonly GroundingArea[], touched: readonly string[] = []): GroundingArea[] {
  const norm = touched.map((t) => t.replace(/\\/g, "/").replace(/^\.?\//, ""));
  const hit = (a: GroundingArea): boolean => a.path !== CONSOLIDATED_ROOT_AREA && norm.some((t) => underOrOver(t, a.path));
  return [...areas].sort((a, b) => Number(hit(b)) - Number(hit(a)) || (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.path < b.path ? -1 : 1));
}

function block(a: GroundingArea): string {
  const map = a.map.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, MAP_LINES).join("\n");
  const facts = a.facts.slice(0, FACTS_PER_AREA).map((f) => `- ${f.text}`).join("\n");
  return [`### ${a.path}`, map, facts && `Learned:\n${facts}`].filter(Boolean).join("\n");
}

/** Pure: the section text, whole blocks while they fit, `''` for no areas. */
export function renderLongTermGrounding(areas: readonly GroundingArea[], touched: readonly string[] = [], maxChars = LONG_TERM_GROUNDING_CHARS): string {
  const heading = "## Long-term memory (committed, shared with the team)";
  let out = heading;
  let any = false;
  for (const a of orderAreas(areas, touched)) {
    const next = `${out}\n\n${block(a)}`;
    if (next.length > maxChars) {
      // The first block alone may exceed the cap: keep its head rather than nothing.
      if (!any) { out = next.slice(0, maxChars); any = true; }
      break;
    }
    out = next;
    any = true;
  }
  return any ? out : "";
}

/** Every long-term area of the open folder's scopes. A scope that cannot be read is reported and skipped. */
export async function readGroundingAreas(openRoot: string, log: (line: string) => void = hostLog): Promise<GroundingArea[]> {
  let scopes = await builderforceScopes(openRoot).catch((e: unknown) => {
    log(`[memory] could not list the workspace's repositories for long-term grounding: ${String(e)}`);
    return [];
  });
  if (scopes.length === 0) scopes = [{ root: openRoot, rel: "", kind: "folder" }];
  const out: GroundingArea[] = [];
  for (const scope of scopes) {
    try {
      const areas = await readLongTermAreas(nodeBuilderforceFs(path.join(scope.root, KNOWLEDGE_DIRS.root)));
      for (const a of areas) {
        const p = !scope.rel ? a.area : a.area === CONSOLIDATED_ROOT_AREA ? scope.rel : `${scope.rel}/${a.area}`;
        out.push({ ...a, path: p });
      }
    } catch (e) {
      log(`[memory] could not read long-term memory for ${scope.rel || "the open folder"}: ${String(e)}`);
    }
  }
  return out;
}

/** The grounding section for the open folder; `''` when there is none. */
export async function longTermGroundingSection(openRoot: string | undefined, touched: readonly string[] = []): Promise<string> {
  if (!openRoot) return "";
  return renderLongTermGrounding(await readGroundingAreas(openRoot), touched);
}
