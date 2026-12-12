/**
 * `shippedReview` — the ONE predicate the model's `done` and the host close-out both read:
 * did an independent review approve the diff that SHIPPED?
 */
import { describe, expect, it } from 'vitest';
import type { ReviewVerdict } from '@builderforce/run-guards';
import { noteChangeShipped, noteGatedPublish, shippedChangeReviewed, shippedReviewRequired } from './shippedReview';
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
  it('is on only where a git port is bound', () => {
    expect(shippedReviewRequired(runWith({}, { git: {} }))).toBe(true);
    expect(shippedReviewRequired(runWith())).toBe(false);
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
