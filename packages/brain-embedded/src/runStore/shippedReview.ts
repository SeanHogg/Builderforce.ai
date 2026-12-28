/**
 * SHIPPED-CHANGE REVIEW — the ONE predicate both "done" gates read.
 *
 * The rule: a change THIS RUN shipped through a gated push is done only when it is verified, has no
 * open placeholders, AND an independent review approved the diff THAT SHIPPED. The model's `done` on
 * its own delta ticket (`deltaTicketCompletionRefusal`) and the host's deterministic close-out
 * (`deterministicFinish`) both ask {@link shippedReviewHeld}, so they can never disagree.
 *
 * After a push the outgoing diff is empty (its hash is null), so "reviewed" cannot be read from the
 * outgoing diff alone: the hash the push was gated on is remembered on the run cell at the
 * successful push (`noteGatedPublish` → `noteChangeShipped`, in `shipReviews`) and matched here too.
 *
 * The requirement applies only where a review was ever gated ({@link shippedReviewRequired}): a host
 * with a git port AND a reviewer port (the review gate's own inertness), and only for a change this
 * run pushed through that gate. A change that landed outside this run (another session, the user, an
 * earlier run) was never gated here and follows the plain close-out (W4 / chat #6539).
 */

import type { ReviewVerdict } from '@builderforce/agent-tools/run-guards';
import type { BrainRunContext } from './brainRunContext';
import { reviewPassedFor } from './shipReviews';

// The storage helpers live in `shipReviews` (a leaf, so no import cycle with the gates); kept importable from here.
export { noteChangeShipped, noteGatedPublish } from './shipReviews';

/**
 * Is a review demanded of the close-out? Only on a host that gates shipping with BOTH ports, and only
 * for a change this run shipped through a gated push (a hash remembered) or has a gated publish pending.
 */
export function shippedReviewRequired(run: BrainRunContext): boolean {
  if (!run.req.git || !run.req.reviewer) return false;
  return (run.c.shippedDiffHashes?.length ?? 0) > 0 || !!run.c.gatedPublishDiffHash;
}

/**
 * Did an independent review approve the change this run shipped? True when a review holds for EITHER a
 * diff this run's push was gated on and succeeded, OR the current outgoing diff (reviewed at settle).
 * `capped` is set when that review is a cap-demoted approval (the push passed after the review-round cap).
 * Fails closed: no hash, no review.
 */
export function shippedChangeReviewed(
  run: BrainRunContext,
  opts: { outgoingDiffHash?: string | null } = {},
): { reviewed: boolean; review?: ReviewVerdict; reviewerModel?: string; capped?: boolean } {
  // The PENDING gated hash counts too: the gate passed on it, so a push that went around the tool's own
  // success path (a shell push after the gate, a declined card) must not hold the close-out forever.
  const hashes = [...(run.c.shippedDiffHashes ?? []), run.c.gatedPublishDiffHash, opts.outgoingDiffHash];
  for (const hash of hashes) {
    if (!hash) continue;
    const review = reviewPassedFor(run, hash);
    if (review) return { reviewed: true, review, reviewerModel: review.reviewerModel, ...(review.capped ? { capped: true } : {}) };
  }
  return { reviewed: false };
}

/** THE hold: a review is required for this run's shipped change and none approved it. Both done-gates read this. */
export function shippedReviewHeld(run: BrainRunContext, opts: { outgoingDiffHash?: string | null } = {}): boolean {
  return shippedReviewRequired(run) && !shippedChangeReviewed(run, opts).reviewed;
}
