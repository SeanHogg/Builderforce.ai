/**
 * The superadmin WORKSPACE DETAIL contract — `/api/admin/tenants/:id/{overview,billing/history,margin,teams,refunds}`.
 *
 * One definition for the api routes that build these shapes and the drawer
 * (`frontend/src/components/admin/tenantDetail/*`) that reads them. The constant lists are what the
 * drawer labels from `admin.tenantDetail.*`, so its registry test resolves each against every locale.
 */

/**
 * The prepaid wallets the overview shows, by the purchase kind of the pack that funds each. Spawn
 * builds spend AI credits (its packs fund the same wallet), so it has no line of its own.
 */
export const TENANT_WALLET_KINDS = ['ai_credits', 'api_usd', 'comms_topup', 'replay_pack'] as const;
export type TenantWalletKind = (typeof TENANT_WALLET_KINDS)[number];

export interface TenantOverview {
  tenant: {
    id: number;
    name: string;
    slug: string;
    status: string;
    plan: string;
    /** The plan served right now (trial and billing status applied). */
    effectivePlan: string;
    isPaid: boolean;
    isTrialing: boolean;
    billingStatus: string;
    billingCycle: 'monthly' | 'yearly' | null;
    seatCount: number | null;
    trialEndsAt: string | null;
    billingEmail: string | null;
  };
  /** The frozen pre-2026-12 limits and the superadmin overrides. */
  legacyLimits: { onLegacyLimits: boolean; limitsEffectiveFrom: string | null; tokenDailyLimitOverride: number | null; premiumOverride: boolean };
  stripe: { customerIds: string[]; subscriptionId: string | null };
  wallets: Array<{ kind: TenantWalletKind; balance: number }>;
  /** Null when the workspace was never measured. `capBytes` -1 = unlimited. */
  storage: { usedBytes: number; capBytes: number } | null;
  owners: Array<{ userId: string; email: string; displayName: string | null }>;
}

/** What one billing-history row records. */
export const BILLING_HISTORY_KINDS = [
  'plan_grant', 'pack', 'top_up', 'auto_reload', 'grant', 'refund', 'adjustment', 'usage',
  'subscription_payment', 'one_off_payment', 'invoice',
] as const;
export type BillingHistoryKind = (typeof BILLING_HISTORY_KINDS)[number];

/** The units a ledger clawback is counted in (the ledger denomination). */
export interface RefundClawback {
  denomination: string;
  /** What the payment granted; a refund takes back `refundClawbackUnits(units, refunded, charge)`. */
  units: number;
  /** `pack`: pro rata to the refund. `plan_period`: a FULL refund revokes the unspent rest of the period, pro rata to time left. */
  rule: 'pack' | 'plan_period';
}

export interface BillingHistoryRow {
  id: string;
  source: 'ledger' | 'stripe';
  kind: BillingHistoryKind;
  occurredAt: string;
  /** Ledger rows: the denomination of `amount`. Stripe rows: null (`amount` is cents of `currency`). */
  denomination: string | null;
  amount: number;
  currency: string | null;
  status: string | null;
  refundedCents: number;
  refundable: boolean;
  remainingRefundableCents: number;
  /** The charge or payment intent a refund is issued against. */
  paymentRef: string | null;
  description: string | null;
  /** `usage` rows: the month's debits by reason. */
  debits?: Array<{ reason: string; amount: number }>;
  hostedInvoiceUrl?: string | null;
  clawback?: RefundClawback | null;
}

export interface TenantBillingHistory {
  tenantId: number;
  rows: BillingHistoryRow[];
  /** False when the deployment has no Stripe key (or the workspace no customer): ledger rows only. */
  stripeAvailable: boolean;
}

/** Where a model call's cost was funded: in-app credits, the API wallet, the tenant's own key, or Auto. */
export const AI_COST_CHANNELS = ['credits', 'api', 'byo', 'auto'] as const;
export type AiCostChannel = (typeof AI_COST_CHANNELS)[number];

export interface TenantMarginBreakdownView {
  revenueCents: number;
  aiCostCents: number;
  containerCostCents: number;
  storageCostCents: number;
  paymentFeeCents: number;
  costCents: number;
  marginPct: number | null;
}

export interface TenantMarginReport {
  tenantId: number;
  /** YYYY-MM */
  month: string;
  plan: string;
  billingStatus: string;
  targetPct: 70;
  /** A free or trialing workspace (or one that paid nothing this month): costs only, no margin. */
  costOnly: boolean;
  stripeAvailable: boolean;
  revenue: { chargedCents: number; refundedCents: number; netCents: number; chargeCount: number };
  aiCostByChannel: Array<{ channel: AiCostChannel; costCents: number }>;
  containerMinutes: number;
  storageBytes: number;
  margin: TenantMarginBreakdownView;
}

export interface TenantTeams {
  teams: Array<{
    id: number;
    name: string;
    description: string | null;
    archivedAt: string | null;
    members: Array<{ id: number; kind: string; ref: string; name: string; addedAt: string }>;
  }>;
}

export const REFUND_REASONS = ['duplicate', 'fraudulent', 'requested_by_customer'] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];

export interface AdminRefundRequest {
  paymentRef: string;
  /** Omitted = the whole remaining refundable amount. */
  amountCents?: number;
  reason: RefundReason;
  /** Minted once per dialog: the same nonce is the same refund, so a double-click pays once. */
  nonce: string;
}

export interface AdminRefundResult {
  refundId: string;
  status: string;
  amountCents: number;
  paymentRef: string;
}

export const ADMIN_REFUND_ERROR_CODES = [
  'payments_unavailable', 'payment_not_found', 'payment_not_owned', 'not_refundable', 'amount_exceeds_refundable', 'invalid_amount',
] as const;
export type AdminRefundErrorCode = (typeof ADMIN_REFUND_ERROR_CODES)[number];
