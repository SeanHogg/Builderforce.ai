/**
 * `shippedReview` — the ONE predicate the model's `done` and the host close-out both read:
 * did an independent review approve the diff that SHIPPED?
 */
import { describe, expect, it } from 'vitest';
import type { ReviewVerdict } from '@builderforce/agent-tools/run-guards';
import { noteChangeShipped, noteGatedPublish, shippedChangeReviewed, shippedReviewHeld, shippedReviewRequired } from './shippedReview';
import { approvedReviewFor } from './shipReviews';
import type { BrainRunContext } from './brainRunContext';

const approved = (diffHash: string, reviewerModel = 'reviewer-model'): ReviewVerdict => ({ reviewerModel, verdict: 'approved', diffHash, findings: [] });

const runWith = (c: Record<string, unknown> = {}, req: Record<string, unknown> = {}): BrainRunContext =>
  ({ req, c: { authorModels: new Set(['author-model']), shipReviews: [], shippedDiffHashes: [], gatedPublishDiffHash: null, ...c } }) as unknown as BrainRunContext;

describe('shippedChangeReviewed', () => {
  it('is false with no review (fails closed)', () => {
    expect(shippedChangeReviewed(runWith(), { outgoingDiffHash: 'd1' })).toEqual({ reviewed: false });
    expect(shippedChangeReviewed(runWith())).toEqual({ reviewed: false });
  });

  it('is true for a review of the diff the push shipped, though the outgoing diff is now empty', () => {
    const run = runWith({ shipReviews: [approved('d1')], shippedDiffHashes: ['d1'] });
    const res = shippedChangeReviewed(run, { outgoingDiffHash: null });
    expect(res.reviewed).toBe(true);
    expect(res.reviewerModel).toBe('reviewer-model');
  });

  it('is true for a review of the CURRENT outgoing diff (a change that landed another way)', () => {
    const run = runWith({ shipReviews: [approved('d2')] });
    expect(shippedChangeReviewed(run, { outgoingDiffHash: 'd2' }).reviewed).toBe(true);
  });

  it('is false when the review approved a different diff than the one shipped', () => {
    const run = runWith({ shipReviews: [approved('d1')], shippedDiffHashes: ['d9'] });
    expect(shippedChangeReviewed(run, { outgoingDiffHash: null }).reviewed).toBe(false);
  });

  it('is false when the only approval is by an author model (not independent)', () => {
    const run = runWith({ shipReviews: [approved('d1', 'author-model')], shippedDiffHashes: ['d1'] });
    expect(shippedChangeReviewed(run).reviewed).toBe(false);
  });

  it('tolerates a cell with no shippedDiffHashes', () => {
    const run = runWith({ shipReviews: [approved('d1')], shippedDiffHashes: undefined });
    expect(shippedChangeReviewed(run, { outgoingDiffHash: 'd1' }).reviewed).toBe(true);
  });
});

describe('shippedReviewRequired', () => {
  // CHANGED (was: "is on only where a git port is bound"): the requirement now also needs the reviewer port and a change this run shipped.
  it('is on only where git AND reviewer ports are bound and this run shipped through a gated push', () => {
    expect(shippedReviewRequired(runWith({ shippedDiffHashes: ['d1'] }, { git: {}, reviewer: {} }))).toBe(true);
    expect(shippedReviewRequired(runWith({ gatedPublishDiffHash: 'd1' }, { git: {}, reviewer: {} }))).toBe(true);
    expect(shippedReviewRequired(runWith({ shippedDiffHashes: ['d1'] }))).toBe(false);
  });

  it('regression: a change that landed outside this run (no gated push here) still closes', () => {
    const run = runWith({}, { git: {}, reviewer: {} });
    expect(shippedReviewRequired(run)).toBe(false);
    expect(shippedReviewHeld(run, { outgoingDiffHash: null })).toBe(false);
  });

  it('regression: a host with git but no reviewer port closes as before', () => {
    const run = runWith({ shippedDiffHashes: ['d1'] }, { git: {} });
    expect(shippedReviewRequired(run)).toBe(false);
    expect(shippedReviewHeld(run)).toBe(false);
  });

  it('holds a gated push no review approved, and releases it once one did', () => {
    expect(shippedReviewHeld(runWith({ shippedDiffHashes: ['d1'] }, { git: {}, reviewer: {} }))).toBe(true);
    expect(shippedReviewHeld(runWith({ shippedDiffHashes: ['d1'], shipReviews: [approved('d1')] }, { git: {}, reviewer: {} }))).toBe(false);
  });
});

describe('cap-passed review', () => {
  const capped = { ...approved('d1'), capped: true as const };

  it('regression: a push passed at the review-round cap can be closed', () => {
    const run = runWith({ shipReviews: [capped], shippedDiffHashes: ['d1'] }, { git: {}, reviewer: {} });
    expect(shippedChangeReviewed(run, { outgoingDiffHash: null })).toMatchObject({ reviewed: true, capped: true });
    expect(shippedReviewHeld(run)).toBe(false);
  });

  it('is never a genuine approval (a complete review record must not name it)', () => {
    expect(approvedReviewFor(runWith({ shipReviews: [capped] }), 'd1')).toBeNull();
  });
});

describe('noteGatedPublish / noteChangeShipped', () => {
  it('a successful publish moves the gated hash to the shipped list, once', () => {
    const run = runWith();
    noteGatedPublish(run, 'd1');
    noteChangeShipped(run, true);
    noteGatedPublish(run, 'd1');
    noteChangeShipped(run, true);
    expect(run.c.shippedDiffHashes).toEqual(['d1']);
    expect(run.c.gatedPublishDiffHash).toBeNull();
  });

  it('a failed publish ships nothing and drops the pending hash', () => {
    const run = runWith();
    noteGatedPublish(run, 'd1');
    noteChangeShipped(run, false);
    expect(run.c.shippedDiffHashes).toEqual([]);
    expect(run.c.gatedPublishDiffHash).toBeNull();
  });

  it('a publish with no gated hash ships nothing', () => {
    const run = runWith();
    noteChangeShipped(run, true);
    expect(run.c.shippedDiffHashes).toEqual([]);
  });
});

describe('regression: a pending gated hash counts as reviewed', () => {
  const both = { git: {}, reviewer: {} };
  it('regression: a push that went around the tool (shell push after the gate) closes out on the approved review of the gated hash', () => {
    const run = runWith({ shipReviews: [approved('d1')], gatedPublishDiffHash: 'd1' }, both);
    expect(shippedReviewRequired(run)).toBe(true);
    expect(shippedChangeReviewed(run, { outgoingDiffHash: null }).reviewed).toBe(true);
    expect(shippedReviewHeld(run, { outgoingDiffHash: null })).toBe(false);
  });

  it('regression: a declined push (hash cleared) with an approved review of the outgoing diff closes out', () => {
    const run = runWith({ shipReviews: [approved('d1')], gatedPublishDiffHash: 'd1' }, both);
    noteGatedPublish(run, null);
    expect(shippedReviewHeld(run, { outgoingDiffHash: 'd1' })).toBe(false);
  });

  it('a pending gated hash with NO approved review stays held', () => {
    expect(shippedReviewHeld(runWith({ gatedPublishDiffHash: 'd1' }, both), { outgoingDiffHash: null })).toBe(true);
  });
});
