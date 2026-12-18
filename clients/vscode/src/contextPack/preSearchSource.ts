/**
 * The run's DETERMINISTIC pre-turn parts (cost levers, WS-L), all from the workspace's
 * definition index + ripgrep, none calling a model:
 *
 *   - the pre-search hits block appended to the context pack (below);
 *   - the "where is X defined?" answer the run adopts instead of calling a model.
 *
 * The hits block also carries the knowledge index's part (`knowledgeSource.ts`): recalled
 * beside the searches under the same deadline, minus the files the hits already name.
 *
 * Both are also the PreFetch gate's first registry rows (`prefetch/vscodePrefetchPort.ts`),
 * which ask the SAME memoized computation (`preSearchOnce`, `whereDefinedOnce`).
 *
 * The context pack's PRE-SEARCH part: the identifiers the request
 * names, looked up in the workspace's definition index and searched with ripgrep before
 * turn 1 — a bounded hits block, no model call. Kept beside, not inside,
 * `buildContextPack.ts`: the pack's own fan-out is untouched, and the hits are appended as
 * their own section (`withPreSearch`), under the same ~1.5 s deadline.
 *
 * Pure Node (no `vscode` import).
 */

import { answerWhereDefined, definitionsInSearchHits, preSearch, whereDefinedTargets, type PreSearchResult, type RepoSymbolsCapability } from "@builderforce/agent-tools";
import type { RunContextPack } from "../brain/brainRunHostContract";
import { findRipgrep } from "../tools/ripgrep";
import { searchWorkspace } from "@builderforce/agent-tools/node-workspace";
import { escapeRegex } from "@builderforce/code/parse";
import { workspaceSymbolIndex } from "../workspace/workspaceSymbols";
import { REQUEST_SYMBOL_LIMIT } from "./requestSymbols";
import { knowledgePart, knowledgeRecall, preSearchPaths } from "./knowledgeSource";
import { withinMs } from "./withinMs";

export interface PreSearchBlockOptions {
  /** The ordinary pre-turn path searches Git-tracked filenames only. */
  trackedOnly?: boolean;
  /** The run's shared symbol look-up (`requestSymbolLookup`), so the pack's areas and
   *  these hits ask the index once; absent ⇒ the workspace index directly. */
  symbols?: Pick<RepoSymbolsCapability, "find">;
  /** The run's Stop: ends the searches before the deadline does. */
  signal?: AbortSignal;
}

/** A targeted text query may use ripgrep or Git grep. Neither builds an index or starts a host directory walk. */
async function searchIdentifier(root: string, query: string, signal: AbortSignal, trackedOnly = false) {
  const ripgrep = trackedOnly ? null : await findRipgrep();
  return searchWorkspace({ root, start: root, query, ripgrep, nativeOnly: trackedOnly ? "tracked" : true, signal });
}

/** The hits block for `request` in the workspace at `root`, '' when none or later than
 *  `deadlineMs` (the pack's own deadline, `CONTEXT_PREFETCH_BUDGET_MS`). At the deadline
 *  (or on Stop) every ripgrep the pre-search started is killed — none outlives the pack. */
export async function preSearchBlock(root: string, request: string, deadlineMs: number, opts: PreSearchBlockOptions = {}): Promise<string> {
  if (!request.trim()) return "";
  // No folder open: nothing to search, but a loaded knowledge pack still has its part (`knowledgeSource.ts`).
  if (!root) return knowledgePart(await knowledgeRecall("", request, deadlineMs, opts.signal ? { signal: opts.signal } : {}), new Set());
  // Aborted the moment the race settles — at the deadline at the latest — or on Stop.
  const stop = new AbortController();
  const onStop = () => stop.abort(opts.signal?.reason);
  if (opts.signal?.aborted) stop.abort(opts.signal.reason);
  else opts.signal?.addEventListener("abort", onStop, { once: true });
  try {
    const symbols = opts.symbols ?? workspaceSymbolIndex(root, "snapshot");
    // The knowledge index's recall starts beside the searches, under the same deadline.
    const knowledge = knowledgeRecall(root, request, deadlineMs, { signal: stop.signal });
    const work = preSearch(request, {
      findSymbol: (name) => symbols.find(name, { limit: REQUEST_SYMBOL_LIMIT }),
      searchText: query => searchIdentifier(root, query, stop.signal, opts.trackedOnly),
    }, { signal: stop.signal });
    const [hits, recalled] = await Promise.all([withinMs<PreSearchResult | undefined>(work, deadlineMs, undefined), knowledge]);
    return [hits?.block ?? "", knowledgePart(recalled, preSearchPaths(hits))].filter(Boolean).join("\n\n");
  } finally {
    opts.signal?.removeEventListener("abort", onStop);
    // Done or late, anything still searching is no longer wanted: kill it.
    stop.abort(new Error("pre-search settled"));
  }
}

/**
 * The model-free answer to "where is X defined?" (`answerWhereDefined`) when the index
 * resolves every name the request asks about; undefined otherwise, or when the index
 * cannot answer within `deadlineMs` — the run then proceeds to the model as before.
 */
export function whereDefinedAnswer(root: string, request: string, deadlineMs: number, trackedOnly = false): Promise<string | undefined> {
  if (!root || !whereDefinedTargets(request)) return Promise.resolve(undefined);
  const stop = new AbortController();
  const symbols = workspaceSymbolIndex(root, "snapshot");
  const work = answerWhereDefined(request, async name => {
    const indexed = await symbols.find(name, { limit: 50 });
    if (indexed.matches?.some(match => match.name === name && match.kind !== "heading")) return indexed;
    const hits = await searchIdentifier(root, escapeRegex(name), stop.signal, trackedOnly);
    return { ok: hits.ok, matches: definitionsInSearchHits(name, hits) };
  }).then(answer => answer ?? undefined);
  return withinMs<string | undefined>(work, deadlineMs, undefined).finally(() => stop.abort());
}

/**
 * ONE computation per request, however many parts ask: the run's context pack, the
 * native participant's turn context, the PreFetch gate's executors and the participant's
 * reference read all ask about the SAME request within one submit. A single slot, keyed
 * by workspace and request and held only for {@link ONCE_TTL_MS} — the next request (or
 * the same words asked again later, against a workspace that may have changed) computes
 * afresh. The first caller's deadline and options stand.
 */
const ONCE_TTL_MS = 30_000;
function onceFor<A extends unknown[], T>(compute: (root: string, request: string, ...rest: A) => Promise<T>) {
  let last: { key: string; at: number; value: Promise<T> } | undefined;
  return (root: string, request: string, ...rest: A): Promise<T> => {
    const key = JSON.stringify([root, request]);
    const now = Date.now();
    if (last?.key !== key || now - last.at > ONCE_TTL_MS) last = { key, at: now, value: compute(root, request, ...rest) };
    return last.value;
  };
}

/** {@link preSearchBlock}, once per request. */
export const preSearchOnce = onceFor((root, request, deadlineMs: number, opts: PreSearchBlockOptions = {}) =>
  preSearchBlock(root, request, deadlineMs, { ...opts, trackedOnly: true }));

/** {@link whereDefinedAnswer}, once per request. */
export const whereDefinedOnce = onceFor((root, request, deadlineMs: number) => whereDefinedAnswer(root, request, deadlineMs, true));

/** The pack with the hits appended as their own section; a pack of only hits when the
 *  pack itself had nothing to build from. */
export async function withPreSearch<P extends RunContextPack>(
  pack: Promise<P | undefined>,
  hits: Promise<string>,
): Promise<RunContextPack | undefined> {
  const [built, block] = await Promise.all([pack, hits.catch(() => "")]);
  if (!block) return built;
  if (!built) return { block, recallHint: "", servedReads: [] };
  return { ...built, block: built.block ? `${built.block}\n\n${block}` : block };
}
