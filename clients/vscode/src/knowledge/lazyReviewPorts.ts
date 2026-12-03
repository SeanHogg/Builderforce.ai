/**
 * The review's run-only ports, opened on first use instead of up front (AE-G077 Phase 3). A review of an unchanged tree reads no file,
 * judges nothing and feeds no index, so it must not pay for the symbol index, the judge's model server or the knowledge index either.
 *
 * ONE small seam, three adapters over it: {@link lazyStep} is the open-once-on-first-ask, and the adapters turn a step into the port
 * the review takes (`JudgementPort`, `similar`, the symbol lookups). `reviewPortsFor.ts` chooses WHEN to use them (a plan with nothing
 * changed); nothing in a port knows about laziness.
 */

import {
  claimSimilarity, indexedSymbolLookup, indexedSymbolSource, type KnowledgeReviewPorts, type SymbolLookup,
} from "@builderforce/agent-tools/knowledge";
import type { JudgementPort, KnowledgeStore } from "@seanhogg/builderforce-memory/knowledge";

/** A port that opens when first asked for, once. */
export interface LazyStep<T> {
  /** Opens it (the first call) and answers; a failure is the failure of every later ask. */
  get(): Promise<T>;
  /** What it opened to, once it has; undefined before. */
  peek(): T | undefined;
  /** Whether anything has asked for it yet. */
  opened(): boolean;
}

export function lazyStep<T>(open: () => Promise<T>): LazyStep<T> {
  let held: Promise<T> | undefined;
  let value: T | undefined;
  return {
    get: () => (held ??= open().then((v) => { value = v; return v; })),
    peek: () => value,
    opened: () => held !== undefined,
  };
}

/** The judge a review calls: the real one opens at its first call. `modelsUsed` is what the opened judge used, none while it is unopened. */
export function lazyJudgement(step: LazyStep<(JudgementPort & { modelsUsed?(): string[] }) | undefined>): JudgementPort & { modelsUsed(): string[] } {
  return {
    async judge(request) {
      const judge = await step.get();
      if (!judge) throw new Error("no judgement port is available");
      return judge.judge(request);
    },
    modelsUsed: () => step.peek()?.modelsUsed?.() ?? [],
  };
}

/** The `similar` port over a knowledge index that opens at its first ask; no index ⇒ no pairs. */
export function lazySimilar(
  step: LazyStep<Parameters<typeof claimSimilarity>[0] | undefined>, store: KnowledgeStore, rootId: string,
): NonNullable<KnowledgeReviewPorts["similar"]> {
  return async (ids, texts) => {
    const index = await step.get();
    return index ? claimSimilarity(index, store, rootId)(ids, texts) : [];
  };
}

/**
 * The symbol lookups over an index that opens at the first lookup. Both are SYNC (the extractor calls them per file), so a lookup that
 * arrives before the index has opened answers a MISS — the regex extractor the review always falls back to — and the index is used
 * from the first lookup after it opens. A review that looks nothing up never opens it.
 */
export function lazySymbols(
  step: LazyStep<Parameters<typeof indexedSymbolLookup>[0]>, prefix: string,
): { symbolsOf: NonNullable<KnowledgeReviewPorts["symbolsOf"]>; symbolLookup: SymbolLookup } {
  let lookup: SymbolLookup | undefined;
  const fallback = indexedSymbolSource([], prefix);
  const current = (): SymbolLookup | undefined => {
    void step.get().catch(() => undefined);
    const files = step.peek();
    return files ? (lookup ??= indexedSymbolLookup(files, prefix)) : undefined;
  };
  return {
    symbolLookup: (path) => current()?.(path),
    symbolsOf: (path, content) => current()?.(path) ?? fallback(path, content),
  };
}
