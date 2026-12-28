/* Independent ship review with bounded retries across the run and account models. */
import { reviewDiffPaths, reviewPrompt, type ReviewStandardVerdict, type ReviewVerdict } from "@builderforce/agent-tools/run-guards";
import { uiFileChanged } from "@builderforce/agent-tools/run-delta";
import { deadlineSignal, withinMsOrThrow } from "@builderforce/prefetch";
import { pricedId } from "@seanhogg/builderforce-local-inference";
import type { ReviewerPort } from "./types";
import { messageOf } from "../shared/messageOf";

/** The shape the reviewer sub-run reports back (the model's own structured verdict). */
export interface ReviewSubRunResult {
  verdict: "approved" | "changes_requested";
  /** Blocking findings only. An empty list is an approval, whatever a `verdict` field said. */
  findings: readonly string[];
  /** Style, speculative, hardening and documentation notes. Never blocking. */
  advisories?: readonly string[];
  /**
   * The reviewer's resolution answer: 1-based indices into the prior blocking list it was
   * shown, naming which of those findings are STILL unresolved this round. Propagated onto
   * the recorded {@link ReviewVerdict.unresolvedPrior} so {@link applyReviewRoundCap} can
   * trust the reviewer's own resolution list instead of falling back to text matching.
   */
  unresolvedPrior?: readonly number[];
  /** The reviewer's per-standard rubric answers, only for standards in the rubric it was asked; a fail is already folded into `findings`. */
  standards?: readonly ReviewStandardVerdict[];
}

/**
 * The outcome of ONE review sub-run: a real verdict, or a note that the reviewer model
 * FAILED to produce a verdict (parse failure / timeout / sub-run error) — a transient
 * malfunction, distinct from a genuine "changes requested". A failure must NOT become a
 * blocking `changes_requested` (that was the reviewer-glitch wedge); the caller retries
 * on another model or reports unavailability instead.
 */
export type ReviewAttempt = (ReviewSubRunResult & { reviewerModel?: string }) | { failed: string };

export interface ReviewerDeps {
  /** The `builderforce.models.review` stage pin (undefined when unset). */
  verifyStagePin?: string;
  /** The run's available models, in preference order (stage/role pins, then BYO). */
  availableModels?: readonly string[];
  /** Account models in preference order, loaded only when the run's pins are exhausted. */
  getCatalogModels?: () => Promise<readonly string[] | undefined>;
  canReviewModel?: (model: string) => boolean;
  /** `uiChanged`: the rubric the prompt asked (`reviewRubric`), so the reply's standards are read against the same list. */
  runReviewSubRun: (input: { model: string; prompt: string; signal: AbortSignal; uiChanged?: boolean }) => Promise<ReviewAttempt>;
  hashDiff: (diff: string) => string;
  reviewTimeoutMs?: number;
}

const MAX_REVIEWER_ATTEMPTS = 3;
const DEFAULT_REVIEW_TIMEOUT_MS = 40_000;
const CATALOG_TIMEOUT_MS = 10_000;

const ADD_A_MODEL_TEXT =
  "Choose a non-author review model in builderforce.models.review or enable another eligible model in your pool (including BYO).";

/**
 * Whether the diff touches a UI file: the standards ledger's own `appliesTo: 'ui'` predicate (run-delta `uiFileChanged`, over the UI
 * path registry), so the rubric omits exactly the standards the ledger marks `n/a`.
 */
export function changesUi(diff: string): boolean {
  return uiFileChanged(reviewDiffPaths(diff));
}

export function createReviewerPort(deps: ReviewerDeps): ReviewerPort {
  const timeoutMs = deps.reviewTimeoutMs ?? DEFAULT_REVIEW_TIMEOUT_MS;
  return {
    async review(input: {
      repo: string;
      diff: string;
      evidence: string;
      authorModels: readonly string[];
      priorBlocking?: readonly string[];
      round?: number;
    }) {
      const authors = input.authorModels;
      const authorIds = new Set(authors.map(pricedId));
      const candidates = reviewerCandidates(deps, authorIds);
      const diffHash = deps.hashDiff(input.diff);
      const uiChanged = changesUi(input.diff);
      const prompt = reviewPrompt({ ...input, uiChanged });

      const failures: string[] = [];
      let attempts = 0;
      for await (const candidate of candidates) {
        attempts++;
        let attempt: ReviewAttempt;
        try {
          attempt = await withTimeout(
            (signal) => deps.runReviewSubRun({ model: candidate.model, prompt, signal, uiChanged }),
            timeoutMs,
          );
        } catch (error) {
          attempt = { failed: messageOf(error) };
        }
        const reviewerModel = "failed" in attempt ? undefined : attempt.reviewerModel ?? candidate.model;
        if ("failed" in attempt || !reviewerModel || authorIds.has(pricedId(reviewerModel))) {
          const reason = "failed" in attempt ? attempt.failed : `the serving model (${reviewerModel}) authored the change`;
          failures.push(`${candidate.model}: ${reason}`);
          if (attempts >= MAX_REVIEWER_ATTEMPTS) break;
          continue;
        }

        const verdict: ReviewVerdict = {
          reviewerModel,
          verdict: attempt.verdict,
          diffHash,
          findings: attempt.findings,
          ...(attempt.advisories?.length ? { advisories: [...attempt.advisories] } : {}),
          ...(attempt.unresolvedPrior ? { unresolvedPrior: [...attempt.unresolvedPrior] } : {}),
          ...(attempt.standards?.length ? { standards: [...attempt.standards] } : {}),
        };
        // Auto-switch and retry notes are advisories. In findings they would block the push.
        const notes: string[] = [];
        if (candidate.switched) {
          notes.push(`(reviewer selected from your model catalog: ${reviewerModel})`);
        }
        if (failures.length) {
          notes.push(`(earlier reviewer attempt(s) failed transiently and were retried: ${failures.join("; ")})`);
        }
        if (notes.length) verdict.advisories = [...notes, ...(verdict.advisories ?? [])];
        return verdict;
      }

      if (!attempts) {
        return { refused: `No independent reviewer is available for the author model(s) ${authors.join(", ") || "(unknown)"}. ${ADD_A_MODEL_TEXT}` };
      }
      return { refused: `No reviewer produced a verdict. Review attempts failed: ${failures.join("; ")}. Retry the review or set builderforce.models.review to another non-author model.` };
    },
  };
}

/** `run` with a signal that aborts at the deadline, rejecting "review timeout" if it has not settled by then (the shared deadline rule). */
async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const timedOut = (): Error => new Error("review timeout");
  const { signal, dispose } = deadlineSignal(ms);
  try {
    const result = await withinMsOrThrow(run(signal), ms, timedOut);
    // The deadline's abort can settle the work before the race's own timer fires: a result after the abort is late.
    if (signal.aborted) throw timedOut();
    return result;
  } finally {
    dispose();
  }
}

async function* reviewerCandidates(deps: ReviewerDeps, authors: ReadonlySet<string>) {
  const seen = new Set(authors);
  const eligible = (model: string | undefined): model is string => {
    if (!model || deps.canReviewModel?.(model) === false) return false;
    const id = pricedId(model);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  for (const model of [deps.verifyStagePin, ...(deps.availableModels ?? [])]) {
    if (eligible(model)) yield { model, switched: false };
  }
  if (!deps.getCatalogModels) return;
  const getCatalog = deps.getCatalogModels;
  const catalog = await withTimeout(getCatalog, CATALOG_TIMEOUT_MS).catch(() => undefined);
  for (const model of catalog ?? []) {
    if (eligible(model)) yield { model, switched: true };
  }
}
