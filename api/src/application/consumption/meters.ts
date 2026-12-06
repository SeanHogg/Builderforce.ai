/**
 * Consumption-meter framework — ONE snapshot, N meters. Builds every metered
 * resource (AI credits, container minutes, data ingestion, …) into a single uniform shape so the
 * sidebar widget renders them with one card component and a new meter is added
 * here in ONE place, not as a parallel endpoint/widget/type.
 *
 * Each meter reuses its own canonical accountant + plan resolver (no second
 * definition of "usage" or "limit"): credits → creditUsage.ts + resolveAiCreditsMonthly;
 * container minutes → containerMinutesUsage.ts + resolveContainerMinutesMonthly;
 * ingestion → ingestionLedger.ts + resolveIngestionMonthlyBytes. So the number a
 * member SEES here equals the number ENFORCED by the gateway / ingestion gate.
 */

import { eq } from 'drizzle-orm';
import { parseJsonObject } from '../../domain/shared/json';
import { tenants } from '../../infrastructure/database/schema';
import { siblingDatabase, type Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { effectivePlanOf } from '../tenant/tenantPlanSnapshot';
import { effectiveLimitsFrom } from '../../domain/tenant/tenantLimits';
import { resolveAllFeatureEntitlements, type FeatureEntitlementSet } from '../tenant/featureEntitlements';
import { heldCapabilityFeatures } from '../tenant/heldCapabilities';
import { usageSnapshot } from '../replay/replayUsage';
import { dataStorageMeterInput } from '../storage/tenantStorageCap';
import { resolveAiCreditsMonthly, resolveContainerMinutesMonthly, resolveIngestionMonthlyBytes, resolveErrorEventsMonthly, resolveOutboundFetchesMonthly, resolveCloudRunsMonthly, resolveFeedbackSubmissionsMonthly } from '../../domain/tenant/PlanLimits';
import { TenantPlan, TenantBillingStatus } from '../../domain/shared/types';
import { utcDayStart } from '../llm/tokenUsage';
import { dailyTenantIngestionBytes, tenantIngestionBytesByProvider } from '../ingestion/ingestionLedger';
import { dailyTenantErrorEvents } from '../quality/errorEventsLedger';
import { dailyTenantFeedbackSubmissions } from '../feedback/feedbackLedger';
import { dailyTenantOutboundFetches } from '../web/outboundFetchLedger';
import { dailyTenantCloudRuns } from '../runtime/cloudRunLedger';
import { dailyTenantCreditSpend } from '../credits/creditUsage';
import { dailyTenantContainerMinutes } from '../credits/containerMinutesUsage';
import { resolveSuperadminUnlimited } from '../llm/tenantTokenAvailability';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { utcMonthStart, utcNextMonthStart } from '../llm/tokenUsage';
import { DAY_MS } from '../../domain/shared/time';
import { periodSpendSavings, type SpendSavingsSummary } from '../llm/spendSavingsSummary';

// The meter keys, units, order and wire shape are declared ONCE in the shared
// registry — this module only supplies each meter's accountant.
import { knownMeterDefinition, orderMeters, type MeterKey, type MeterSnapshot } from '@builderforce/consumption-contract';

/**
 * Densify a sparse per-day series into one value per elapsed UTC day from
 * `monthStart` through today (inclusive) — zero-filling quiet days so the
 * sparkline x-axis is evenly spaced. Returns `[total, trend]` (the day sum is the
 * meter total, so each meter needs ONE grouped scan, not a sum + a series).
 */
function densifyDaily(sparse: Array<{ day: string; value: number }>, monthStart: Date): [number, number[]] {
  const todayStart = utcDayStart();
  const days = Math.max(1, Math.floor((todayStart.getTime() - monthStart.getTime()) / DAY_MS) + 1);
  const byDay = new Map(sparse.map((r) => [r.day, r.value]));
  const trend = Array.from({ length: days }, (_, i) =>
    byDay.get(new Date(monthStart.getTime() + i * DAY_MS).toISOString().slice(0, 10)) ?? 0,
  );
  const total = sparse.reduce((a, r) => a + r.value, 0);
  return [total, trend];
}

export interface ConsumptionSnapshot {
  period: { start: string; resetsAt: string };
  plan: { effective: TenantPlan; billingStatus: TenantBillingStatus };
  meters: MeterSnapshot[];
  /**
   * Every plan feature resolved for this caller.
   *
   * Rides this snapshot rather than getting an endpoint of its own because the
   * inputs are already here — effective plan, premium override, superadmin — and
   * because the client surfaces that need it (navigation deciding which
   * destinations to show locked) are the same ones already reading the meters.
   * Without it a client can only see `plan.effective`, and turning that into a
   * feature answer means a second evaluator on the client.
   */
  features: FeatureEntitlementSet;
  /**
   * `tenants.settings.replayExcluded` (PRD 33 D9): this workspace's members are never
   * recorded on builderforce.ai. Rides this snapshot because the dogfood loader
   * already reads it for the plan, and the session carries no tenant settings.
   */
  replayExcluded: boolean;
  /**
   * True when every limit above is lifted because the CALLER is a superadmin operator —
   * not because the plan grants it. Without it a superadmin on a Free workspace saw
   * "Free" beside a column of "Unlimited" with nothing saying why.
   */
  limitsLiftedBySuperadmin: boolean;
  /**
   * Spent vs saved over the last 30 days (`spendSavingsSummary`): what AI cost the
   * workspace (platform + own keys at list) and what memory kept off the bill. Rides
   * this snapshot because the Status tab that shows it already reads the meters.
   * Null when the usage database could not be read.
   */
  spendSavings: SpendSavingsSummary | null;
}

/** The cached meter half of the snapshot — everything but the per-caller fields
 *  `getConsumptionSnapshot` adds on top. */
type MeterSnapshotSet = Omit<ConsumptionSnapshot, 'limitsLiftedBySuperadmin' | 'spendSavings'>;

/** Assemble one meter from a raw used/limit pair (-1 limit = unlimited). */
export function makeMeter(key: MeterKey, used: number, limit: number, trend?: number[]): MeterSnapshot {
  const unlimited = limit < 0;
  return {
    key,
    unit: knownMeterDefinition(key).unit as MeterSnapshot['unit'],
    used,
    limit,
    unlimited,
    remaining: unlimited ? -1 : Math.max(0, limit - used),
    percentUsed: unlimited || limit <= 0 ? 0 : Math.min(100, Math.round((used / limit) * 100)),
    ...(trend && trend.length > 0 ? { trend } : {}),
  };
}

/** Every meter's monthly allowance (-1 = unlimited). */
export interface MeterLimits {
  aiCredits: number;
  containerMinutes: number;
  ingestion: number;
  errorEvents: number;
  outboundFetches: number;
  cloudRuns: number;
  feedbackSubmissions: number;
}

/**
 * Resolve all seven allowances from the SAME inputs the enforcement gates use.
 * Pure, so the "what does this tenant actually get?" rule is testable without a
 * database — and `isSuperadmin` cannot be dropped again without a test failing.
 */
export function resolveMeterLimits(input: {
  effectivePlan: TenantPlan;
  limitsEffectiveFrom?: Date | string | null;
  tenantUsageOverride: number | null;
  isSuperadmin: boolean;
  /** Seats the workspace pays for (at least one): credits and container minutes are per seat. */
  seats?: number;
}): MeterLimits {
  const perSeat = { ...input, seats: input.seats ?? 1 };
  return {
    aiCredits: resolveAiCreditsMonthly(perSeat),
    containerMinutes: resolveContainerMinutesMonthly(perSeat),
    ingestion: resolveIngestionMonthlyBytes(input),
    errorEvents: resolveErrorEventsMonthly(input),
    outboundFetches: resolveOutboundFetchesMonthly(input),
    cloudRuns: resolveCloudRunsMonthly(input),
    feedbackSubmissions: resolveFeedbackSubmissionsMonthly(input),
  };
}

/**
 * The CACHED month-to-date snapshot the sidebar widget reads.
 *
 * 60s read-through: an aggregate scan over append-heavy ledgers that does not need
 * to be to-the-second. Keyed by tenant + calendar month so it rolls over (and
 * resets to 0) automatically at the month boundary — AND by whether the caller is
 * an unlimited superadmin operator, since that changes every limit in the payload.
 * Two entries per tenant at most, so members still share one scan; keying by user
 * instead would multiply the cache for no benefit.
 *
 * The superadmin check is resolved BEFORE the cache, not inside it, for two
 * reasons: it selects the bucket, and it must never be inherited from another
 * caller's entry — a superadmin's unlimited snapshot must not be served to a
 * capped member.
 */
/** The snapshot's cache key for one tenant, month (`YYYY-MM`) and bucket. */
function consumptionSnapshotCacheKey(tenantId: number, monthKey: string, superadmin: boolean): string {
  return `consumption-meter:v7:${tenantId}:${monthKey}:${superadmin ? 'sa' : 'plan'}`;
}

/**
 * Drop this month's cached snapshots (both buckets) after a write the snapshot reads
 * outside its own meters — e.g. `tenants.settings.replayExcluded`.
 */
export async function invalidateConsumptionSnapshot(env: Env | undefined, tenantId: number, now: Date = new Date()): Promise<void> {
  const monthKey = utcMonthStart(now).toISOString().slice(0, 7);
  await Promise.all([
    invalidateCached(env, consumptionSnapshotCacheKey(tenantId, monthKey, false)),
    invalidateCached(env, consumptionSnapshotCacheKey(tenantId, monthKey, true)),
  ]);
}

export async function getConsumptionSnapshot(
  db: Db,
  env: Env,
  tenantId: number,
  actingUserId: string | null,
): Promise<ConsumptionSnapshot> {
  const monthStart = utcMonthStart();
  const monthEnd = utcNextMonthStart();
  const monthKey = monthStart.toISOString().slice(0, 7); // YYYY-MM
  const isSuperadmin = await resolveSuperadminUnlimited(db, tenantId, { actingUserId }, env);
  // Two cached reads side by side: the meters (60s) and the 30-day spend & savings
  // (hourly) — different freshness, one response.
  const [snapshot, spendSavings] = await Promise.all([
    getOrSetCached(
      env,
      consumptionSnapshotCacheKey(tenantId, monthKey, isSuperadmin),
      () => buildConsumptionSnapshot(db, tenantId, monthStart, monthEnd, env, { actingIsSuperadmin: isSuperadmin }),
      { kvTtlSeconds: 60, l1TtlMs: 30_000 },
    ),
    periodSpendSavings(env, db, tenantId).catch(() => null),
  ]);
  return { ...snapshot, limitsLiftedBySuperadmin: isSuperadmin, spendSavings };
}

/**
 * Build the full consumption snapshot for a tenant over the given calendar month.
 * One tenant read + each meter's window-sum, fanned out in parallel.
 */
export async function buildConsumptionSnapshot(
  db: Db,
  tenantId: number,
  monthStart: Date,
  monthEnd: Date,
  env?: Env,
  /** The signed-in principal, so a SUPERADMIN operating a tenant they are not a
   *  member of sees the unlimited allowance the gate actually grants them. */
  acting?: { actingUserId?: string | null; actingIsSuperadmin?: boolean },
): Promise<MeterSnapshotSet> {
  const ingestionDb = siblingDatabase(env, db, 'operational');
  const [creditsDaily, containerMinutesDaily, ingestionDaily, ingestionByProvider, errorEventsDaily, outboundFetchesDaily, cloudRunsDaily, feedbackSubmissionsDaily, tenantRows] = await Promise.all([
    dailyTenantCreditSpend(db, tenantId, monthStart),
    dailyTenantContainerMinutes(db, tenantId, monthStart),
    dailyTenantIngestionBytes(ingestionDb, tenantId, monthStart),
    tenantIngestionBytesByProvider(ingestionDb, tenantId, monthStart),
    dailyTenantErrorEvents(db, tenantId, monthStart),
    dailyTenantOutboundFetches(db, tenantId, monthStart),
    dailyTenantCloudRuns(db, tenantId, monthStart),
    dailyTenantFeedbackSubmissions(db, tenantId, monthStart),
    db
      .select({
        seatCount: tenants.seatCount,
        plan: tenants.plan,
        billingStatus: tenants.billingStatus,
        trialEndsAt: tenants.trialEndsAt,
        tenantUsageOverride: tenants.tenantUsageOverride,
        limitsEffectiveFrom: tenants.limitsEffectiveFrom,
        planChangeNotifiedAt: tenants.planChangeNotifiedAt,
        createdAt: tenants.createdAt,
        premiumOverride: tenants.premiumOverride,
        settings: tenants.settings,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1),
  ]);

  const tenantRow = tenantRows[0];
  const billingStatus = (tenantRow?.billingStatus ?? 'none') as TenantBillingStatus;
  const effectivePlan = effectivePlanOf(tenantRow ?? null);
  const override = tenantRow?.tenantUsageOverride ?? null;
  // The stamp the gates read: the row's own, or the pre-cutover default (see `effectiveLimitsFrom`).
  const limitsFrom = effectiveLimitsFrom(tenantRow);
  const limitsFromIso = limitsFrom == null ? null : new Date(limitsFrom).toISOString();

  // A SUPERADMIN operator is never capped. Resolving limits here without that
  // authority made this snapshot disagree with what is actually enforced: the
  // operator was shown plain free-plan caps against real usage — "559,139,119 /
  // 50,000 · 0 left" — while every turn sailed through the gate. The meter is the
  // number members (and chat diagnostics) READ, so it resolves through the SAME
  // rule the gate uses, acting principal included.
  const isSuperadmin = await resolveSuperadminUnlimited(db, tenantId, acting, env);

  // The credit and container-minute allowances scale with the seats the workspace pays for.
  const seats = Math.max(1, tenantRow?.seatCount ?? 1);

  const {
    aiCredits: aiCreditsLimit,
    containerMinutes: containerMinutesLimit,
    ingestion: ingestionLimit,
    errorEvents: errorEventsLimit,
    outboundFetches: outboundFetchesLimit,
    cloudRuns: cloudRunsLimit,
    feedbackSubmissions: feedbackSubmissionsLimit,
  } = resolveMeterLimits({ effectivePlan, limitsEffectiveFrom: limitsFrom, tenantUsageOverride: override, isSuperadmin, seats });

  // Every meter comes back per-day; the month-to-date total is the day sum (one
  // grouped scan per meter does the work of the old single-total query) and the
  // dense series powers each meter's sparkline.
  const [creditsUsed, creditsTrend] = densifyDaily(creditsDaily, monthStart);
  const [containerMinutesUsed, containerMinutesTrend] = densifyDaily(containerMinutesDaily, monthStart);
  const [ingestionUsed, ingestionTrend] = densifyDaily(ingestionDaily, monthStart);
  const [errorEventsUsed, errorEventsTrend] = densifyDaily(errorEventsDaily, monthStart);
  const [outboundFetchesUsed, outboundFetchesTrend] = densifyDaily(outboundFetchesDaily, monthStart);
  const [cloudRunsUsed, cloudRunsTrend] = densifyDaily(cloudRunsDaily, monthStart);
  const [feedbackSubmissionsUsed, feedbackSubmissionsTrend] = densifyDaily(feedbackSubmissionsDaily, monthStart);

  // Insights recordings (PRD 33 D4) — only for a workspace that installed Insights, and
  // from the SAME wallet snapshot ingest enforces (`replay/replayUsage`): used this
  // month against free allowance + credits. Never superadmin-unlimited (D17).
  const heldFeatures = await heldCapabilityFeatures(env, db, tenantId);
  const replayUsage = heldFeatures.includes('sessionReplay')
    ? await usageSnapshot(env, db, tenantId)
    : null;
  const replayExcluded = parseJsonObject<{ replayExcluded?: unknown }>(tenantRow?.settings).replayExcluded === true;
  // The storage snapshot: the guard's own cap against the newest `tenant_storage_usage` row.
  const dataStorage = await dataStorageMeterInput(db, tenantId, env, { effectivePlan, limitsEffectiveFrom: limitsFromIso, tenantUsageOverride: override, isSuperadmin });

  return {
    period: { start: monthStart.toISOString(), resetsAt: monthEnd.toISOString() },
    plan: { effective: effectivePlan, billingStatus },
    // Same three inputs the per-route gates use, fanned over the ONE pure
    // evaluator — so a client can never disagree with what a route enforces.
    features: resolveAllFeatureEntitlements({
      effectivePlan,
      limitsEffectiveFrom: limitsFromIso,
      premiumOverride: tenantRow?.premiumOverride ?? false,
      isSuperadmin,
      // Capability licences (Insights) are part of what the gate grants, so the
      // client's feature map carries them too — displayed == enforced.
      heldFeatures,
    }),
    replayExcluded,
    // Emitted in registry order — the registry, not this list, owns the sequence.
    meters: orderMeters([
      makeMeter('ai_credits', creditsUsed, aiCreditsLimit, creditsTrend),
      makeMeter('container_minutes', containerMinutesUsed, containerMinutesLimit, containerMinutesTrend),
      makeMeter('cloud_runs', cloudRunsUsed, cloudRunsLimit, cloudRunsTrend),
      { ...makeMeter('ingestion', ingestionUsed, ingestionLimit, ingestionTrend), breakdown: ingestionByProvider },
      ...(dataStorage ? [makeMeter('data_storage', dataStorage.used, dataStorage.limit)] : []),
      makeMeter('error_events', errorEventsUsed, errorEventsLimit, errorEventsTrend),
      makeMeter('outbound_fetches', outboundFetchesUsed, outboundFetchesLimit, outboundFetchesTrend),
      makeMeter('feedback_submissions', feedbackSubmissionsUsed, feedbackSubmissionsLimit, feedbackSubmissionsTrend),
      ...(replayUsage ? [makeMeter('replay_recordings', replayUsage.used, replayUsage.limit)] : []),
    ]),
  };
}
