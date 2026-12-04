/**
 * LONG-TERM promotion: fold the session stash (`sessionStash.ts`, machine-local) into the COMMITTED long-term
 * areas under `.builderforce/memory/long-term/` of the right scope.
 *
 * Runs at the ONE consolidation seam (`promoteOnConsolidationMarker`: a compaction fold or a manual Consolidate)
 * and from the `builderforce.consolidateMemory` command. The merge, dedupe and rendering are the memory
 * package's (`promoteToLongTerm`, `writeLongTermAreas`); the disk is the ONE node adapter. Only the run stash is
 * promoted — never the Claude Code plugin's personal memory-mcp facts.
 *
 * A scope that fails is reported and the stash is KEPT (promotion is idempotent: maps merge, a fact already
 * present is not repeated), so the next consolidation retries. No `vscode` import.
 */

import * as path from "node:path";
import { nodeBuilderforceFs } from "@builderforce/agent-tools/node-workspace-fs";
import { KNOWLEDGE_DIRS } from "@builderforce/agent-tools";
import { CONSOLIDATED_KEY_PREFIX, CONSOLIDATED_ROOT_AREA } from "@seanhogg/builderforce-memory/working";
import { promoteToLongTerm, readLongTermAreas, writeLongTermAreas } from "@seanhogg/builderforce-memory/workspace";
import { builderforceScopes, type BuilderforceScope } from "../workspace/builderforceScopes";
import { hostLog } from "../host/hostLog";
import { areaOfMapKey, dropStashed, readStash } from "./sessionStash";

export interface RoutedArea {
  /** The area as the open folder knows it. */
  from: string;
  /** The area relative to {@link scope}'s root. */
  to: string;
  scope: BuilderforceScope;
}

/**
 * Pure: route each area (a root-relative POSIX path such as `clients/vscode/src`, or `(root)`) to the scope whose
 * `rel` is its LONGEST prefix, else the open folder; rewrite the area relative to that scope's root. An area that
 * IS a checkout's path becomes that checkout's `(root)`.
 */
export function routeAreasToScopes(areas: readonly string[], scopes: readonly BuilderforceScope[], openRoot = ""): RoutedArea[] {
  const folder = scopes.find((s) => s.rel === "") ?? { root: openRoot, rel: "", kind: "folder" as const };
  const checkouts = scopes.filter((s) => s.rel !== "").sort((a, b) => b.rel.length - a.rel.length);
  return areas.map((from) => {
    const norm = from.replace(/\\/g, "/").replace(/^\.?\//, "").replace(/\/+$/, "");
    const hit = checkouts.find((s) => norm === s.rel || norm.startsWith(`${s.rel}/`));
    if (!hit) return { from, to: from, scope: folder };
    return { from, to: norm === hit.rel ? CONSOLIDATED_ROOT_AREA : norm.slice(hit.rel.length + 1), scope: hit };
  });
}

/**
 * Pure: make the file paths in `text` relative to a checkout at `rel` (root-relative POSIX). A path token that begins
 * with `<rel>/` (at the start of a line or after whitespace, a bullet, quote, backtick or bracket) loses that prefix, so
 * the committed long-term file in the checkout names paths that exist after a clone of THAT repository. A `rel` of ''
 * (the open folder) leaves the text as is.
 */
export function relativizePaths(text: string, rel: string): string {
  if (!rel) return text;
  const escaped = rel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp("(^|[\\s`'\"(\\[])" + escaped + "/", "gm"), "$1");
}

export interface PromotionDeps {
  scopes?: (openRoot: string) => Promise<BuilderforceScope[]>;
  now?: () => Date;
  log?: (line: string) => void;
}

export interface PromotionResult {
  /** Stashed maps and facts consumed. */
  maps: number;
  facts: number;
  /** Long-term areas created or updated, across scopes. */
  areas: number;
  /** Scopes that failed (the stash was kept). */
  failed: number;
}

const NOTHING: PromotionResult = { maps: 0, facts: 0, areas: 0, failed: 0 };
const inflight = new Map<string, Promise<PromotionResult>>();

/** Promote the open folder's session stash to long-term. Concurrent calls for a folder share one run. Never rejects. */
export function promoteSessionToLongTerm(openRoot: string, deps: PromotionDeps = {}): Promise<PromotionResult> {
  if (!openRoot) return Promise.resolve(NOTHING);
  const running = inflight.get(openRoot);
  if (running) return running;
  const run = promote(openRoot, deps).finally(() => inflight.delete(openRoot));
  inflight.set(openRoot, run);
  return run;
}

async function promote(openRoot: string, deps: PromotionDeps): Promise<PromotionResult> {
  const log = deps.log ?? hostLog;
  try {
    const stash = await readStash(openRoot, log);
    if (stash.maps.length === 0 && stash.facts.length === 0) return NOTHING;

    let scopes: BuilderforceScope[];
    try {
      scopes = await (deps.scopes ?? builderforceScopes)(openRoot);
    } catch (e) {
      log(`[memory] could not list the workspace's repositories; promoting to the open folder only: ${String(e)}`);
      scopes = [];
    }
    const mapAreas = stash.maps.map((m) => areaOfMapKey(m.key) ?? CONSOLIDATED_ROOT_AREA);
    const factAreas = stash.facts.map((f) => f.area?.trim() || CONSOLIDATED_ROOT_AREA);
    const routedMaps = routeAreasToScopes(mapAreas, scopes, openRoot);
    const routedFacts = routeAreasToScopes(factAreas, scopes, openRoot);

    const byScope = new Map<string, { scope: BuilderforceScope; maps: { key: string; content: string }[]; facts: { area: string; text: string }[] }>();
    const bucket = (scope: BuilderforceScope) => {
      let b = byScope.get(scope.root);
      if (!b) byScope.set(scope.root, (b = { scope, maps: [], facts: [] }));
      return b;
    };
    stash.maps.forEach((m, i) => bucket(routedMaps[i]!.scope).maps.push({ key: `${CONSOLIDATED_KEY_PREFIX}${routedMaps[i]!.to}`, content: relativizePaths(m.content, routedMaps[i]!.scope.rel) }));
    stash.facts.forEach((f, i) => bucket(routedFacts[i]!.scope).facts.push({ area: routedFacts[i]!.to, text: relativizePaths(f.text, routedFacts[i]!.scope.rel) }));

    const at = (deps.now?.() ?? new Date()).toISOString();
    let areas = 0;
    let failed = 0;
    for (const { scope, maps, facts } of byScope.values()) {
      try {
        const fs = nodeBuilderforceFs(path.join(scope.root, KNOWLEDGE_DIRS.root));
        const changed = promoteToLongTerm(await readLongTermAreas(fs), { maps, facts, at });
        await writeLongTermAreas(fs, changed);
        areas += changed.length;
      } catch (e) {
        failed++;
        log(`[memory] long-term promotion failed for ${scope.rel || "the open folder"}: ${String(e)}`);
      }
    }
    if (failed === 0) await dropStashed(openRoot, stash);
    return { maps: stash.maps.length, facts: stash.facts.length, areas, failed };
  } catch (e) {
    log(`[memory] long-term promotion failed: ${String(e)}`);
    return { ...NOTHING, failed: 1 };
  }
}
