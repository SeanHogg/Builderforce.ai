/**
 * What a started review journals (`knowledgeJournal.ts`): `review-start` (the plan it runs on) and `review-end` (how it ended and,
 * for a Stop, which phase it was in and how long the run took to end after the press). One tracker per started review, so
 * `knowledgeReviewSessions.ts` only calls `stopped` and `end`.
 */

import type { ReviewPlan } from "@seanhogg/builderforce-memory/knowledge";
import { journal } from "../knowledgeJournal";

export type ReviewOutcome = "done" | "stopped" | "failed";

export interface ReviewJournal {
  /** Stop was pressed while the run was in `phase` (the first press counts). */
  stopped(phase: string | undefined): void;
  /** The run has settled. */
  end(outcome: ReviewOutcome, error?: string): void;
}

export function journalReview(args: { reviewId: string; rootId: string; force: boolean; plan: ReviewPlan | undefined }, now: () => number = Date.now): ReviewJournal {
  const { reviewId, rootId, force, plan } = args;
  const startedAt = now();
  journal("review-start", {
    // A hand-built plan (a test's, an older host's) may lack a count: read it as 0 rather than fail the review for its diagnostics.
    reviewId, rootId, force, files: plan?.files ?? 0, changed: plan?.changed?.length ?? 0, removed: plan?.removed?.length ?? 0, unchanged: plan?.unchanged ?? 0,
  });
  let stoppedAt: number | undefined;
  let phaseAtStop: string | undefined;
  return {
    stopped(phase) {
      if (stoppedAt !== undefined) return;
      stoppedAt = now();
      phaseAtStop = phase ?? "none";
    },
    end(outcome, error) {
      const at = now();
      journal("review-end", {
        reviewId, rootId, outcome, durationMs: at - startedAt,
        ...(outcome === "stopped" && stoppedAt !== undefined ? { phaseAtStop: phaseAtStop ?? "none", msFromStopToEnd: at - stoppedAt } : {}),
        ...(error ? { error } : {}),
      });
    },
  };
}
