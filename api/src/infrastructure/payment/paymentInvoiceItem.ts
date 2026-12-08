/**
 * A charge added to a customer's NEXT invoice rather than taken now (PRD 24 §5.4
 * step 4).
 *
 * This is the one operation in the payment port that does not involve a hosted page,
 * and that is exactly what makes it the Vercel move: the customer picked a plan
 * once, and a month's metered usage of somebody else's extension then appears as
 * a line on the invoice they already receive. Sending them to a checkout page for
 * $4.12 of API calls is the second invoice §2.4 says kills a marketplace.
 *
 * It is an invoice ITEM and not a charge: pending items are swept onto the next
 * invoice the subscription generates, so the platform never holds a card
 * off-session and never has to reconcile a standalone payment against a
 * subscription period.
 *
 * `idempotencyKey` is required, not optional. This is called from a sweep, sweeps
 * retry, and the failure mode of a retried usage charge is billing a customer
 * twice for the same month.
 */
export interface InvoiceItemOpts {
  /** The processor's customer id — `tenants.external_customer_id`. */
  externalCustomerId: string;
  amountCents: number;
  currency: string;
  /** The line as the CUSTOMER reads it. It must name the extension and the units. */
  description: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}
