/**
 * selectTools — the per-turn tool selection every surface shares: required tools, the ONE
 * ranker ({@link ./toolRanker}), the catalog-order backfill and the pins.
 *
 * The ranking (the turn's word stems and their product synonyms against the tool NAME and
 * DESCRIPTION) is `toolRanker.ts`'s; no surface supplies its own. This module:
 *   • leaves a catalog at or under the limit untouched (advertised bytes stay stable);
 *   • trims an oversized catalog to required (never dropped) → lexical rank → catalog
 *     backfill, restored to CATALOG order so the vendor's cached prompt prefix does not
 *     churn between turns;
 *   • appends the pinned (already-called) tools beyond the limit, up to a hard ceiling,
 *     never evicting a tool from the turn's fixed set.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import { relevantTools, type ToolSchemaLike } from "./toolRanker.js";

export type { ToolSchemaLike };

/** What the caller hands the selector. */
export interface SelectToolsOptions {
  /** The user's request — the text that drives the selection, not loop-injected nudges. */
  query?: string;
  /** The fixed advertised-set size. Default {@link DEFAULT_TOOL_LIMIT}. */
  limit?: number;
  /** Tools the run has already called (first-called order) — appended beyond the limit. */
  pinned?: readonly string[];
  /**
   * Tools the system prompt names — kept no matter how the query scores, held to the limit: the first `limit` of them in CATALOG
   * order, so the advertised set never outgrows the cap. A surface that must advertise its whole menu sets the limit to it.
   */
  required?: readonly string[];
  /**
   * Fill the fixed set up to the limit from the catalog, in catalog order, after the ranked tools (default true). False (a capped
   * code/verify turn, `roleCap.ts`) advertises only the required and the MATCHING tools, so a turn never carries schemas it was
   * handed merely because they came first in the catalog.
   */
  backfill?: boolean;
}

/** What the selector returns. */
export interface SelectToolsResult<T> {
  /** The schemas to advertise, in stable catalog order (pins appended at the end). */
  tools: T[];
  /** Whether an oversized catalog was trimmed. */
  trimmed: boolean;
  /** How many tools the catalog offered. */
  available: number;
}

export const DEFAULT_TOOL_LIMIT = 64;
/** Pinned tools are appended up to `limit + PINNED_OVERFLOW`, never evicting. */
export const PINNED_OVERFLOW = 16;

/**
 * Select the tools to advertise for a turn. Pure and deterministic: the same catalog,
 * query, pins and required yield the same array.
 */
export function selectToolsForTurn<T extends ToolSchemaLike>(
  tools: readonly T[] | undefined,
  options: SelectToolsOptions = {},
): SelectToolsResult<T> {
  const catalog = tools ?? [];
  const available = catalog.length;
  if (available === 0) return { tools: [], trimmed: false, available: 0 };

  const limit = Math.max(1, Math.floor(options.limit ?? DEFAULT_TOOL_LIMIT));
  if (available <= limit) {
    return { tools: [...catalog], trimmed: false, available };
  }

  const selected = new Set<string>();

  // Required outranks relevance — a tool the prompt names takes a slot before any ranked one — and is held to the limit, the
  // first `limit` of them in catalog order (one rule on every surface; a role cap widens its limit to fit its required set).
  const required = new Set(options.required ?? []);
  for (const tool of catalog) {
    if (selected.size >= limit) break;
    const name = tool.function?.name;
    if (name && required.has(name)) selected.add(name);
  }
  const roomAfterRequired = Math.max(0, limit - selected.size);

  // Lexical rank over the rest (the ONE ranker: only the tools that MATCH, best first), then the catalog backfill to a full fixed
  // set, restored to catalog order so the advertised bytes are stable across turns. Without the backfill only a matching tool may
  // fill a slot.
  if (roomAfterRequired > 0) {
    const rest = catalog.filter((t) => t.function?.name && !selected.has(t.function.name));
    for (const tool of relevantTools(rest, options.query ?? "").slice(0, roomAfterRequired)) selected.add(tool.function!.name!);
  }

  if (options.backfill !== false) {
    for (const tool of catalog) {
      const name = tool.function?.name;
      if (selected.size >= limit) break;
      if (name) selected.add(name);
    }
  }

  const toolsOut: T[] = [];
  const pins = new Map<string, T | undefined>();
  for (const name of options.pinned ?? []) pins.set(name, undefined);
  for (const tool of catalog) {
    const name = tool.function?.name;
    if (!name) continue;
    if (selected.has(name)) toolsOut.push(tool);
    else if (pins.has(name) && !pins.get(name)) pins.set(name, tool);
  }

  // Map insertion order preserves first-call order even when names repeat.
  for (const tool of pins.values()) {
    if (toolsOut.length >= limit + PINNED_OVERFLOW) break;
    if (tool) toolsOut.push(tool);
  }

  return { tools: toolsOut, trimmed: true, available };
}
