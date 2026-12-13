import { describe, expect, it } from 'vitest';
import { SELL_MOTION_OBJECT_KINDS } from '../sellMotion.js';
import { SELL_MOTION_SPEC_FLAGS } from './sellMotion.js';

describe('SELL_MOTION_SPEC_FLAGS', () => {
  it('declares a table for every sell-motion kind', () => {
    expect(Object.keys(SELL_MOTION_SPEC_FLAGS).sort()).toEqual([...SELL_MOTION_OBJECT_KINDS].sort());
  });

  it('regression: a quote\'s acceptance and engagement are mechanism-written, its totals computed, its expiry a deadline', () => {
    const quote = SELL_MOTION_SPEC_FLAGS.quote;
    expect(quote.acceptedAt).toEqual({ derived: true });
    expect(quote.acceptedBy).toEqual({ derived: true });
    expect(quote.quoteState).toEqual({ derived: true });
    expect(quote.totalCents).toEqual({ computed: true });
    expect(quote.expiresAt).toEqual({ deadline: true });
    expect(quote.currency).toEqual({ bookkeeping: true });
    expect(quote.buyer).toEqual({});
    expect(quote.shareOpens).toEqual({ derived: true });
  });

  it('regression: a call\'s transcript is read-only, and its next step is a deadline', () => {
    expect(SELL_MOTION_SPEC_FLAGS.call.transcript).toEqual({ derived: true });
    expect(SELL_MOTION_SPEC_FLAGS.call.nextStep).toEqual({ deadline: true });
    expect(SELL_MOTION_SPEC_FLAGS.trial.activationPercent).toEqual({ computed: true });
    expect(SELL_MOTION_SPEC_FLAGS.trustPacket.controls).toEqual({ derived: true });
    expect(SELL_MOTION_SPEC_FLAGS.mutualActionPlan.planRisk).toEqual({ computed: true });
  });
});
