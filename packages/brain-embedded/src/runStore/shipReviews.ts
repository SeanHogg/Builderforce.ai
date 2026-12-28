/**
 * SHIP REVIEWS — the storage the review rule reads and writes on the run cell: the approved
 * verdicts (`c.shipReviews`), the author models, and the pending/shipped diff hashes of the gated
 * publish. A leaf module (it imports no gate), so `shipGates`, `shipReviewGate` and `shippedReview`
 * all depend on it and never on each other.
 */

import { reviewGate, type ReviewVerdict } from '@builderforce/agent-tools/run-guards';
import type { BrainRunContext } from './brainRunContext';

/**
 * A stored review. `capped` marks a verdict the review-round cap DEMOTED to approved
 * (`MAX_BLOCKING_REVIEW_ROUNDS`): the push passed on it, but it is not a genuine approval — only the
 * close-out reads it ({@link reviewPassedFor}); {@link approvedReviewFor} never matches it.
 */
export type StoredReview = ReviewVerdict & { capped?: true };

/** Remember which model wrote this run's code — the review gate refuses a reviewer on an author model. */
export function noteAuthorModel(run: BrainRunContext, model: string | null | undefined): void {
  if (model) run.c.authorModels.add(model);
}

/** The models that authored this run's changes (deduped, insertion order). */
export function authorModelsOf(run: BrainRunContext): readonly string[] {
  return [...run.c.authorModels];
}

/** The latest GENUINELY review-gate-approved verdict for this diff, or null while none satisfies the gate. */
export function approvedReviewFor(run: BrainRunContext, currentDiffHash: string): ReviewVerdict | null {
  for (const review of run.c.shipReviews as StoredReview[]) {
    if (!review.capped && reviewGate(review, authorModelsOf(run), currentDiffHash).ok) return review;
  }
  return null;
}

/**
 * The review the PUSH passed on for this diff: a genuine approval, else one the round cap demoted
 * (`capped: true`). What the close-out and a reused standing approval read.
 */
export function reviewPassedFor(run: BrainRunContext, currentDiffHash: string): StoredReview | null {
  const genuine = approvedReviewFor(run, currentDiffHash);
  if (genuine) return genuine;
  for (const review of run.c.shipReviews as StoredReview[]) {
    if (review.capped && reviewGate(review, authorModelsOf(run), currentDiffHash).ok) return review;
  }
  return null;
}

/** Store a review the gate passed; a cap-demoted one is marked so it is never taken for a genuine approval. */
export function recordPassedReview(run: BrainRunContext, review: ReviewVerdict, capped: boolean): void {
  run.c.shipReviews.push(capped ? { ...review, capped: true } : review);
}

/** A base-branch publish gate passed on this diff: remember it until the publish result is known (null clears it). */
export function noteGatedPublish(run: BrainRunContext, diffHash: string | null): void {
  run.c.gatedPublishDiffHash = diffHash;
}

/** The publish SUCCEEDED: the diff the gate passed is now the shipped one. A failed publish drops it. */
export function noteChangeShipped(run: BrainRunContext, succeeded: boolean): void {
  const hash = run.c.gatedPublishDiffHash;
  run.c.gatedPublishDiffHash = null;
  if (!succeeded || !hash) return;
  const shipped = run.c.shippedDiffHashes ?? (run.c.shippedDiffHashes = []);
  if (!shipped.includes(hash)) shipped.push(hash);
}
