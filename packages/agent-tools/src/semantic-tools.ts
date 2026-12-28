/**
 * The semantic code tools — `semantic_search` and `repo_map` — defined once for every
 * surface that backs capability `repo.semantic` (a warm local index: Builderforce
 * Desktop). A surface without one never sees them.
 *
 * They replace the most expensive habit a coding run has: orienting by grep. A question
 * phrased in words ("where do we enforce plan limits?") shares no exact substring with
 * the code that answers it, so `search_code` finds nothing or everything and the run
 * pages through files to find its footing. `semantic_search` returns the whole function
 * that answers it; `repo_map` hands over the codebase's shape in one call.
 */

import type { Capability, RepoMapResult, RepoSemanticCapability, SemanticSearchResult } from "./capabilities.js";
import { chooseK } from "./retrievalK.js";
import { readCompressedTool } from "./read-compressed-tool.js";
import { defineTool, type ToolDefinition, type ToolResult } from "./tool.js";

const SEARCH_DEFAULT_LIMIT = 8;
const SEARCH_MAX_LIMIT = 25;
const MAP_DEFAULT_TOKENS = 1500;
const MAP_MAX_TOKENS = 8000;

export const semanticSearchTool: ToolDefinition = defineTool({
  name: "semantic_search",
  workspace: { name: 'find', adapter: 'find', batch: 'input' },
  description:
    "Find code by MEANING or by name in one call — returns whole functions/classes (path, line range, symbol, snippet) ranked by identifier-aware keyword match (resolveMembership matches \"membership\") plus local embeddings. Use it for questions phrased in words — \"where is X handled\", \"how does Y work\", \"what validates Z\" — where search_code needs an exact substring you do not know yet. Then read_file only the hit you will edit, at its line range. For exact strings, usages and config values use search_code; for a known symbol's definition use find_symbol.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "What you are looking for, in words or identifiers, e.g. \"stripe webhook to ledger\"." },
      path: { type: "string", description: 'Optional repo-relative subdirectory to restrict to, e.g. "api/src".' },
      limit: { type: "number", description: `Max results (default ${SEARCH_DEFAULT_LIMIT}, max ${SEARCH_MAX_LIMIT}).` },
    },
    required: ["query"],
  },
  requires: ["repo.semantic"],
  async execute(args, ctx): Promise<ToolResult> {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (!query) return { data: { ok: false, error: "query is required" } };
    const scope = typeof args.path === "string" && args.path.trim() ? args.path.trim() : undefined;
    const explicit = typeof args.limit === "number" && Number.isFinite(args.limit);
    const requested = explicit ? Math.floor(args.limit as number) : SEARCH_DEFAULT_LIMIT;
    const limit = Math.min(SEARCH_MAX_LIMIT, Math.max(1, requested));
    const semantic = ctx.caps.semantic!;
    const r: SemanticSearchResult = await semantic.search(query, { scope, limit });
    if (!r.ok) return { data: r as unknown as Record<string, unknown> };
    let hits = r.results ?? [];
    // C4: the model's own `limit` always wins; otherwise a clear head is sent alone. Hits
    // without a score give chooseK no head to find, so it keeps the full default.
    if (semantic.adaptive && !explicit && hits.length > 0) {
      hits = hits.slice(0, chooseK({ requested: limit, scores: hits.map((h) => (typeof h.score === "number" ? h.score : Number.NaN)) }));
    }
    const results = hits.map((h) => ({
      at: `${h.path}:${h.startLine}-${h.endLine}`,
      symbol: h.symbol ?? undefined,
      kind: h.kind,
      via: h.source,
      snippet: h.snippet,
    }));
    const data: Record<string, unknown> = { ok: true, query, total: results.length, results };
    if (r.indexing) {
      data.note = "The index is still being built — these results cover only the files scanned so far. A miss is not proof of absence yet; fall back to search_code if needed.";
    } else if (r.partial) {
      data.note = "The workspace search covered part of the repository. Narrow the path or use search_code for an exact string.";
    } else if (results.length === 0) {
      data.note = `Nothing matched "${query}"${scope ? ` under "${scope}"` : ""}. Rephrase with likely identifier words, drop \`path\`, or use search_code for an exact string.`;
    }
    return { data };
  },
});

export const repoMapTool: ToolDefinition = defineTool({
  name: "repo_map",
  workspace: { name: 'map', adapter: 'map', batch: 'auto' },
  description:
    "The repository's SHAPE in one call: files ordered by how much the rest of the code depends on them, each with its most-referenced definitions as `line: signature`. For unfamiliar projects, request it alongside independent searches. It can omit files without definitions. Pass `focus` (paths you are working in) to rank that area first.",
  parameters: {
    type: "object",
    properties: {
      focus: { type: "array", items: { type: "string" }, description: 'Optional repo-relative paths to rank first, e.g. ["api/src/billing"].' },
      maxTokens: { type: "number", description: `Budget for the map (default ${MAP_DEFAULT_TOKENS}, max ${MAP_MAX_TOKENS}).` },
      query: { type: "string", description: 'Optional words describing the task, e.g. "stripe webhook retries" — ranks the files that match it first.' },
    },
  },
  requires: ["repo.semantic"],
  async execute(args, ctx): Promise<ToolResult> {
    const focus = Array.isArray(args.focus) ? args.focus.filter((f): f is string => typeof f === "string" && f.trim() !== "") : [];
    const requested = typeof args.maxTokens === "number" && Number.isFinite(args.maxTokens) ? Math.floor(args.maxTokens) : MAP_DEFAULT_TOKENS;
    const maxTokens = Math.min(MAP_MAX_TOKENS, Math.max(200, requested));
    const query = typeof args.query === "string" && args.query.trim() ? args.query.trim() : undefined;
    const r: RepoMapResult = await ctx.caps.semantic!.repoMap({ maxTokens, focus, ...(query ? { query } : {}) });
    if (!r.ok) return { data: r as unknown as Record<string, unknown> };
    const data: Record<string, unknown> = { ok: true, map: r.map ?? "" };
    if (r.indexing) data.note = "The index is still being built — the map covers only the files scanned so far.";
    return { data };
  },
});

/** The semantic tools, spliced into `CORE_TOOLS` beside the code-navigation tools.
 *  `read_compressed` rides the same backing (the Desktop service's compressor) and is
 *  gated on its own capability, `repo.compress`. */
export const SEMANTIC_TOOLS: readonly ToolDefinition[] = [semanticSearchTool, repoMapTool, readCompressedTool];

/** The capabilities a semantic backing grants: `repo.semantic`, plus `repo.compress` only
 *  while the backing really has a compressor. None without a backing. */
export function semanticCapabilitiesOf(semantic: RepoSemanticCapability | undefined): Capability[] {
  if (!semantic) return [];
  return semantic.compress ? ["repo.semantic", "repo.compress"] : ["repo.semantic"];
}
