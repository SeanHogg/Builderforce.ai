/**
 * The workspace drawer's label REGISTRY: every key the drawer builds from data (a tab, a wallet,
 * a ledger denomination, a history kind, a refund reason or error, a cost channel, a role) under
 * `admin.tenantDetail.*`. Data in, key out — ONE place, so the registry test resolves every key
 * against every locale and no component spells a key from a string it was handed.
 */
import {
  ADMIN_REFUND_ERROR_CODES,
  AI_COST_CHANNELS,
  BILLING_HISTORY_KINDS,
  REFUND_REASONS,
  TENANT_WALLET_KINDS,
} from '@builderforce/operations-contract';
import { TENANT_DETAIL_TABS } from './useOpenTenantDetail';

/** The i18n namespace every key below is relative to. */
export const TENANT_DETAIL_NAMESPACE = 'admin.tenantDetail';

/** Ledger denominations a history row can carry, and whether its unit is US cents. */
export const LEDGER_DENOMINATIONS: Readonly<Record<string, { cents: boolean }>> = {
  usd_cents: { cents: true },
  points: { cents: false },
  ai_credits: { cents: false },
  campaign_credits: { cents: false },
  comm_credits: { cents: true },
  extension_units: { cents: false },
  replay_recordings: { cents: false },
  container_minutes: { cents: false },
  api_usd: { cents: true },
};

/** Which ledger denomination each overview wallet holds. */
export const WALLET_DENOMINATION: Readonly<Record<(typeof TENANT_WALLET_KINDS)[number], string>> = {
  ai_credits: 'ai_credits',
  api_usd: 'api_usd',
  comms_topup: 'comm_credits',
  replay_pack: 'replay_recordings',
};

/** Stripe charge / invoice statuses a history row can carry. */
export const HISTORY_STATUSES = ['succeeded', 'pending', 'failed', 'refunded', 'paid', 'open', 'draft', 'void', 'uncollectible'] as const;
/** The charge reasons a spend records (`chargeFor` lines); anything else reads as `other`. */
export const DEBIT_REASONS = ['tokens', 'request_fee', 'byo_service_fee', 'savings_share', 'container_minutes', 'other'] as const;

export const BILLING_STATUSES = ['none', 'pending', 'active', 'trialing', 'past_due', 'cancelled'] as const;
export const PLAN_IDS = ['free', 'pro', 'teams'] as const;
export const MEMBER_ROLES = ['owner', 'manager', 'developer', 'contributor', 'viewer'] as const;
export const TEAM_MEMBER_KINDS = ['human', 'cloud_agent', 'host_agent'] as const;

const known = (list: readonly string[], value: string): boolean => list.includes(value);

export const tabLabelKey = (tab: string) => `tabs.${tab}`;
export const walletLabelKey = (kind: string) => `overview.wallet.${kind}`;
export const denominationKey = (denomination: string) =>
  denomination in LEDGER_DENOMINATIONS ? `denomination.${denomination}` : 'denomination.other';
export const historyKindKey = (kind: string) => `billing.kind.${kind}`;
export const historyStatusKey = (status: string) =>
  known(HISTORY_STATUSES, status) ? `billing.status.${status}` : 'billing.status.other';
export const debitReasonKey = (reason: string) => `billing.reason.${known(DEBIT_REASONS, reason) ? reason : 'other'}`;
export const refundReasonKey = (reason: string) => `refund.reason.${reason}`;
export const refundErrorKey = (code: string) =>
  known(ADMIN_REFUND_ERROR_CODES, code) ? `refund.error.${code}` : 'refund.error.generic';
export const channelKey = (channel: string) => `costs.channel.${channel}`;
export const billingStatusKey = (status: string) =>
  known(BILLING_STATUSES, status) ? `overview.billingStatus.${status}` : 'overview.billingStatus.other';
export const planKey = (plan: string) => (known(PLAN_IDS, plan) ? `overview.plan.${plan}` : 'overview.plan.other');
export const roleKey = (role: string) => (known(MEMBER_ROLES, role) ? `members.role.${role}` : 'members.role.other');
export const teamMemberKindKey = (kind: string) =>
  known(TEAM_MEMBER_KINDS, kind) ? `members.kind.${kind}` : 'members.kind.other';

/** Every key the registry can produce, relative to {@link TENANT_DETAIL_NAMESPACE}. */
export function tenantDetailRegistryKeys(): string[] {
  return [
    ...TENANT_DETAIL_TABS.map(tabLabelKey),
    ...TENANT_WALLET_KINDS.map(walletLabelKey),
    ...Object.keys(LEDGER_DENOMINATIONS).map(denominationKey), denominationKey('?'),
    ...BILLING_HISTORY_KINDS.map(historyKindKey),
    ...HISTORY_STATUSES.map(historyStatusKey), historyStatusKey('?'),
    ...DEBIT_REASONS.map(debitReasonKey),
    ...REFUND_REASONS.map(refundReasonKey),
    ...ADMIN_REFUND_ERROR_CODES.map(refundErrorKey), refundErrorKey('?'),
    ...AI_COST_CHANNELS.map(channelKey),
    ...BILLING_STATUSES.map(billingStatusKey), billingStatusKey('?'),
    ...PLAN_IDS.map(planKey), planKey('?'),
    ...MEMBER_ROLES.map(roleKey), roleKey('?'),
    ...TEAM_MEMBER_KINDS.map(teamMemberKindKey), teamMemberKindKey('?'),
  ];
}
