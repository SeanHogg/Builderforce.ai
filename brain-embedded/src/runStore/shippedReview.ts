/**
 * SHIPPED-CHANGE REVIEW — the ONE predicate both "done" gates read.
 *
 * The rule: a run's change is done only when it shipped, is verified, has no open placeholders, AND
 * an independent review approved the diff THAT SHIPPED. The model's `done` on its own delta ticket
 * (`deltaTicketCompletionRefusal`) and the host's deterministic close-out (`deterministicFinish`)
 * both ask {@link shippedChangeReviewed}, so they can never disagree.
 *
 * After a push the outgoing diff is empty (its hash is null), so "reviewed" cannot be read from the
 * outgoing diff alone: the hash the push was gated on is remembered on the run cell at the
 * successful push ({@link noteGatedPublish} → {@link noteChangeShipped}) and matched here too.
 *
 * The requirement applies only on a host that binds the git port ({@link shippedReviewRequired}) —
 * the same inertness every ship gate keeps; a host without it never had a review to read.
 */

import type { ReviewVerdict } from '@builderforce/run-guards';
import type { BrainRunContext } from './brainRunContext';
import { approvedReviewFor } from './shipGates';

/** Does this host gate shipping at all (a git port is bound)? Without one, no review is demanded of the close-out. */
export function shippedReviewRequired(run: BrainRunContext): boolean {
  return !!run.req.git;
}

/**
 * Did an independent review approve the change this run shipped? True when `approvedReviewFor`
 * holds for EITHER a diff this run's push was gated on and succeeded, OR the current outgoing diff
 * (a change that landed another way, reviewed at settle). Fails closed: no hash, no review.
 */
export function shippedChangeReviewed(
  run: BrainRunContext,
  opts: { outgoingDiffHash?: string | null } = {},
): { reviewed: boolean; review?: ReviewVerdict; reviewerModel?: string } {
  const hashes = [...(run.c.shippedDiffHashes ?? []), opts.outgoingDiffHash];
  for (const hash of hashes) {
    if (!hash) continue;
    const review = approvedReviewFor(run, hash);
    if (review) return { reviewed: true, review, reviewerModel: review.reviewerModel };
  }
  return { reviewed: false };
}

/** A base-branch publish gate passed on this diff: remember it until the publish result is known. */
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
