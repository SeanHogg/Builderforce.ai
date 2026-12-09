/**
 * Group `billing` — idempotent per month or window, so a late run catches up.
 *
 * Chain: phone-allowance-grant → phone-number-rent (skipped when the grant failed: charging rent
 * against credit the grant failed to top up is exactly what suspends a paid-up number).
 */
import type { OperationDef } from '../operationRegistry';
import { counted, described, tally } from '../operationResult';
import { describeNumberRent, runPhoneNumberRentSweep } from '../../phone/chargeNumberRent';
import { describeAllowanceGrant, runPhoneAllowanceSweep } from '../../phone/grantPhoneAllowance';
import { runExtensionBillingSweep } from '../../developer/extensionBilling';
import { runPendingRedemptionSweep } from '../../points/redeemPoints';
import { MINUTE_MS } from '../../../domain/shared/time';
import { reconcileApiBilling } from '../../billing/apiWallet/reconcileApiBilling';
import { describeReconcileRun, reconcilePeriod } from '../../billing/apiWallet/reconcilePeriod';
import { describeStripeWebhookEvents, ensureStripeWebhookEvents } from '../../billing/paymentWebhook/ensureStripeWebhookEvents';

export const BILLING_OPERATIONS: readonly OperationDef[] = [
  {
    key: 'phone-allowance-grant', group: 'billing', mode: 'manual',
    // The allowance the Business Phone subscription was SOLD, granted as communications credit once per
    // calendar month. Keyed on the month, so it is self-healing and idempotent however often it runs.
    description: 'Grant the monthly communications allowance included in every active Business Phone subscription, priced at the published overage rates.',
    run: async ({ env, db }) => described(describeAllowanceGrant(await runPhoneAllowanceSweep(db, env))),
  },
  {
    key: 'phone-number-rent', group: 'billing', mode: 'manual', after: 'phone-allowance-grant', skipIfAfterFailed: true,
    // `purchaseNumber` charges the FIRST month and nothing else ever charges again. Idempotent per number
    // per month, so a month the operator missed is charged when it next runs.
    description: 'Charge monthly rent on every provisioned phone number, suspending a number whose workspace has run out of communications credit and reactivating it when they top up.',
    run: async ({ env, db }) => described(describeNumberRent(await runPhoneNumberRentSweep(db, env))),
  },
  {
    key: 'extension-billing', group: 'billing', mode: 'manual',
    // A metered window is thirty days long and the watermark IS the schedule (see `extensionBilling`), so
    // a run that closes nothing is a bounded indexed read and nothing else.
    description: "Close each paid extension install's metered period: price the usage, invoice the tenant, credit the publisher.",
    // `uninvoiced` is reported even when it is the only thing that happened: a period that priced and
    // credited but could not reach an invoice is money somebody owes with no line asking for it.
    run: async ({ env, db }) => tally(await runExtensionBillingSweep(env, Date.now(), { db }), ['considered', 'closed', 'billedCents', 'uninvoiced']),
  },
  {
    key: 'billing-reconcile', group: 'billing', mode: 'manual',
    // Read-only: compares what the ledger took against what the vendors billed, for the calendar month so far.
    description: "Compare this month's API ledger debits with what the vendors billed, flag any provider drifting more than 2%, and list API usage rows that have no debit.",
    run: async ({ env, db }) => {
      const now = new Date();
      const period = reconcilePeriod(now);
      return described(describeReconcileRun(await reconcileApiBilling(env, db, period), period, now));
    },
  },
  {
    key: 'stripe-webhook-events', group: 'billing', mode: 'manual',
    // Replaces the Stripe-console step. Only ever ADDS event types to the one endpoint that points at
    // this API's payment webhook; with zero or several matches it changes nothing and fails the run so
    // the operator sees why. A Stripe write, so the operator confirms before running it.
    description: "Enable on this API's Stripe webhook endpoint every event type the webhook handler acts on (invoice.paid, charge.refunded, charge.dispute.closed, ...), without removing any.",
    dispatches: true,
    available: (env) => Boolean(env.STRIPE_SECRET_KEY),
    run: async ({ env }) => {
      const outcome = await ensureStripeWebhookEvents(env);
      const summary = describeStripeWebhookEvents(outcome);
      if (outcome.status === 'no-endpoint' || outcome.status === 'ambiguous' || outcome.status === 'disabled') throw new Error(summary ?? outcome.status);
      return { summary: summary ?? 'every handled event type is already enabled', detail: outcome };
    },
  },
  {
    key: 'points-redemption-retry', group: 'billing', mode: 'lazy', triggeredBy: 'api/src/application/points/redeemPoints.ts', minIntervalMs: 10 * MINUTE_MS,
    // Finishes redemptions whose points were debited but whose reward never landed: the rewards view and
    // the next redemption retry them.
    description: 'Retry point redemptions stuck `pending` past ten minutes so a debited reward always lands.',
    run: async ({ env, db }) => {
      const r = await runPendingRedemptionSweep(db, env);
      return counted({ scanned: r.scanned, fulfilled: r.fulfilled });
    },
  },
];
