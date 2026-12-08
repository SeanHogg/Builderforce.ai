import type { Tenant } from '../../domain/tenant/Tenant';
import { TenantBillingCycle, TenantPlan } from '../../domain/shared/types';
import type { WebhookEvent } from '../../infrastructure/payment/PaymentProvider';

/**
 * The tenant after a `subscription.activated` / `renewed` / `payment.succeeded` event:
 * the event's fields win, the tenant's existing billing details fill what it omits.
 */
export function tenantActivatedBy(tenant: Tenant, event: WebhookEvent): Tenant {
  const billingCycle = event.billingCycle ?? (tenant.billingCycle ?? TenantBillingCycle.MONTHLY);
  const billingEmail = event.billingEmail ?? tenant.billingEmail ?? '';
  const paymentBrand = event.paymentBrand ?? tenant.billingPaymentBrand ?? 'card';
  const paymentLast4 = event.paymentLast4 ?? tenant.billingPaymentLast4 ?? '';

  return event.targetPlan === TenantPlan.TEAMS
    ? tenant.activateTeamsSubscription({
        seats: event.seats ?? tenant.seatCount ?? 1,
        billingCycle,
        billingEmail,
        billingPaymentBrand: paymentBrand,
        billingPaymentLast4: paymentLast4,
        externalCustomerId: event.externalCustomerId,
        externalSubscriptionId: event.externalSubscriptionId,
      })
    : tenant.activateProSubscription({
        billingCycle,
        billingEmail,
        billingPaymentBrand: paymentBrand,
        billingPaymentLast4: paymentLast4,
        externalCustomerId: event.externalCustomerId,
        externalSubscriptionId: event.externalSubscriptionId,
      });
}
