/**
 * Stripe Tax for a charge we make ourselves (no Checkout page to compute it).
 *
 * Checkout prices tax on its hosted page. An off-session PaymentIntent (API auto-reload) has no
 * such page, so the same tax is computed here: {@link calculateTax} (`POST /v1/tax/calculations`)
 * returns the tax-inclusive total to charge, and after the charge succeeded
 * {@link recordTaxTransaction} (`POST /v1/tax/transactions/create_from_calculation`) commits that
 * calculation so Stripe reports and files it. Both go through `stripePost`, keyed, so a retried
 * call returns the SAME calculation / transaction instead of a second one.
 *
 * {@link stripeTaxEnabled} is the one switch: off, callers charge the plain amount as before.
 */
import type { Env } from '../../env';
import { stripePost } from './stripeHttp';

const STRIPE = 'https://api.stripe.com/v1';

/** `STRIPE_TAX_ENABLED` = `true` / `1` / `on`. */
export function stripeTaxEnabled(env: Pick<Env, 'STRIPE_TAX_ENABLED'>): boolean {
  return ['true', '1', 'on'].includes(String(env.STRIPE_TAX_ENABLED ?? '').trim().toLowerCase());
}

export interface TaxCalculation {
  calculationId: string;
  /** What to charge: the pre-tax amount plus exclusive tax. */
  amountTotalCents: number;
  taxCents: number;
}

export interface TaxCalculationInput {
  customerId: string;
  amountCents: number;
  currency: string;
  /** Names the line on the tax transaction (unique per charge). */
  reference: string;
  idempotencyKey: string;
}

export async function calculateTax(secretKey: string, input: TaxCalculationInput): Promise<TaxCalculation> {
  const params = new URLSearchParams({
    currency: input.currency.toLowerCase(),
    customer: input.customerId,
    'line_items[0][amount]': String(input.amountCents),
    'line_items[0][reference]': input.reference,
    'line_items[0][tax_behavior]': 'exclusive',
  });
  const body = await stripePost<{ id: string; amount_total: number; tax_amount_exclusive?: number }>(
    secretKey, `${STRIPE}/tax/calculations`, params, 'Stripe tax calculation failed', input.idempotencyKey,
  );
  return {
    calculationId: body.id,
    amountTotalCents: body.amount_total,
    taxCents: body.tax_amount_exclusive ?? body.amount_total - input.amountCents,
  };
}

/** Commit a calculation once its charge succeeded. `reference` is unique per transaction (the PaymentIntent). */
export async function recordTaxTransaction(
  secretKey: string,
  input: { calculationId: string; reference: string; idempotencyKey: string },
): Promise<void> {
  await stripePost(
    secretKey,
    `${STRIPE}/tax/transactions/create_from_calculation`,
    new URLSearchParams({ calculation: input.calculationId, reference: input.reference }),
    'Stripe tax transaction failed',
    input.idempotencyKey,
  );
}
