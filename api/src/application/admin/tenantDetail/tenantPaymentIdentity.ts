/**
 * WHO A WORKSPACE IS AT THE PROCESSOR — the one read every workspace-detail use case starts from.
 *
 * A workspace can hold two Stripe customers: the plan subscription's (`tenants.external_customer_id`)
 * and the card saved at an API top-up for auto-reload (`api_wallet_funding.stripe_customer_id`).
 * Both are "this workspace's money", so history, margin and the refund ownership check read the
 * same set. A pack bought by guest checkout may carry no customer (or a one-off one); its payment
 * is recognised by the tenant id OUR checkout signed into the intent's metadata — only the
 * server writes that metadata ({@link paymentBelongsToTenant}).
 */
import { eq } from 'drizzle-orm';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { apiWalletFunding, tenants } from '../../../infrastructure/database/schema';
import { signedTenantId } from '../../../infrastructure/payment/signedTenantId';
import {
  stripeTenantPayments,
  type StripePaymentFacts,
  type TenantPaymentsGateway,
} from '../../../infrastructure/payment/stripeTenantPayments';

export interface TenantPaymentIdentity {
  tenantId: number;
  name: string;
  customerIds: string[];
}

export async function loadTenantPaymentIdentity(db: Db, tenantId: number): Promise<TenantPaymentIdentity | null> {
  const [[tenant], [funding]] = await Promise.all([
    db.select({ name: tenants.name, customerId: tenants.externalCustomerId }).from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    db.select({ customerId: apiWalletFunding.stripeCustomerId }).from(apiWalletFunding).where(eq(apiWalletFunding.tenantId, tenantId)).limit(1),
  ]);
  if (!tenant) return null;
  const customerIds = [...new Set([tenant.customerId, funding?.customerId].filter((id): id is string => Boolean(id)))];
  return { tenantId, name: tenant.name, customerIds };
}

/** The payment is this workspace's: one of its customers paid it, or our checkout signed its tenant into it. */
export function paymentBelongsToTenant(payment: StripePaymentFacts, identity: TenantPaymentIdentity): boolean {
  if (payment.customerId && identity.customerIds.includes(payment.customerId)) return true;
  return signedTenantId(payment.metadata, 'tenantId', 'buyerTenantId') === identity.tenantId;
}

/** The processor seam for this deployment, or null when it has no Stripe key. */
export const tenantPaymentsGateway = (env: Env): TenantPaymentsGateway | null =>
  env.STRIPE_SECRET_KEY ? stripeTenantPayments(env.STRIPE_SECRET_KEY) : null;
