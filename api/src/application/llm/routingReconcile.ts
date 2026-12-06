/**
 * Rebuilding a routing scope's blob from the durable `run_model_outcomes` table: the window, the
 * recency-decay switch, the grouped outcome aggregate and the reconcile itself. Split out of
 * `routingTable.ts`, which owns the cache reads, the scope ladder and the incremental folds.
 *
 * The cost rule matches the live fold (`routingFold.ts`): a run that reported no cost is UNKNOWN,
 * skipped by `avg` / the weighted mean and counted out of `costN`.
 */

import { and, eq, getTableName, gte, isNotNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { setCached } from '../../infrastructure/cache/readThroughCache';
import { llmActionRatings, runModelOutcomes } from '../../infrastructure/database/schema';
import { runTelemetryDatabase } from '../shared/runTelemetryDatabase';
import { teachesRouting } from '../shared/codingEvidence';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import {
  DECAYED_WINDOW_DAYS,
  decayWeightSql,
  normalizeActionType,
  scopeToken,
  type ActionType,
  type RoutingScope,
} from '@builderforce/learned-routing';
import { isModelRole, type ModelRole } from '@builderforce/agent-tools';
import { isCostLeverOn } from '@builderforce/cost-levers';
import { sortStats, type ActionModelStat, type RoutingTable } from './routingFold';
import { reportCaughtError, reportedFallback } from '../observability/caughtErrorReporter';

/** How far back the reconcile aggregates outcomes — keeps the fact scan bounded as
 *  the table grows and lets stale model preferences age out. */
export const ROUTING_WINDOW_DAYS = 60;

/**
 * Is the routing table built with RECENCY DECAY (cost PRD D3, lever
 * `d3_routing_exploration`)? Decided WITHOUT a tenant on purpose: the blob is a shared
 * artifact (the global scope serves every tenant), so a per-tenant arm would make one
 * blob flip between decayed and plain means depending on whose run folded last. The
 * table therefore decays only while the lever is fully on; request-time exploration is
 * the part that splits by tenant.
 */
export function routingDecayOn(env: unknown): boolean {
  return isCostLeverOn(env, 'd3_routing_exploration', null);
}

/** The stat for `model` under `key`, created empty when absent. Shared by every grain
 *  the reconcile folds (per action, per role). */
function statIn<K extends string>(map: Partial<Record<K, ActionModelStat[]>>, key: K, model: string): ActionModelStat {
  const list = (map[key] ??= []);
  const found = list.find((s) => s.model === model);
  if (found) return found;
  const fresh: ActionModelStat = { model, n: 0, avgScore: 0, mergeRate: 0, avgCostMc: 0, costN: 0, rateLimitRate: 0 };
  list.push(fresh);
  return fresh;
}

/** Copy one grouped outcome aggregate onto its stat. */
export function assignOutcomeAggregate(
  stat: ActionModelStat,
  r: { n: unknown; avgScore: unknown; avgCost: unknown; costN: unknown; mergeRate: unknown; rateLimitRate: unknown; effectiveN?: unknown; costEffectiveN?: unknown },
  nowMs: number,
): void {
  stat.n = Number(r.n) || 0;
  stat.avgScore = Number(r.avgScore) || 0;
  stat.mergeRate = Number(r.mergeRate) || 0;
  // The aggregate skips runs that reported no cost (NULL) and counts the ones that did (`costN`), as
  // the live fold does. A model none of whose runs did has no mean (`costN` 0): the tie-break
  // reads that as no information, and the numeric field holds 0 only to stay a number.
  stat.avgCostMc = Number(r.avgCost) || 0;
  stat.costN = Number(r.costN) || 0;
  stat.rateLimitRate = Number(r.rateLimitRate) || 0;
  if (r.effectiveN != null) {
    stat.effectiveN = Number(r.effectiveN) || 0;
    stat.costEffectiveN = Number(r.costEffectiveN) || 0;
    stat.at = nowMs;
  }
}

/**
 * The cache key of a scope's blob. VERSIONED: the blob's cost fields changed meaning (an unreported cost is
 * skipped, not counted as free; `costN` counts the priced runs), and a live blob folded before that keeps
 * zero-diluted means for as long as it stays warm. A new key makes every scope reconcile once from SQL.
 * Bump the version when the blob's shape or meaning changes again.
 */
export function routingCacheKey(scope: RoutingScope): string {
  return `routing:v2:${scopeToken(scope)}`;
}

function emptyTable(): RoutingTable {
  return { updatedAt: new Date(0).toISOString(), byAction: {} };
}

/**
 * The scope predicate is written INLINE at each statement below rather than behind a
 * `scopeWhere(scope)` helper, deliberately. `check-tenant-scope` reads the STATEMENT,
 * not the local a predicate was assigned from — and so does a reviewer. Hiding "this
 * read crosses every tenant" inside a helper is exactly how a cross-tenant read stops
 * being visible where it matters. Two statements, one branch each, both legible.
 *
 * The GLOBAL branch is a declared `platform_aggregate`: each query is a GROUP BY
 * (action_type, model) selecting only counts and averages, so a returned row names a
 * MODEL and can never identify a tenant.
 */

function windowStart(decay: boolean): Date {
  const days = decay ? DECAYED_WINDOW_DAYS : ROUTING_WINDOW_DAYS;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** The per-model outcome aggregate — ONE definition, selected at both outcome grains
 *  (per action, per role). Plain window means; or, while the table decays, means
 *  weighted by `0.5^(age / half-life)` plus the effective count behind them. */
function outcomeAggregateFor(decay: boolean) {
  const base = {
    model: runModelOutcomes.resolvedModel,
    n: sql<number>`count(*)::int`,
    // Runs that REPORTED a cost: the count behind `avgCost`, which skips the rest (NULL = unknown).
    costN: sql<number>`count(${runModelOutcomes.costUsdMillicents})::int`,
  };
  if (!decay) {
    return {
      ...base,
      avgScore: sql<number>`avg(${runModelOutcomes.score})::float8`,
      avgCost: sql<number>`avg(${runModelOutcomes.costUsdMillicents})::float8`,
      mergeRate: sql<number>`(sum(case when ${runModelOutcomes.merged} then 1 else 0 end)::float8 / count(*))`,
      rateLimitRate: sql<number>`(sum(case when ${runModelOutcomes.rateLimited} then 1 else 0 end)::float8 / count(*))`,
      // Same row shape both ways; NULL = "not decayed", read as absent.
      effectiveN: sql<number | null>`null::float8`,
      costEffectiveN: sql<number | null>`null::float8`,
    };
  }
  const w = sql.raw(decayWeightSql(`"${getTableName(runModelOutcomes)}"."${runModelOutcomes.createdAt.name}"`));
  // The denominator counts only the rows that HAVE a value: a NULL (a cost the run never reported)
  // is unknown, so it must not pull the mean toward zero.
  const weighted = (x: SQL) => sql<number>`(sum(${w} * ${x})::float8 / nullif(sum(case when ${x} is not null then ${w} end), 0)::float8)`;
  return {
    ...base,
    effectiveN: sql<number | null>`sum(${w})::float8`,
    costEffectiveN: sql<number | null>`sum(case when ${runModelOutcomes.costUsdMillicents} is not null then ${w} end)::float8`,
    avgScore: weighted(sql`${runModelOutcomes.score}`),
    avgCost: weighted(sql`${runModelOutcomes.costUsdMillicents}`),
    mergeRate: weighted(sql`(case when ${runModelOutcomes.merged} then 1 else 0 end)`),
    rateLimitRate: weighted(sql`(case when ${runModelOutcomes.rateLimited} then 1 else 0 end)`),
  };
}

/**
 * Rebuild a scope's blob from the durable table with a single grouped query, write
 * it to the cache, and return it. The cold-start backfill AND the drift-repair path.
 * Best-effort: on any DB error returns (and caches) an empty table so a read never
 * throws — the router then just keeps the static order.
 */
export async function reconcileRoutingTable(env: Env, db: Db, scope: RoutingScope): Promise<RoutingTable> {
  let table: RoutingTable;
  try {
    const decay = routingDecayOn(env);
    const nowMs = Date.now();
    const start = windowStart(decay);
    // TWO grouped queries, not a join: a run and a human press are different grains,
    // so joining them in SQL would multiply rows and inflate both counts. They are
    // merged by (action, model) in memory below.
    const outcomeAggregate = outcomeAggregateFor(decay);
    const outcomesDb = runTelemetryDatabase(db);
    // A row the live fold declined (a Creation Canvas run, a run the person stopped, a tenant-quota
    // failure) is telemetry only: no reconcile may re-admit it, or a rebuild would undo that.
    const teaches = teachesRouting;
    const [rows, ratingRows, roleRows] = await Promise.all([
      outcomesDb
        .select({ actionType: runModelOutcomes.actionType, ...outcomeAggregate })
        .from(runModelOutcomes)
        .where(
          scope.kind === 'project' ? and(eq(runModelOutcomes.projectId, scope.id), gte(runModelOutcomes.createdAt, start), teaches)
          : scope.kind === 'tenant' ? scopedToTenant(runModelOutcomes, scope.id, and(gte(runModelOutcomes.createdAt, start), teaches))
          : acrossTenants(runModelOutcomes, 'platform_aggregate', and(gte(runModelOutcomes.createdAt, start), teaches)),
        )
        .groupBy(runModelOutcomes.actionType, runModelOutcomes.resolvedModel),
      db
        .select({
          actionType: llmActionRatings.actionType,
          model: llmActionRatings.resolvedModel,
          up: sql<number>`count(*) FILTER (WHERE ${llmActionRatings.rating} = 1)::int`,
          down: sql<number>`count(*) FILTER (WHERE ${llmActionRatings.rating} = -1)::int`,
        })
        .from(llmActionRatings)
        .where(
          scope.kind === 'project' ? and(eq(llmActionRatings.projectId, scope.id), gte(llmActionRatings.createdAt, start))
          : scope.kind === 'tenant' ? scopedToTenant(llmActionRatings, scope.id, gte(llmActionRatings.createdAt, start))
          : acrossTenants(llmActionRatings, 'platform_aggregate', gte(llmActionRatings.createdAt, start)),
        )
        .groupBy(llmActionRatings.actionType, llmActionRatings.resolvedModel)
        // A dead rating table must not cost the router its outcome ranking.
        .catch(reportedFallback([] as Array<{ actionType: string; model: string; up: number; down: number }>, { source: 'application/llm/routingReconcile.ts', operation: 'reconcileRoutingTable.ratings' })),
      // The same outcomes by the ROLE their model played — a third grain, and only the
      // rows that recorded one (1169); an unknown role is not evidence about any role.
      outcomesDb
        .select({ role: runModelOutcomes.role, ...outcomeAggregate })
        .from(runModelOutcomes)
        .where(
          scope.kind === 'project' ? and(eq(runModelOutcomes.projectId, scope.id), gte(runModelOutcomes.createdAt, start), isNotNull(runModelOutcomes.role), teaches)
          : scope.kind === 'tenant' ? scopedToTenant(runModelOutcomes, scope.id, and(gte(runModelOutcomes.createdAt, start), isNotNull(runModelOutcomes.role), teaches))
          : acrossTenants(runModelOutcomes, 'platform_aggregate', and(gte(runModelOutcomes.createdAt, start), isNotNull(runModelOutcomes.role), teaches)),
        )
        .groupBy(runModelOutcomes.role, runModelOutcomes.resolvedModel),
    ]);

    const byAction: RoutingTable['byAction'] = {};
    for (const r of rows) {
      assignOutcomeAggregate(statIn(byAction, normalizeActionType(r.actionType), r.model), r, nowMs);
    }
    // A model rated by humans but never scored by a cloud run gets a stat row with
    // `n: 0` — which is correct and load-bearing: for chat and canvas work there IS
    // no run, and refusing to record the model would leave the router blind to the
    // only evidence that exists.
    for (const r of ratingRows) {
      const stat = statIn(byAction, normalizeActionType(r.actionType), r.model);
      stat.ratedUp = Number(r.up) || 0;
      stat.ratedDown = Number(r.down) || 0;
    }
    const byRole: NonNullable<RoutingTable['byRole']> = {};
    for (const r of roleRows) {
      if (isModelRole(r.role)) assignOutcomeAggregate(statIn(byRole, r.role, r.model), r, nowMs);
    }
    for (const action of Object.keys(byAction) as ActionType[]) {
      byAction[action] = sortStats(byAction[action]!);
    }
    for (const role of Object.keys(byRole) as ModelRole[]) {
      byRole[role] = sortStats(byRole[role]!);
    }
    table = { updatedAt: new Date().toISOString(), byAction, byRole };
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/routingReconcile.ts', operation: 'reconcileRoutingTable' });
    table = emptyTable();
  }
  await setCached(env, routingCacheKey(scope), table, { kvTtlSeconds: 86_400, l1TtlMs: 60_000 });
  return table;
}
