/**
 * The margin overview — what each paid plan earns against what serving it costs, this month, from
 * the platform's OWN data only (no vendor billing API): the published pricing document for revenue,
 * `llm_usage_log` for model spend, the container-minutes ledger, the per-tenant storage measurement,
 * and the card-processing fee rule. Cached for 15 minutes; the page reads it, nothing else does.
 *
 *   computeMargin       pure: the inputs in, the plan lines and the tenants under target out
 *   loadMarginOverview  the cached reader that gathers the inputs and calls it
 *
 * Revenue is monthly-equivalent (a yearly price counts as one twelfth). The `api` line's revenue is
 * the month's API wallet top-ups (the ledger, cash in). The `agenthost` line carries usage cost only:
 * it has no revenue source in our own data yet, so it reads as cost against zero revenue rather than
 * as an invented margin.
 */
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import type { MarginOverview, MarginPlanLine } from '@builderforce/operations-contract';
import type { Env } from '../../env';
import { siblingDatabaseOf, type Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { ledgerEntries, llmUsageLog, tenants } from '../../infrastructure/database/schema';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { queryDatabaseSize } from '../maintenance/databaseSize';
import { storageCeilingBytes } from '../maintenance/storagePressure';
import { resolveUsageDatabase } from '../llm/usageLedger';
import { utcMonthStart } from '../llm/tokenUsage';
import { API_USD, CONTAINER_MINUTES } from '../kernel/denominations';
import { workspaceAccount } from '../kernel/ledgerAccount';
import { latestUsageForTenants } from '../storage/tenantStorageUsageRepository';
import { getPublishedPricing, monthlyPriceOnCycle } from '../tenant/pricingConfiguration';
import {
  CONTAINER_CENTS_PER_MINUTE,
  MAX_TENANTS_BELOW_TARGET,
  PAYMENT_FEE_FIXED_CENTS,
  PAYMENT_FEE_RATE,
  STORAGE_CENTS_PER_GB_MONTH,
  TARGET_MARGIN_PCT,
} from './unitCosts';

const SOURCE = 'application/operations/marginOverview.ts';
export const MARGIN_CACHE_KEY = 'operations:margin:v1';
const CACHE_TTL_SECONDS = 15 * 60;
const BYTES_PER_GB = 1_000_000_000;
const MILLICENTS_PER_CENT = 1000;

type PaidPlan = 'pro' | 'teams';

/** One paying tenant's facts for the month. */
export interface TenantMarginInput {
  tenantId: number;
  name: string;
  plan: PaidPlan;
  revenueCents: number;
  billedYearly: boolean;
  containerMinutes: number;
  storageBytes: number;
}

/** Model spend for a tenant, split by the door the call came in through. */
export interface AiCostRow {
  tenantId: number;
  /** `direct` rides the tenant's own plan; `agenthost` / `api` are their own lines. */
  channel: 'direct' | 'agenthost' | 'api';
  millicents: number;
}

export interface MarginInputs {
  month: string;
  tenants: readonly TenantMarginInput[];
  aiCosts: readonly AiCostRow[];
  databases: MarginOverview['databases'];
  now: Date;
  /** API wallet top-ups this month (cash in): the `api` line's revenue. Absent = none recorded. */
  apiTopUps?: { cents: number; count: number };
}

/** The card fee on one month's revenue: a percentage plus the fixed fee, which a yearly charge spreads over 12 months. */
export function paymentFeeCents(revenueCents: number, billedYearly: boolean): number {
  if (revenueCents <= 0) return 0;
  return Math.round(revenueCents * PAYMENT_FEE_RATE + (billedYearly ? PAYMENT_FEE_FIXED_CENTS / 12 : PAYMENT_FEE_FIXED_CENTS));
}

export function containerCostCents(minutes: number): number {
  return Math.round(minutes * CONTAINER_CENTS_PER_MINUTE);
}

export function storageCostCents(bytes: number): number {
  return Math.round((bytes / BYTES_PER_GB) * STORAGE_CENTS_PER_GB_MONTH);
}

/** Margin as a whole-number-friendly percentage of revenue; `null` when there is no revenue to measure against. */
export function marginPct(revenueCents: number, costCents: number): number | null {
  if (revenueCents <= 0) return null;
  return Math.round(((revenueCents - costCents) / revenueCents) * 1000) / 10;
}

const millicentsToCents = (millicents: number): number => Math.round(millicents / MILLICENTS_PER_CENT);

const emptyLine = (plan: MarginPlanLine['plan']): MarginPlanLine => ({
  plan, revenueCents: 0, aiCostCents: 0, containerCostCents: 0, storageCostCents: 0, paymentFeeCents: 0, marginPct: null,
});

function finish(line: MarginPlanLine): MarginPlanLine {
  const cost = line.aiCostCents + line.containerCostCents + line.storageCostCents + line.paymentFeeCents;
  return { ...line, marginPct: marginPct(line.revenueCents, cost) };
}

/** Pure: the plan lines and the paying tenants below the target margin. */
export function computeMargin(inputs: MarginInputs): MarginOverview {
  const lines = new Map<MarginPlanLine['plan'], MarginPlanLine>(
    (['pro', 'teams', 'agenthost', 'api'] as const).map((plan) => [plan, emptyLine(plan)]),
  );
  const byTenant = new Map(inputs.tenants.map((tenant) => [tenant.tenantId, tenant]));
  const aiByTenant = new Map<number, number>();

  for (const row of inputs.aiCosts) {
    const cents = millicentsToCents(row.millicents);
    aiByTenant.set(row.tenantId, (aiByTenant.get(row.tenantId) ?? 0) + cents);
    if (row.channel !== 'direct') { lines.get(row.channel)!.aiCostCents += cents; continue; }
    const tenant = byTenant.get(row.tenantId);
    if (tenant) lines.get(tenant.plan)!.aiCostCents += cents;
  }

  const below: MarginOverview['tenantsBelowTarget'] = [];
  for (const tenant of inputs.tenants) {
    const line = lines.get(tenant.plan)!;
    const container = containerCostCents(tenant.containerMinutes);
    const storage = storageCostCents(tenant.storageBytes);
    const fee = paymentFeeCents(tenant.revenueCents, tenant.billedYearly);
    line.revenueCents += tenant.revenueCents;
    line.containerCostCents += container;
    line.storageCostCents += storage;
    line.paymentFeeCents += fee;
    const pct = marginPct(tenant.revenueCents, (aiByTenant.get(tenant.tenantId) ?? 0) + container + storage + fee);
    if (pct !== null && pct < TARGET_MARGIN_PCT) {
      below.push({ tenantId: String(tenant.tenantId), name: tenant.name, plan: tenant.plan, marginPct: pct });
    }
  }
  below.sort((a, b) => a.marginPct - b.marginPct);

  // The API line's revenue is what customers paid into the wallet this month; each top-up is its own card charge.
  const topUps = inputs.apiTopUps;
  if (topUps && topUps.cents > 0) {
    const api = lines.get('api')!;
    api.revenueCents += topUps.cents;
    api.paymentFeeCents += Math.round(topUps.cents * PAYMENT_FEE_RATE + topUps.count * PAYMENT_FEE_FIXED_CENTS);
  }

  return {
    month: inputs.month,
    targetPct: TARGET_MARGIN_PCT as 70,
    plans: [...lines.values()].map(finish),
    tenantsBelowTarget: below.slice(0, MAX_TENANTS_BELOW_TARGET),
    databases: [...inputs.databases],
    computedAt: inputs.now.toISOString(),
  };
}

const monthLabel = (now: Date): string => now.toISOString().slice(0, 7);

/** Monthly-equivalent price in cents for one seat of `plan`, from the published pricing. */
async function priceTable(db: Db, env: Env): Promise<Record<PaidPlan, { monthly: number; yearly: number; minimumSeats: number }>> {
  const pricing = await getPublishedPricing(db, env);
  const of = (id: PaidPlan) => {
    const plan = pricing.plans.find((candidate) => candidate.id === id);
    return { monthly: Math.round((plan?.monthly ?? 0) * 100), yearly: Math.round((plan?.yearly ?? 0) * 100), minimumSeats: plan?.minimumSeats ?? 1 };
  };
  return { pro: of('pro'), teams: of('teams') };
}

async function loadPayingTenants(env: Env, db: Db, now: Date): Promise<TenantMarginInput[]> {
  const [rows, prices] = await Promise.all([
    db.select({
      id: tenants.id, name: tenants.name, plan: tenants.plan, cycle: tenants.billingCycle, seats: tenants.seatCount,
    }).from(tenants).where(and(inArray(tenants.plan, ['pro', 'teams']), eq(tenants.billingStatus, 'active'))),
    priceTable(db, env),
  ]);
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [minutes, storage] = await Promise.all([
    containerMinutesByTenant(db, ids, utcMonthStart(now)),
    latestUsageForTenants(env, db, ids),
  ]);
  return rows.map((row) => {
    const plan = row.plan as PaidPlan;
    const price = prices[plan];
    const yearly = row.cycle === 'yearly';
    const perSeat = monthlyPriceOnCycle(price, yearly ? 'yearly' : 'monthly');
    const seats = plan === 'teams' ? Math.max(price.minimumSeats, row.seats ?? 1) : 1;
    return {
      tenantId: row.id,
      name: row.name,
      plan,
      revenueCents: Math.round(perSeat * seats),
      billedYearly: yearly,
      containerMinutes: minutes.get(row.id) ?? 0,
      storageBytes: storage.get(row.id)?.bytes ?? 0,
    };
  });
}

/** Container minutes spent this month per tenant, from the workspace ledger, in ONE grouped statement. */
async function containerMinutesByTenant(db: Db, tenantIds: readonly number[], since: Date): Promise<Map<number, number>> {
  const account = workspaceAccount(0);
  const rows = await db
    .select({ tenantId: ledgerEntries.tenantId, total: sql<string>`coalesce(-sum(${ledgerEntries.amount}), 0)` })
    .from(ledgerEntries)
    .where(and(
      inArray(ledgerEntries.tenantId, [...tenantIds]),
      eq(ledgerEntries.accountKind, account.kind),
      eq(ledgerEntries.denomination, CONTAINER_MINUTES),
      eq(ledgerEntries.entryKind, 'spend'),
      gte(ledgerEntries.occurredAt, since),
    ))
    .groupBy(ledgerEntries.tenantId);
  return new Map(rows.map((row) => [row.tenantId, Math.max(0, Math.round(Number(row.total)))]));
}

/** Model spend this month per tenant and channel, in ONE grouped statement. */
async function loadAiCosts(env: Env, db: Db, since: Date): Promise<AiCostRow[]> {
  const usage = resolveUsageDatabase(env, db);
  const channel = sql<AiCostRow['channel']>`case
    when ${llmUsageLog.tenantApiKeyId} is not null then 'api'
    when ${llmUsageLog.agentHostId} is not null then 'agenthost'
    else 'direct' end`;
  const rows = await usage
    .select({
      tenantId: llmUsageLog.tenantId,
      channel,
      millicents: sql<string>`coalesce(sum(${llmUsageLog.costUsdMillicents}), 0)`,
    })
    .from(llmUsageLog)
    .where(and(gte(llmUsageLog.createdAt, since), isNotNull(llmUsageLog.tenantId)))
    .groupBy(llmUsageLog.tenantId, channel);
  return rows.map((row) => ({ tenantId: row.tenantId as number, channel: row.channel, millicents: Number(row.millicents) }));
}

/** Money paid into API wallets this month: top-ups (grants of kind `topup`, auto-reloads included), in ONE statement. */
async function loadApiTopUps(db: Db, since: Date): Promise<{ cents: number; count: number }> {
  const [row] = await db
    .select({ cents: sql<string>`coalesce(sum(${ledgerEntries.amount}), 0)`, count: sql<string>`count(*)` })
    .from(ledgerEntries)
    // The platform total across every workspace, for the superadmin margin page: the projection is a sum and a count, no tenant row.
    .where(acrossTenants(
      ledgerEntries,
      'platform_admin',
      eq(ledgerEntries.denomination, API_USD),
      eq(ledgerEntries.entryKind, 'grant'),
      sql`${ledgerEntries.metadata}->>'kind' = 'topup'`,
      gte(ledgerEntries.occurredAt, since),
    ));
  return { cents: Math.round(Number(row?.cents ?? 0)), count: Number(row?.count ?? 0) };
}

/** Each distinct Neon project's size against the ceiling; a project that cannot be read is reported and left out. */
async function loadDatabases(env: Env, db: Db): Promise<MarginOverview['databases']> {
  const handles: Array<[MarginOverview['databases'][number]['project'], Db]> = [
    ['core', db], ['operational', siblingDatabaseOf(db, 'operational')], ['apps', siblingDatabaseOf(db, 'apps')],
  ];
  const seen = new Set<Db>();
  const distinct = handles.filter(([, handle]) => !seen.has(handle) && seen.add(handle));
  const capBytes = storageCeilingBytes(env);
  const sizes = await Promise.all(distinct.map(async ([project, handle]) => {
    try {
      return { project, bytes: (await queryDatabaseSize(handle)).totalBytes, capBytes };
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'loadDatabases', level: 'warning', context: { project } });
      return null;
    }
  }));
  return sizes.filter((size): size is NonNullable<typeof size> => size !== null);
}

/** The overview, from the cache when fresh (15 minutes), else computed from our own data. */
export async function loadMarginOverview(env: Env, db: Db, now: Date = new Date()): Promise<MarginOverview> {
  return getOrSetCached(env, MARGIN_CACHE_KEY, async () => {
    const since = utcMonthStart(now);
    const [payingTenants, aiCosts, databases, apiTopUps] = await Promise.all([
      loadPayingTenants(env, db, now),
      loadAiCosts(env, db, since),
      loadDatabases(env, db),
      loadApiTopUps(db, since),
    ]);
    return computeMargin({ month: monthLabel(now), tenants: payingTenants, aiCosts, databases, now, apiTopUps });
  }, { kvTtlSeconds: CACHE_TTL_SECONDS, l1TtlMs: 60_000 });
}
