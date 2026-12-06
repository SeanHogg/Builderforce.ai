import { eq } from 'drizzle-orm';
import { tenants } from '../../../../infrastructure/database/schema';
import { effectivePlanOf } from '../../../tenant/tenantPlanSnapshot';
import { grantPlanCredits } from '../../../credits/planCreditGrant';
import { ack, type WebhookHandler } from '../types';

/**
 * A PLAN SUBSCRIPTION'S INVOICE WAS PAID -> GRANT THE PERIOD'S AI CREDITS.
 *
 * The tenant is resolved from the customer id (the same lookup
 * `TenantService.handleWebhookEvent` uses) and its plan from the EFFECTIVE plan, read
 * fresh from the row: the grant must not be sized by a cached snapshot. Seats come from the
 * invoice line, then the tenant's seat count, then 1.
 *
 * Ordering: Stripe may deliver `invoice.paid` before the checkout event that activates the
 * plan. A paid invoice for a tenant that still reads as Free is therefore answered with a
 * failure so the processor redelivers once the plan has landed; the grant is idempotent on
 * the invoice, so a redelivery after success grants nothing more. An unknown customer is
 * acknowledged (a test event, never ours).
 */
export const grantPlanCreditsHandler: WebhookHandler = async ({ event, env, db }) => {
  try {
    if (!event.invoiceId || !event.periodEnd || !event.externalCustomerId) return ack(false);
    const periodEnd = new Date(event.periodEnd);
    if (Number.isNaN(periodEnd.getTime())) return ack(false);

    const handle = db();
    const [tenant] = await handle
      .select({
        id: tenants.id,
        plan: tenants.plan,
        billingStatus: tenants.billingStatus,
        trialEndsAt: tenants.trialEndsAt,
        seatCount: tenants.seatCount,
      })
      .from(tenants)
      .where(eq(tenants.externalCustomerId, event.externalCustomerId))
      .limit(1);
    if (!tenant) return ack(false);

    const plan = effectivePlanOf(tenant);
    const result = await grantPlanCredits(handle, env, {
      tenantId: tenant.id,
      plan,
      seats: event.seats ?? tenant.seatCount ?? 1,
      invoiceId: event.invoiceId,
      periodEnd,
    });
    if (!result.granted && result.reason === 'no_allowance') {
      throw new Error(`invoice ${event.invoiceId} paid for tenant ${tenant.id} but its effective plan has no AI-credit allowance yet`);
    }
    return ack(result.granted);
  } catch (err) {
    return {
      kind: 'failure',
      message: 'Processing failed',
      cause: err,
      operation: 'grantPlanCredits',
      logMessage: '[webhook] plan credit grant failed:',
    };
  }
};
