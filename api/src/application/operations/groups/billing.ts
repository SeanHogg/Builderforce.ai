/**
 * Group `billing` — idempotent per month or window, so a late run catches up.
 *
 * Chain: phone-allowance-grant → phone-number-rent (skipped when the grant failed: charging rent
 * against credit the grant failed to top up is exactly what suspends a paid-up number).
 */
import type { OperationDef } from '../operationRegistry';
import { counted, described, tally } from '../operationResult';
import { describeCreditReconcile, runAiCreditReconcileSweep } from '../../points/reconcileAiCredits';
import { describeNumberRent, runPhoneNumberRentSweep } from '../../phone/chargeNumberRent';
import { describeAllowanceGrant, runPhoneAllowanceSweep } from '../../phone/grantPhoneAllowance';
import { runExtensionBillingSweep } from '../../developer/extensionBilling';
import { runPendingRedemptionSweep } from '../../points/redeemPoints';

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
    key: 'ai-credit-reconcile', group: 'billing', mode: 'manual',
    // The half of the points economy that takes credits AWAY. It settles EVERY unsettled month, so a gap
    // is caught up rather than forgiven.
    description: 'Settle redeemed AI-token credits against the months they were actually spent in, so a granted credit depletes instead of lifting the token cap forever.',
    run: async ({ env, db }) => described(describeCreditReconcile(await runAiCreditReconcileSweep(db, env))),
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
    key: 'points-redemption-retry', group: 'billing', mode: 'lazy', triggeredBy: 'api/src/application/points/redeemPoints.ts',
    // Finishes redemptions whose points were debited but whose reward never landed: the rewards view and
    // the next redemption retry them.
    description: 'Retry point redemptions stuck `pending` past ten minutes so a debited reward always lands.',
    run: async ({ env, db }) => {
      const r = await runPendingRedemptionSweep(db, env);
      return counted({ scanned: r.scanned, fulfilled: r.fulfilled });
    },
  },
];
