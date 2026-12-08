import type {
  TenantId,
  TenantStatus,
  TenantRole,
  TenantPlan,
  TenantBillingCycle,
  TenantBillingStatus,
} from '../shared/types';
import type { SeatKind } from './SeatKind';

export interface TenantMemberProps {
  userId: string;
  role: TenantRole;
  isActive: boolean;
  joinedAt: Date;
  /** Whether this membership occupies a paid seat or is a canvas guest.
   *  See `domain/tenant/SeatKind.ts` — the seat tally reads it. */
  seatKind: SeatKind;
}

/** The persisted shape of the {@link Tenant} aggregate (`reconstitute` in, `toPlain` out). */
export interface TenantProps {
  id: TenantId;
  name: string;
  slug: string;
  status: TenantStatus;
  defaultAgentHostId: number | null;
  plan: TenantPlan;
  billingCycle: TenantBillingCycle | null;
  billingStatus: TenantBillingStatus;
  billingEmail: string | null;
  billingPaymentBrand: string | null;
  billingPaymentLast4: string | null;
  billingUpdatedAt: Date | null;
  /** Provider-assigned customer ID (e.g. Stripe cus_... or Helcim customerCode) */
  externalCustomerId: string | null;
  /** Provider-assigned subscription ID (e.g. Stripe sub_... or Helcim transactionId) */
  externalSubscriptionId: string | null;
  /** Number of paid seats for Teams plan; null for Free/Pro */
  seatCount: number | null;
  /** When the introductory Pro trial ends; null when not (and never) trialing. */
  trialEndsAt: Date | null;
  members: TenantMemberProps[];
  createdAt: Date;
  updatedAt: Date;
}
