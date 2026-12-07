import { describe, expect, it } from 'vitest';
import { refundClawbackSteps, refundClawbackUnits, type RefundProgress } from '@builderforce/spend-contract';

const base = 'ai-credits:pack:pi_1:reversal';
const UNITS = 500;
const CHARGE = 1_000;
const progress = (refunds: Array<[string, number]>, full = false): RefundProgress =>
  ({ chargeCents: CHARGE, refunds: refunds.map(([id, cents]) => ({ id, cents })), full });

/**
 * Applies events against a ledger whose unique reference turns a repeated key into a no-op —
 * the `ON CONFLICT DO NOTHING` the wallet insert does. Steps are computed from each event alone
 * (no "reversed so far" read), so interleaving two events concurrently is the same as any order.
 */
function apply(events: RefundProgress[]) {
  const applied = new Map<string, number>();
  for (const step of events.flatMap((event) => refundClawbackSteps(UNITS, base, event))) {
    if (!applied.has(step.reference)) applied.set(step.reference, step.amount);
  }
  return applied;
}
const total = (applied: Map<string, number>) => [...applied.values()].reduce((a, b) => a + b, 0);

describe('partial refund reversal (per refund object)', () => {
  it('reverses pro rata to the money refunded, rounding down', () => {
    expect(refundClawbackUnits(500, 300, 1_000)).toBe(150);
    expect(refundClawbackUnits(333, 100, 1_000)).toBe(33);
    expect(refundClawbackUnits(500, 1_000, 1_000)).toBe(500);
  });

  it('each refund is keyed on its own id: a redelivery takes nothing, the full refund lands the rest', () => {
    const applied = apply([
      progress([['re_a', 300]]),
      progress([['re_a', 300]]), // redelivered
      progress([['re_a', 300], ['re_b', 200]]),
      progress([['re_a', 300], ['re_b', 200], ['re_c', 500]], true),
    ]);
    expect([...applied.entries()]).toEqual([[`${base}:re_a`, 150], [`${base}:re_b`, 100], [`${base}:re_c`, 250]]);
    expect(total(applied)).toBe(UNITS);
  });

  it('two CONCURRENT charge.refunded events (totals 500 then 800) reverse the two refunds once each', () => {
    // Both events computed before either wrote: the old cumulative-total keys (…:500, …:800) each saw
    // "already reversed = 0" and took 250 + 400. Per-refund keys collide instead of stacking.
    const first = progress([['re_a', 500]]);
    const second = progress([['re_a', 500], ['re_b', 300]]);
    const stepsComputedConcurrently = [refundClawbackSteps(UNITS, base, first), refundClawbackSteps(UNITS, base, second)];
    const applied = new Map<string, number>();
    for (const step of stepsComputedConcurrently.flat()) if (!applied.has(step.reference)) applied.set(step.reference, step.amount);
    expect(total(applied)).toBe(refundClawbackUnits(UNITS, 500, CHARGE) + refundClawbackUnits(UNITS, 300, CHARGE));
    expect(total(applied)).toBeLessThanOrEqual(refundClawbackUnits(UNITS, 800, CHARGE));
  });

  it('out-of-order events never reverse more than the distinct refunds add up to', () => {
    const later = progress([['re_a', 500], ['re_b', 300]]);
    const earlier = progress([['re_a', 500]]);
    expect(total(apply([later, earlier]))).toBe(total(apply([earlier, later])));
    expect(total(apply([later, earlier, later]))).toBe(400);
  });

  it('a list naming the same refund twice counts it once; a full refund out of order still totals the pack', () => {
    expect(refundClawbackSteps(UNITS, base, progress([['re_a', 300], ['re_a', 300]]))).toEqual([{ amount: 150, reference: `${base}:re_a` }]);
    const fullFirst = apply([progress([['re_a', 333], ['re_b', 667]], true), progress([['re_a', 333]])]);
    expect(total(fullFirst)).toBe(UNITS);
  });

  it('a dispute / unknown full refund takes what earlier reversals left; nothing once fully reversed', () => {
    expect(refundClawbackSteps(UNITS, base, 150)).toEqual([{ amount: 350, reference: base }]);
    expect(refundClawbackSteps(UNITS, base, UNITS)).toEqual([]);
  });
});
