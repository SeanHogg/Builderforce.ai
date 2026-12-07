/**
 * ONE WORKSPACE'S MARGIN FOR A MONTH — the drawer's Costs tab.
 *
 * Revenue is what the processor ACTUALLY charged the workspace's customers in the month
 * (subscriptions, packs, top-ups), less what was refunded on those charges — not the price list
 * the platform strip uses. Costs are the strip's own: model spend from `llm_usage_log` (split by
 * who funded the call), container minutes and storage at the unit costs, and the card fee per
 * charge. The arithmetic is `computeTenantMargin`, the SAME function the strip runs per tenant.
 *
 * A free or trialing workspace (or one that paid nothing this month) is reported cost-only.
 */
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { millicentsToCents } from '@builderforce/spend-contract';
import type { AiCostChannel, TenantMarginReport } from '@builderforce/operations-contract';
import { AI_COST_CHANNELS } from '@builderforce/operations-contract';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { llmUsageLog, tenants } from '../../../infrastructure/database/schema';
import type { StripePaymentFacts } from '../../../infrastructure/payment/stripeTenantPayments';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { servedByAuto } from '../../brain/messageTurnCredits';
import { statementMonthBounds } from '../../billing/apiWallet/apiStatement';
import { resolveUsageDatabase } from '../../llm/usageLedger';
import { computeTenantMargin, containerMinutesByTenant } from '../../operations/marginOverview';
import { TARGET_MARGIN_PCT } from '../../operations/unitCosts';
import { getTenantStorageUsage } from '../../storage/tenantStorageUsageRepository';
import { tenantBillingState } from '../adminTenantBilling';
import { loadTenantPaymentIdentity, tenantPaymentsGateway } from './tenantPaymentIdentity';

const SOURCE = 'application/admin/tenantDetail/tenantMargin.ts';

/** One grouped usage bucket: the markers that decide who funded it, and its cost. */
export interface UsageCostBucket {
  apiKey: boolean;
  byo: boolean;
  autoRouted: boolean | null;
  model: string;
  millicents: number;
}

/** Who funded a call: an API key → `api`; the tenant's own key → `byo`; Auto → `auto`; else in-app `credits`. */
export function aiCostChannelOf(bucket: UsageCostBucket): AiCostChannel {
  if (bucket.apiKey) return 'api';
  if (bucket.byo) return 'byo';
  if (servedByAuto(bucket)) return 'auto';
  return 'credits';
}

/** Pure: cost per channel in cents, every channel present (zero when unused). */
export function aiCostByChannel(buckets: readonly UsageCostBucket[]): TenantMarginReport['aiCostByChannel'] {
  const millicents = new Map<AiCostChannel, number>(AI_COST_CHANNELS.map((channel) => [channel, 0]));
  for (const bucket of buckets) {
    const channel = aiCostChannelOf(bucket);
    millicents.set(channel, (millicents.get(channel) ?? 0) + bucket.millicents);
  }
  return AI_COST_CHANNELS.map((channel) => ({ channel, costCents: millicentsToCents(millicents.get(channel) ?? 0) }));
}

/** Pure: the month's revenue from the charges that succeeded, net of their refunds. */
export function chargedRevenue(charges: readonly StripePaymentFacts[]): TenantMarginReport['revenue'] {
  const paid = charges.filter((charge) => charge.status === 'succeeded');
  const chargedCents = paid.reduce((sum, charge) => sum + charge.amountCents, 0);
  const refundedCents = paid.reduce((sum, charge) => sum + charge.amountRefundedCents, 0);
  return { chargedCents, refundedCents, netCents: chargedCents - refundedCents, chargeCount: paid.length };
}

async function loadUsageBuckets(env: Env, db: Db, tenantId: number, window: { start: Date; end: Date }): Promise<UsageCostBucket[]> {
  const apiKey = sql<boolean>`${llmUsageLog.tenantApiKeyId} is not null`;
  const rows = await resolveUsageDatabase(env, db)
    .select({
      apiKey,
      byo: llmUsageLog.byo,
      autoRouted: llmUsageLog.autoRouted,
      model: llmUsageLog.model,
      millicents: sql<string>`coalesce(sum(${llmUsageLog.costUsdMillicents}), 0)`,
    })
    .from(llmUsageLog)
    .where(and(
      eq(llmUsageLog.tenantId, tenantId),
      gte(llmUsageLog.createdAt, window.start),
      lt(llmUsageLog.createdAt, window.end),
    ))
    .groupBy(apiKey, llmUsageLog.byo, llmUsageLog.autoRouted, llmUsageLog.model);
  return rows.map((row) => ({ apiKey: Boolean(row.apiKey), byo: Boolean(row.byo), autoRouted: row.autoRouted, model: row.model, millicents: Number(row.millicents) }));
}

async function loadMonthCharges(env: Env, db: Db, tenantId: number, window: { start: Date; end: Date }): Promise<{ charges: StripePaymentFacts[]; available: boolean }> {
  const gateway = tenantPaymentsGateway(env);
  const identity = await loadTenantPaymentIdentity(db, tenantId);
  if (!gateway || !identity) return { charges: [], available: false };
  try {
    const lists = await Promise.all(identity.customerIds.map((customerId) => gateway.listCharges(customerId, window)));
    const seen = new Set<string>();
    return { charges: lists.flat().filter((charge) => !seen.has(charge.chargeId) && seen.add(charge.chargeId)), available: true };
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'loadMonthCharges', level: 'warning', context: { tenantId } });
    return { charges: [], available: false };
  }
}

/** The report for `month` (`YYYY-MM`); null when the month is malformed or the workspace does not exist. */
export async function loadTenantMargin(env: Env, db: Db, tenantId: number, month: string): Promise<TenantMarginReport | null> {
  const window = statementMonthBounds(month);
  if (!window) return null;
  const [tenant] = await db
    .select({ plan: tenants.plan, billingStatus: tenants.billingStatus, trialEndsAt: tenants.trialEndsAt })
    .from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!tenant) return null;

  const [buckets, minutes, storage, stripe] = await Promise.all([
    loadUsageBuckets(env, db, tenantId, window),
    containerMinutesByTenant(db, [tenantId], window),
    getTenantStorageUsage(env, db, tenantId),
    loadMonthCharges(env, db, tenantId, window),
  ]);
  const byChannel = aiCostByChannel(buckets);
  const revenue = chargedRevenue(stripe.charges);
  const containerMinutes = minutes.get(tenantId) ?? 0;
  const storageBytes = storage?.bytes ?? 0;
  const margin = computeTenantMargin({
    revenueCents: revenue.netCents,
    paymentCharges: revenue.chargeCount,
    aiCostCents: byChannel.reduce((sum, line) => sum + line.costCents, 0),
    containerMinutes,
    storageBytes,
  });
  const state = tenantBillingState(tenant);
  return {
    tenantId,
    month,
    plan: state.effectivePlan,
    billingStatus: tenant.billingStatus,
    targetPct: TARGET_MARGIN_PCT as 70,
    costOnly: !state.isPaid || state.isTrialing || revenue.netCents <= 0,
    stripeAvailable: stripe.available,
    revenue,
    aiCostByChannel: byChannel,
    containerMinutes,
    storageBytes,
    margin,
  };
}
