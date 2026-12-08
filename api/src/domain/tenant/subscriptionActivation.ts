import { ValidationError } from '../shared/errors';

/** The payment-method fields every paid activation writes, validated and normalised. */
export interface ActivatedPayment {
  billingEmail: string;
  billingPaymentBrand: string;
  billingPaymentLast4: string;
}

interface PaymentInput {
  billingEmail: string;
  billingPaymentBrand: string;
  billingPaymentLast4: string;
}

const normalized = (input: PaymentInput): ActivatedPayment => ({
  billingEmail: input.billingEmail.trim().toLowerCase(),
  billingPaymentBrand: input.billingPaymentBrand.trim() || 'card',
  billingPaymentLast4: input.billingPaymentLast4,
});

/** Validate a Pro activation's payment fields and return them normalised. */
export function validatedProPayment(input: PaymentInput): ActivatedPayment {
  if (!input.billingEmail.trim()) {
    throw new ValidationError('billingEmail is required for Pro plan');
  }
  // For manual provider the last4 is entered by the user (must be 4 digits).
  // For hosted providers it arrives from the webhook (may be empty string initially).
  if (input.billingPaymentLast4 && !/^[0-9]{4}$/.test(input.billingPaymentLast4)) {
    throw new ValidationError('billingPaymentLast4 must be 4 digits');
  }
  return normalized(input);
}

/** Validate a Teams activation (email, at least one seat) and return its payment fields normalised. */
export function validatedTeamsPayment(input: PaymentInput & { seats: number }): ActivatedPayment {
  if (!input.billingEmail.trim()) {
    throw new ValidationError('billingEmail is required for Teams plan');
  }
  if (input.seats < 1) {
    throw new ValidationError('Teams plan requires at least 1 seat');
  }
  return normalized(input);
}
