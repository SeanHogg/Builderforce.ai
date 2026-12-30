/**
 * Tenant token-usage accounting — THE single source of truth for "how many
 * text tokens has this tenant used in a window".
 *
 * Both the request-path gate (llmRoutes' daily + monthly caps) AND the read-only
 * consumption meter (consumptionRoutes / sidebar UsageMeter) sum the SAME
 * cache-discounted weight here, so the number a user SEES on the meter is exactly
 * the number that gets ENFORCED. No second, divergent definition of "usage".
 *
 * Cache weighting mirrors the cost tiers: cache_read counts at ~0.1x and
 * cache_creation at ~1.25x, so a tenant with a large cached prefix gets the
 * discount in their budget — not just in the logs.
 */

import { and, eq, gte, lt, notInArray, sql, type SQL } from 'drizzle-orm';
import { llmUsageLog } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { getOrSetCached, peekCached, setCached } from '../../infrastructure/cache/readThroughCache';
import { CACHE_READ_MULTIPLIER, CACHE_CREATION_MULTIPLIER } from './usagePricingRules';
import { clampTokenCount } from './usageTokenSanitize';
import { usageDatabaseOf } from './usageDatabase';
import { MEDIA_PRODUCT_NAMES } from './mediaProducts';

/**
 * Per-row cache-discounted effective text-token weight. Defined ONCE; every
 * window sum reuses this fragment. The `::float8` casts stop Postgres inferring
 * the fractional multipliers as integer (which rejects "0.9"); the caller
 * re-integers the SUM.
 */
const rowWeight: SQL = sql`(
  ${llmUsageLog.totalTokens}
  - (${llmUsageLog.cacheReadTokens} * ${1 - CACHE_READ_MULTIPLIER}::float8)
  + (${llmUsageLog.cacheCreationTokens} * ${CACHE_CREATION_MULTIPLIER - 1}::float8)
)`;

/** Image and video generation each meter against their OWN credit budget
 *  (migration 0131; video seconds) — their rows never consume the text-token cap
 *  (and vice-versa). See `mediaProducts.ts`. */
const notMediaRow = notInArray(llmUsageLog.llmProduct, [...MEDIA_PRODUCT_NAMES]);

/**
 * BYO exemption: a row served by the tenant's OWN provider credential (`byo`)
 * AND produced on the user's own machine (on-prem host or VSIX) is FREE — the
 * tenant paid their own provider — so it NEVER consumes the plan token allowance
 * (migration 0284). A BYO row on the `cloud` (or `web`/`sdk`) surface still
 * counts, so free tenants are charged for cloud-agent usage. Defined ONCE so the
 * request-path cap gate, the availability gate, AND the consumption meter apply
 * the exact same rule — "shown == enforced" holds for BYO too.
 */
const notFreeByoRow: SQL = sql`NOT (${llmUsageLog.byo} AND ${llmUsageLog.surface} IN ('on_prem', 'vsix'))`;

/**
 * OPERATOR-FREE exemption (2026-12-23): the daily token cap bounds OPERATOR SPEND, so a
 * platform-funded row that cost the operator nothing — a FREE-tier pool model, recorded at
 * write time as `cost_usd_millicents = 0` with a KNOWN cost (`cost_source` 'estimated' or
 * 'billed'; `usageCostSource.ts` stamps 'unpriced' when a 0 means "unknown") and not on the
 * paid-overflow / premium path — never consumes it. Free-pool traffic is bounded by request
 * rate instead (`autoRequestsPer5Hours`). A BYO row is not "operator-free" here: its 0 is the
 * tenant's money, and the BYO rule above decides it. A NULL `cost_source` (older rows) counts.
 * Mirrored for one row by {@link isOperatorFreeRow}.
 */
const notOperatorFreeRow: SQL = sql`NOT (
  NOT ${llmUsageLog.byo}
  AND ${llmUsageLog.costUsdMillicents} = 0
  AND COALESCE(${llmUsageLog.costSource} IN ('estimated', 'billed'), false)
  AND NOT ${llmUsageLog.paidOverflow}
  AND NOT ${llmUsageLog.premium}
)`;

/** The single billable-row predicate every usage window reuses: exclude media
 *  rows (own budgets), own-machine BYO rows (free) AND operator-free pool rows. One
 *  definition so no window can drift from the enforced total. */
const billableRow: SQL = and(notMediaRow, notFreeByoRow, notOperatorFreeRow)!;

// Coerce a SQL SUM result (number, or a numeric string from pg/drizzle, or null
// from an empty window) to a non-negative integer via the SAME clamp the billing
// ledger uses ({@link clampTokenCount}) — one definition of "token count floor" so
// the meter and the ledger can't drift. `Number(v ?? 0)` handles the string/null
// coercion clampTokenCount's numeric signature doesn't.
const toInt = (v: unknown): number => clampTokenCount(Number(v ?? 0));

/** The "~4 chars per token" heuristic — defined ONCE in `@builderforce/workload` and
 *  shared with the router, the editor and the on-prem context guards. */
export { estimateTokensFromChars, estimateTokensFromText } from '@builderforce/workload';

/** Start of the current UTC day — the daily-cap reset boundary. */
export function utcDayStart(now: Date = new Date()): Date {
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** Start of the next UTC day — when every daily cap resets (a refusal's `resetsAt`). */
export function utcNextDayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/** Start of the current UTC calendar month — the monthly-allowance window start. */
export function utcMonthStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Start of the next UTC calendar month — when the monthly meter resets to 0. */
export function utcNextMonthStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/** Seconds until the monthly allowance resets (for Retry-After on a monthly cap). */
export function secondsUntilNextUtcMonth(now: Date = new Date()): number {
  return Math.max(1, Math.ceil((utcNextMonthStart(now).getTime() - now.getTime()) / 1000));
}

/**
 * Cache-discounted text-token usage for a tenant since `since` (a single window).
 * Used by the consumption meter.
 */
export async function sumTenantTextTokens(db: Db, tenantId: number, since: Date): Promise<number> {
  const [row] = await usageDatabaseOf(db)
    .select({ used: sql<number>`COALESCE(SUM(${rowWeight}), 0)` })
    .from(llmUsageLog)
    .where(and(eq(llmUsageLog.tenantId, tenantId), gte(llmUsageLog.createdAt, since), billableRow));
  return toInt(row?.used);
}

/**
 * The ONE day+month statement. Month is the outer window; every figure is a FILTER over
 * the same rows, reusing {@link rowWeight} and {@link billableRow}.
 */
async function sumTenantWindowTotals(
  db: Db,
  tenantId: number,
  dayStart: Date,
  monthStart: Date,
  monthEnd: Date | undefined,
): Promise<{ day: number; month: number }> {
  const today = sql`${llmUsageLog.createdAt} >= ${dayStart}`;
  const [row] = await usageDatabaseOf(db)
    .select({
      month: sql<number>`COALESCE(SUM(${rowWeight}) FILTER (WHERE ${billableRow}), 0)`,
      day: sql<number>`COALESCE(SUM(${rowWeight}) FILTER (WHERE ${billableRow} AND ${today}), 0)`,
    })
    .from(llmUsageLog)
    .where(and(
      eq(llmUsageLog.tenantId, tenantId),
      gte(llmUsageLog.createdAt, monthStart),
      ...(monthEnd ? [lt(llmUsageLog.createdAt, monthEnd)] : []),
    ));
  const r = row as Record<string, unknown> | undefined;
  return { day: Number(r?.day ?? 0), month: Number(r?.month ?? 0) };
}

/**
 * Day + month usage in ONE table scan — the request-path gate needs both and a
 * single scan beats two round-trips.
 */
export async function sumTenantTextTokensDayAndMonth(
  db: Db,
  tenantId: number,
  dayStart: Date,
  monthStart: Date,
  /**
   * Exclusive upper bound. Omitted = "up to now", which is what every live gate
   * wants. The AI-credit reconcile sweep settles a month that has ALREADY ENDED
   * and so must bound the window on both sides — and it asks THIS function rather
   * than writing its own sum, because `billableRow` and `rowWeight` are the rule
   * for what counts as a spent token and a second copy of that rule is how the
   * number a sweep settles stops matching the number the gate enforced.
   */
  monthEnd?: Date,
): Promise<{ day: number; month: number }> {
  const t = await sumTenantWindowTotals(db, tenantId, dayStart, monthStart, monthEnd);
  return { day: toInt(t.day), month: toInt(t.month) };
}

// ── Per-request cap totals (cached) ─────────────────────────────────────────────────
//
// The gateway gates every request on today's BILLABLE text tokens (the daily burst guard,
// which bounds operator spend): {@link billableRow} leaves out media, own-machine BYO and
// operator-free pool rows. The figures are ONE statement (see {@link sumTenantWindowTotals}),
// cached per tenant per UTC day, and each logged row adds its own contribution — weighed by
// {@link textTokenWeightOf}, the same rule for one row — to the ISOLATE-LOCAL copy so a cap
// trips on the request after the one that crossed it rather than a cache-TTL later.
//
// Drift bound: an increment never writes KV and never extends the entry's life. The
// value carries `loadedAt`; anything older than TOTALS_MAX_AGE_MS is a miss and reloads
// from the DB SUM. So an isolate misses only what OTHER isolates logged in the last
// ~60 s (KV also allows just one write per second per key, so per-row KV writes were
// both lossy and rejected).

interface TenantUsageTotals {
  dayTokens: number;
  monthTokens: number;
}

/** The cached shape: the totals plus when the DB SUM that seeded them ran. */
type CachedUsageTotals = TenantUsageTotals & { loadedAt: number };

const TOTALS_MAX_AGE_MS = 60_000;
const TOTALS_CACHE = { kvTtlSeconds: 60, l1TtlMs: 15_000 } as const;

export const tenantUsageTotalsCacheKey = (tenantId: number, now: Date = new Date()): string =>
  `tokusage:${tenantId}:${utcDayStart(now).toISOString().slice(0, 10)}`;

const isFresh = (c: CachedUsageTotals | null | undefined, now: number): c is CachedUsageTotals =>
  !!c && typeof c.loadedAt === 'number' && now - c.loadedAt < TOTALS_MAX_AGE_MS;

const stripLoadedAt = ({ loadedAt: _loadedAt, ...totals }: CachedUsageTotals): TenantUsageTotals => totals;

/** Day/month text tokens, from one cached statement. */
export async function getTenantUsageTotals(
  env: Env | undefined,
  db: Db,
  tenantId: number,
): Promise<TenantUsageTotals> {
  const key = tenantUsageTotalsCacheKey(tenantId);
  const load = async (): Promise<CachedUsageTotals> => {
    const t = await sumTenantWindowTotals(db, tenantId, utcDayStart(), utcMonthStart(), undefined);
    return { dayTokens: t.day, monthTokens: t.month, loadedAt: Date.now() };
  };
  const cached = await getOrSetCached<CachedUsageTotals>(env, key, load, TOTALS_CACHE);
  if (isFresh(cached, Date.now())) return stripLoadedAt(cached);
  // A hit older than the reload deadline (a lingering KV copy, or a legacy entry with no
  // `loadedAt`): reload and overwrite — at most one KV write per tenant per ~60 s.
  const reloaded = await load();
  await setCached<CachedUsageTotals>(env, key, reloaded, TOTALS_CACHE);
  return stripLoadedAt(reloaded);
}

/** The fields of a logged usage row that count toward the cap totals. */
export interface UsageRowContribution {
  llmProduct: string;
  totalTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  byo: boolean;
  surface: string;
  /** The row's recorded operator cost and how it was arrived at. Absent = unknown, which counts. */
  costUsdMillicents?: number;
  costSource?: string | null;
  paidOverflow?: boolean;
  premium?: boolean;
}

/** Mirror of {@link notOperatorFreeRow} for ONE row: platform-funded, a KNOWN zero cost, not paid overflow / premium. */
export function isOperatorFreeRow(r: Pick<UsageRowContribution, 'byo' | 'costUsdMillicents' | 'costSource' | 'paidOverflow' | 'premium'>): boolean {
  return !r.byo
    && r.costUsdMillicents === 0
    && (r.costSource === 'estimated' || r.costSource === 'billed')
    && r.paidOverflow !== true
    && r.premium !== true;
}

/** Mirror of {@link rowWeight} + {@link billableRow} for ONE row, so an increment lands
 *  exactly what the SQL sum would have counted. */
export function textTokenWeightOf(r: UsageRowContribution): number {
  if ((MEDIA_PRODUCT_NAMES as readonly string[]).includes(r.llmProduct)) return 0;
  if (r.byo && (r.surface === 'on_prem' || r.surface === 'vsix')) return 0;
  if (isOperatorFreeRow(r)) return 0;
  return r.totalTokens - r.cacheReadTokens * (1 - CACHE_READ_MULTIPLIER) + r.cacheCreationTokens * (CACHE_CREATION_MULTIPLIER - 1);
}

/**
 * Fold a just-logged row into this isolate's copy of the tenant's cached totals. Only a
 * WARM, still-fresh entry is touched: on a cold miss the next load sums the table, which
 * already includes this row, so incrementing a cold read would double count. L1 ONLY and
 * the entry keeps its ORIGINAL reload deadline (`loadedAt + 60 s`) — see the drift note above.
 */
export async function addUsageToTenantTotals(env: Env, tenantId: number, r: UsageRowContribution): Promise<void> {
  const key = tenantUsageTotalsCacheKey(tenantId);
  const cached = await peekCached<CachedUsageTotals>(env, key);
  const now = Date.now();
  if (!isFresh(cached, now)) return;
  const weight = textTokenWeightOf(r);
  // `undefined` env = no KV: the increment lands in this isolate's L1 and nowhere else.
  await setCached<CachedUsageTotals>(undefined, key, {
    dayTokens: cached.dayTokens + weight,
    monthTokens: cached.monthTokens + weight,
    loadedAt: cached.loadedAt,
  }, { l1TtlMs: Math.max(1, cached.loadedAt + TOTALS_MAX_AGE_MS - now) });
}

/** Whole-token day/month figures for the request-path gate (same clamp as the SQL sums). */
export async function getTenantDayMonthTokens(env: Env | undefined, db: Db, tenantId: number): Promise<{ day: number; month: number }> {
  const t = await getTenantUsageTotals(env, db, tenantId);
  return { day: toInt(t.dayTokens), month: toInt(t.monthTokens) };
}

