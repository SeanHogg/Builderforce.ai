import type { Tenant } from '../../domain/tenant/Tenant';
import type { TenantPlan, TenantBillingCycle, TenantBillingStatus } from '../../domain/shared/types';
import { trialDaysRemaining } from '../../domain/tenant/effectivePlan';
import { tenantRoleForListing } from './tenantRoles';

/** One row of "the workspaces this user belongs to". */
export interface TenantListing {
  id: number;
  name: string;
  slug: string;
  role: string;
  status: string;
  defaultAgentHostId: number | null;
  plan: TenantPlan;
  effectivePlan: TenantPlan;
  billingStatus: TenantBillingStatus;
  trialEndsAt: Date | null;
  trialDaysRemaining: number | null;
}

export function toTenantListing(tenant: Tenant, userId: string): TenantListing {
  const member = tenant.getMember(userId);
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    role: tenantRoleForListing(member?.role),
    status: tenant.status,
    defaultAgentHostId: tenant.defaultAgentHostId,
    plan: tenant.plan,
    effectivePlan: tenant.effectivePlan(),
    billingStatus: tenant.billingStatus,
    trialEndsAt: tenant.trialEndsAt,
    trialDaysRemaining: trialDaysRemaining(tenant.billingStatus, tenant.trialEndsAt),
  };
}

/** A workspace's subscription as the billing page reads it. */
export interface TenantSubscriptionView {
  plan: TenantPlan;
  effectivePlan: TenantPlan;
  billingCycle: TenantBillingCycle | null;
  billingStatus: TenantBillingStatus;
  billingEmail: string | null;
  billingPaymentBrand: string | null;
  billingPaymentLast4: string | null;
  billingUpdatedAt: Date | null;
  externalCustomerId: string | null;
  externalSubscriptionId: string | null;
  seatCount: number | null;
  trialEndsAt: Date | null;
  trialDaysRemaining: number | null;
}

export function toSubscriptionView(tenant: Tenant): TenantSubscriptionView {
  return {
    plan: tenant.plan,
    effectivePlan: tenant.effectivePlan(),
    billingCycle: tenant.billingCycle,
    billingStatus: tenant.billingStatus,
    billingEmail: tenant.billingEmail,
    billingPaymentBrand: tenant.billingPaymentBrand,
    billingPaymentLast4: tenant.billingPaymentLast4,
    billingUpdatedAt: tenant.billingUpdatedAt,
    externalCustomerId: tenant.externalCustomerId,
    externalSubscriptionId: tenant.externalSubscriptionId,
    seatCount: tenant.seatCount,
    trialEndsAt: tenant.trialEndsAt,
    trialDaysRemaining: trialDaysRemaining(tenant.billingStatus, tenant.trialEndsAt),
  };
}
