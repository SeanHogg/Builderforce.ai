/**
 * The editor's side of the ONE duplicates measurement (`@builderforce/agent-tools/run-delta` `duplicatesAnalyze`, AE-G090): a
 * {@link SideTree} over the SAME before/after trees the other L3 analyzers read (`RunContext`: git's file universe, a side's
 * text with the run's own pre-images), so there is no second baseline mechanism. The results join the L3 tier through `duplicatesPort.ts`, beside `analyzeRepo`'s
 * {@link PreparedAnalyzers}, which every run delta and session delta consumes.
 *
 * The host only BINDS ports: it lists raw paths (git's universe, minus the run's ignored folders) and hands run-delta the
 * package manifest paths (every ecosystem's); which files are candidates (`isDuplicateCandidatePath`) and which directories are measured
 * (`measuredDirs`) are run-delta's, never filtered or scoped here.
 *
 * Fingerprints are cached by content hash in run-delta's bounded in-memory cache (`memoryFingerprintCache`) (a fingerprint is a pure function of a file's text and
 * the analyzer version, so a repeat measurement of an unchanged tree fingerprints nothing).
 */

import { duplicateSyntaxPort } from "@builderforce/code/parse/node";
import {
  duplicatesAnalyze, isScopeManifestPath, measuredDirs, measuredLanguages, memoryFingerprintCache, ANALYZER_TOOLS,
  type AnalyzerResult, type ConsolidationIntent, type FingerprintCache, type SideTree, type SyntaxParse,
} from "@builderforce/agent-tools/run-delta";
import { symbolGrammarOptions } from "../../workspace/workspaceSymbols";
import { hostLog } from "../../host/hostLog";
import { messageOf } from "../../shared/messageOf";
import { oxcParse } from "./oxcParse";
import type { RunContext } from "./sideContext";

/** Fingerprints kept; the oldest is dropped past it. */
export const FINGERPRINT_CACHE_LIMIT = 4000;
/** The duplicates measurement's OWN budget CEILING: a slow L3 tool's timeout never takes it down with it. */
export const DUPLICATES_BUDGET_MS = 120_000;
/** Left of a session's deadline for the recompute after the measurement (the session budget, not this ceiling, is what the stop race waits on). */
export const RECOMPUTE_HEADROOM_MS = 10_000;
/** The least a measurement is given, even when the session's deadline is nearly spent. */
export const MIN_DUPLICATES_BUDGET_MS = 1_000;

/**
 * The duplicates budget under a session's deadline (epoch ms): the time left minus the recompute headroom, never above
 * {@link DUPLICATES_BUDGET_MS} and never below {@link MIN_DUPLICATES_BUDGET_MS}. No deadline (a run's phase 2): the ceiling.
 */
export function duplicatesBudgetMs(deadlineAt?: number, now: number = Date.now()): number {
  if (deadlineAt === undefined) return DUPLICATES_BUDGET_MS;
  return Math.max(MIN_DUPLICATES_BUDGET_MS, Math.min(DUPLICATES_BUDGET_MS, deadlineAt - now - RECOMPUTE_HEADROOM_MS));
}

/** One process-wide cache: fingerprints are content-addressed, so every repository and run can share it. */
const sharedCache = memoryFingerprintCache(FINGERPRINT_CACHE_LIMIT);

const underDir = (path: string, dir: string): boolean => dir === "" || path.startsWith(`${dir}/`);

/** The tree of one run's two sides, read through the run's shared context; the run's ignored folders are never listed or read. */
export function sideTreeOf(ctx: RunContext): SideTree {
  const ignored = ctx.ignored.map((dir) => dir.replace(/\/+$/, ""));
  const isIgnored = (path: string): boolean => ignored.some((dir) => underDir(path, dir));
  return {
    async list(side, dirs, signal) {
      signal?.throwIfAborted();
      // Each side is listed from ITS OWN tree: a file the run deleted is absent after, a file it created is absent before.
      const universe = side === "before" ? ctx.beforeUniverse ?? ctx.universe : ctx.universe;
      if (!universe) throw new Error("git could not list the working tree");
      return universe.filter((path) => !isIgnored(path) && dirs.some((dir) => underDir(path, dir)));
    },
    async read(side, path, signal) {
      signal?.throwIfAborted();
      if (isIgnored(path)) return null;
      return (await ctx.textOf(side, path)) ?? null;
    },
  };
}

/** The package manifests of git's universe, every ecosystem's (`isScopeManifestPath`): what run-delta's `duplicateScopes` resolves a changed file against. */
export const manifestsOf = (universe: readonly string[] | undefined): string[] => (universe ?? []).filter(isScopeManifestPath);

/**
 * The tree-sitter port for every non-JS language, over the grammar wasms the bundle copies to `out/tree-sitter` (the same
 * directory the symbol index reads), bound per measurement because the directory is registered at activation.
 */
const syntax = (): SyntaxParse => duplicateSyntaxPort(symbolGrammarOptions());

/** Both sides' duplicates results for the run's changed files; a failure is a `failed` result, never zero findings. */
export async function duplicatesResults(
  ctx: RunContext, changed: readonly string[], signal: AbortSignal, cache: FingerprintCache = sharedCache, intent?: ConsolidationIntent,
): Promise<{ before: AnalyzerResult; after: AnalyzerResult }> {
  const tree = sideTreeOf(ctx);
  const manifests = manifestsOf(ctx.universe);
  const port = syntax();
  const dirs = measuredDirs(changed, manifests, intent, measuredLanguages({ syntax: port }));
  const onError = (error: unknown): void => hostLog(`[run delta] duplicates: ${messageOf(error)}`);
  const analyze = duplicatesAnalyze(tree, { dirs, cache, parse: oxcParse, syntax: port, signal, onError });
  const [before, after] = await Promise.all([analyze("before", ANALYZER_TOOLS.duplicates), analyze("after", ANALYZER_TOOLS.duplicates)]);
  for (const result of [before, after]) {
    if (result.status === "failed") hostLog(`[run delta] duplicates not measured: ${messageOf(result.reason ?? result.status)}`);
  }
  return { before, after };
}

/**
 * {@link duplicatesResults} on its OWN budget, concurrent with the other tools: the caller's budget timing out (a slow knip,
 * tsc, semgrep or codeql) never aborts it, while an explicit cancel of the run still does.
 */
export function duplicatesOnOwnBudget(
  ctx: RunContext, changed: readonly string[], caller: AbortSignal, budgetMs: number = DUPLICATES_BUDGET_MS,
  cache?: FingerprintCache, intent?: ConsolidationIntent,
): Promise<{ before: AnalyzerResult; after: AnalyzerResult }> {
  const own = new AbortController();
  const timer = setTimeout(() => own.abort(new DOMException("duplicates budget", "TimeoutError")), budgetMs);
  const cancel = (): void => {
    const reason: unknown = caller.reason;
    if (!(reason instanceof Error && reason.name === "TimeoutError")) own.abort(caller.reason);
  };
  if (caller.aborted) cancel();
  else caller.addEventListener("abort", cancel, { once: true });
  return duplicatesResults(ctx, changed, own.signal, cache, intent).finally(() => {
    clearTimeout(timer);
    caller.removeEventListener("abort", cancel);
  });
}
