/**
 * THE REFUND CLAWBACK RULE — how many units a refund takes back from what a payment bought.
 * Declared ONCE: the api's webhook reversal writes it, and the admin refund dialog previews it,
 * so the clawback a superadmin is shown is the clawback the ledger will write.
 *
 * A full refund (or a lost dispute) takes back every unit. A partial refund takes back the same
 * share of the units as of the money, rounded DOWN, so partials never add up to more than the
 * whole and the final full refund lands the exact remainder.
 */
export function refundClawbackUnits(units: number, refundedCents: number, chargeCents: number): number {
  const whole = Math.max(0, Math.round(units));
  if (!(chargeCents > 0) || refundedCents >= chargeCents) return whole;
  return Math.floor((whole * Math.max(0, refundedCents)) / chargeCents);
}

/** One refund object on a charge: its processor id and its own amount. */
export interface RefundSlice {
  id: string;
  cents: number;
}

/**
 * Where a charge's refunds stand: its amount, its DISTINCT refund objects, and whether the whole
 * charge has gone back. A reverser keys each clawback on a refund id, never on the running total,
 * so concurrent or out-of-order events cannot take more than the refunds add up to.
 */
export interface RefundProgress {
  chargeCents: number;
  refunds: RefundSlice[];
  full: boolean;
}

/** One clawback ledger entry: how many units, under which idempotency key. */
export interface RefundClawbackStep {
  amount: number;
  reference: string;
}

/**
 * The clawback entries a reversal owes. For a refund: one per DISTINCT refund object (its own
 * pro-rata share, keyed `<base>:<refund id>`), plus on a full refund the rounding remainder under
 * the base key — every amount a pure function of the event, so writing the steps of any set of
 * events idempotently, in any order or concurrently, sums to at most the distinct refunds' share
 * (exactly `units` once the charge is fully refunded). For a lost dispute (or a full refund whose
 * refunds are unknown), `refund` is what earlier reversals took: the rest, under the base key.
 */
export function refundClawbackSteps(units: number, baseReference: string, refund: RefundProgress | number): RefundClawbackStep[] {
  const whole = Math.max(0, Math.round(units));
  if (typeof refund === 'number') return whole > refund ? [{ amount: whole - Math.max(0, refund), reference: baseReference }] : [];
  const steps = [...new Map(refund.refunds.map((slice) => [slice.id, slice.cents]))].map(([id, cents]) => ({
    amount: refundClawbackUnits(whole, cents, refund.chargeCents),
    reference: `${baseReference}:${id}`,
  }));
  const taken = steps.reduce((sum, step) => sum + step.amount, 0);
  if (refund.full && taken < whole) steps.push({ amount: whole - taken, reference: baseReference });
  return steps.filter((step) => step.amount > 0);
}
