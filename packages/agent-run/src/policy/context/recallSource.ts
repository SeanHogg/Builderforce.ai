/**
 * policy/context/recallSource — THE port a run's KNOWLEDGE recall is read through (OWN-G010,
 * docs/specs/own-model.md §5 "Run context").
 *
 * `ContextPack.recall` is filled once, before turn 1, by the context hook (`./index.ts`): the
 * surface's memory facts (`CapabilityProvider.memory.recall`) plus the tenant's BFKP knowledge,
 * which arrives ONLY through {@link RecallSource} (`ContextSource.recall`). Each host binds it to
 * the knowledge it already holds, and nothing else:
 *
 *   cloud    the project's knowledge index (`api/.../knowledge/knowledgeRecallSource.ts`);
 *   web/VSIX the browser's or the editor's knowledge index (`indexRecallSource` over
 *            `@builderforce/knowledge-browser` / the host index), local-first;
 *   on-prem  the workspace's replicated knowledge index (`agent-runtime/.../onPremKnowledgeIndex.ts`).
 *
 * A workforce agent's own documents are the BFKP scope {@link agentRecallScope} (`agent:<agentId>`).
 *
 * The block is bounded by the token budget ({@link RECALL_TOKEN_BUDGET}, counted with the
 * compaction packer's estimator), so recall can never crowd the transcript out of the window.
 * The source is asked once per run: the pack is built once and persisted on the run state, and
 * {@link perRunRecall} keeps a host that asks twice from searching twice. There is no
 * cross-request cache here: what a host caches across runs is its own index's business.
 *
 * Pure — no I/O, no `node:*`, no DOM.
 */

import { defaultEstimateTokens } from "../compaction/pack.js";

/** One recalled piece of knowledge, as the run reads it. */
export interface RecallHit {
  /** The text the knowledge index matched (a card, a fact, a chunk of an agent's document). */
  text: string;
  /** Where it came from: the root-relative source path, or the node ref when it has none. */
  source?: string;
  /** The root's review is behind the code it describes: a lead, not a fact. */
  stale?: boolean;
}

export interface RecallRequest {
  /** The recall query (`recallQuery`: the request plus the focus files' terms). */
  query: string;
  /** The most hits wanted. */
  limit: number;
  /** The run's project, when it has one: the knowledge scope a host searches. */
  projectId?: number;
  signal?: AbortSignal;
}

/**
 * The knowledge a host can recall for a run. A binding never throws for a missing or failing
 * index: it REPORTS the failure through its own reporter and answers `[]` (see {@link reportingRecall}).
 */
export interface RecallSource {
  recall(request: RecallRequest): Promise<readonly RecallHit[]>;
}

/** The most knowledge hits one run asks for. */
export const RECALL_HIT_LIMIT = 8;
/** The most tokens the knowledge block of one run's pack carries. */
export const RECALL_TOKEN_BUDGET = 1_200;
/** The most characters one hit puts in front of the model. */
export const RECALL_HIT_MAX_CHARS = 600;

/**
 * The longest a run waits for the knowledge index before it starts without it. Matches the context
 * pre-search deadline (`CONTEXT_PREFETCH_BUDGET_MS` in `@builderforce/agent-tools/prefetch`); defined
 * here because agent-run does not import that module at runtime.
 */
export const RECALL_DEADLINE_MS = 1_500;

/** The BFKP scope of a workforce agent's own documents. */
export const AGENT_RECALL_SCOPE_PREFIX = "agent:";

/** The BFKP scope id of one agent's knowledge (`agent:<agentId>`). */
export function agentRecallScope(agentId: string): string {
  return `${AGENT_RECALL_SCOPE_PREFIX}${agentId}`;
}

/** One hit as a pack line: `[source] text`, the text clipped and its whitespace collapsed. */
export function recallLine(hit: RecallHit): string {
  const text = hit.text.replace(/\s+/g, " ").trim();
  const clipped = text.length > RECALL_HIT_MAX_CHARS ? `${text.slice(0, RECALL_HIT_MAX_CHARS - 1)}…` : text;
  if (!hit.source) return clipped;
  return `[${hit.source}${hit.stale ? ", review behind code" : ""}] ${clipped}`;
}

/**
 * The hits as pack lines, best first as given: one line per distinct text, stopping at the first
 * line that would take the block past `budgetTokens`. Empty hits are dropped. Pure.
 */
export function recallLines(
  hits: readonly RecallHit[],
  budgetTokens: number = RECALL_TOKEN_BUDGET,
  estimate: (text: string) => number = defaultEstimateTokens,
): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();
  let used = 0;
  for (const hit of hits) {
    const key = hit.text.replace(/\s+/g, " ").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    const line = recallLine(hit);
    const cost = estimate(line);
    if (used + cost > budgetTokens) break;
    seen.add(key);
    used += cost;
    lines.push(line);
  }
  return lines;
}

/**
 * The source asked at most once per (query, limit) for the life of this object — build it per
 * run. A second ask (a host that renders the pack twice) shares the first answer.
 */
export function perRunRecall(source: RecallSource): RecallSource {
  let asked: { key: string; answer: Promise<readonly RecallHit[]> } | undefined;
  return {
    recall(request) {
      const key = `${request.limit}\u0000${request.projectId ?? ""}\u0000${request.query}`;
      if (!asked || asked.key !== key) asked = { key, answer: source.recall(request) };
      return asked.answer;
    },
  };
}

/**
 * The knowledge index missed the run's deadline: the run starts without it. Not an index failure
 * but the run's own fact, so it travels to the context hook, which traces it as
 * `context.recall_failed` with reason `deadline`. `late` settles with what the abandoned search
 * did next: the error it rejected with, or `undefined` (it answered, or nothing more will be
 * said) — never a rejection, so the loser is observed without being waited on.
 */
export class RecallDeadlineError extends Error {
  constructor(
    readonly deadlineMs: number,
    readonly late: Promise<unknown>,
  ) {
    super("deadline");
    this.name = "RecallDeadlineError";
  }
}

/** A late rejection, once: handed to `report` when the abandoned search failed after the deadline. */
export function reportLateRecall(error: RecallDeadlineError, report: (error: unknown) => void): void {
  void error.late.then((late) => {
    if (late !== undefined) report(late);
  });
}

/**
 * The source with its failures REPORTED (never swallowed) and answered as no knowledge. A missed
 * deadline ({@link RecallDeadlineError}) is rethrown for the run to trace; a rejection of the
 * abandoned search that lands after it is reported here, through this same `report`.
 */
export function reportingRecall(source: RecallSource, report: (error: unknown) => void): RecallSource {
  return {
    async recall(request) {
      try {
        return await source.recall(request);
      } catch (error) {
        if (error instanceof RecallDeadlineError) {
          reportLateRecall(error, report);
          // Its late failure is reported above: the run sees only the deadline.
          throw new RecallDeadlineError(error.deadlineMs, Promise.resolve(undefined));
        }
        report(error);
        return [];
      }
    },
  };
}

/** The part of a knowledge index (`@builderforce/agent-tools/knowledge-index` `RecallingIndex`) the run reads. */
export interface RecallingKnowledgeIndex {
  recall(q: string, opts?: { k?: number }): Promise<{
    hits: ReadonlyArray<{ id: string; path?: string; expanded?: boolean; meta?: { label?: string; text?: string } }>;
  }>;
}

/** The default home of an index failure that lands after the run's Stop: a log line, never the run's trace. */
export function reportIndexFailureAfterStop(error: unknown): void {
  console.warn("[recall] the knowledge index failed after the run was stopped", error);
}

/**
 * A host knowledge index as a {@link RecallSource}: the search's own hits (never the one-hop
 * neighbours: they are related, not matched), each read as its card text, else its label.
 * `reportAfterStop` hears an index failure that lands after the run's Stop: the Stop itself is
 * the user's and says nothing, but the index breaking is still reported.
 */
export function indexRecallSource(
  index: RecallingKnowledgeIndex | (() => Promise<RecallingKnowledgeIndex | undefined>),
  options: { deadlineMs?: number; reportAfterStop?: (error: unknown) => void } = {},
): RecallSource {
  const deadlineMs = options.deadlineMs ?? RECALL_DEADLINE_MS;
  const reportAfterStop = options.reportAfterStop ?? reportIndexFailureAfterStop;
  return {
    async recall(request) {
      if (request.signal?.aborted || !request.query.trim()) return [];
      const work = searchIndex(index, request);
      const outcome = await raceDeadline(work, deadlineMs, request.signal);
      if (outcome.kind === "done") return outcome.value;
      // The run's Stop gives no knowledge and no run error: the user ended the run. The abandoned
      // search's own failure, if one follows, is still reported.
      if (outcome.kind === "stopped") {
        void work.then(undefined, reportAfterStop);
        return [];
      }
      // Late: no part, never waited on — thrown for the run to trace, its late failure carried along.
      throw new RecallDeadlineError(deadlineMs, work.then(() => undefined, (error: unknown) => error));
    },
  };
}

type RaceOutcome<T> = { kind: "done"; value: T } | { kind: "late" } | { kind: "stopped" };

/**
 * `work` against a deadline and the run's Stop: the first of the three to settle wins, and the
 * loser is never waited on. A rejection of `work` inside the race still rejects (the caller
 * reports it); one that lands after the race is lost is the caller's to observe.
 */
async function raceDeadline<T>(work: Promise<T>, deadlineMs: number, signal?: AbortSignal): Promise<RaceOutcome<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const cut = new Promise<RaceOutcome<T>>((resolve) => {
    timer = setTimeout(() => resolve({ kind: "late" }), deadlineMs);
    onAbort = () => resolve({ kind: "stopped" });
    signal?.addEventListener("abort", onAbort, { once: true });
  });
  // Observed here only so a loser's rejection is never unhandled — every outcome reports it: a
  // winning rejection rejects the race below, a late one travels on `RecallDeadlineError.late`,
  // and one after the run's Stop goes to `indexRecallSource`'s `reportAfterStop`.
  void work.then(undefined, () => undefined);
  try {
    return await Promise.race([work.then((value): RaceOutcome<T> => ({ kind: "done", value })), cut]);
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener("abort", onAbort);
  }
}

async function searchIndex(
  index: RecallingKnowledgeIndex | (() => Promise<RecallingKnowledgeIndex | undefined>),
  request: RecallRequest,
): Promise<RecallHit[]> {
  const resolved = typeof index === "function" ? await index() : index;
  if (!resolved) return [];
  const { hits } = await resolved.recall(request.query, { k: request.limit });
  // The run's Stop gives no knowledge, even when the index answered after it.
  if (request.signal?.aborted) return [];
  return hits
    .filter((hit) => !hit.expanded)
    .slice(0, request.limit)
    .flatMap((hit) => {
      const text = hit.meta?.text ?? hit.meta?.label ?? "";
      return text.trim() ? [{ text, source: hit.path ?? hit.id }] : [];
    });
}
