/**
 * Data-driven ("from your data") providers for tools that have an objective,
 * telemetry-derived mode in addition to the self-assessment. A tool is offered
 * a data-driven mode purely because an entry exists here for its id — the tool
 * DEFINITION stays pure (no DB). ToolService looks this registry up.
 *
 * Four tools have one:
 *   - `agentic-maturity`     — DORA, cycle time, rework, run outcomes
 *   - `ticket-role-coverage` — the per-ticket audit ledger
 *   - `dora-quickcheck`      — `deployment_events` + task lead time
 *   - `ai-cost-estimator`    — attributed `llm_usage_log` spend
 *
 * Adding a data mode to another tool is a new entry here, not a change to the
 * generic engine.
 *
 * THE RULE THE LAST TWO EXIST TO KEEP. Both of those tools' `about` copy has
 * always told the reader "sign in to score this from your real data", and for a
 * long time neither could — so the only DORA or cost figure a canvas board could
 * hold was a number the operator typed in, sitting beside their real work and
 * looking equally authoritative. Neither provider defines its own metric: DORA
 * reuses {@link computeDora} (the same collector behind `/api/pmo/rollup`) and
 * cost reads the authoritative `cost_usd_millicents` stamped at write time. A
 * data mode is a second WAY IN to one number, never a second number.
 */
import { and, eq, gte, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { usageDatabaseOf, usageRequestCount } from '../llm/usageLedger';
import { memberMetricsPeriod, deploymentEvents, llmUsageLog, projects, runModelOutcomes, ticketAudits, tasks } from '../../infrastructure/database/schema';
import { codingEvidence } from '../shared/codingEvidence';
import { runTelemetryDatabase } from '../shared/runTelemetryDatabase';
import { computeDora, computeProjectDeliveryMetrics } from '../metrics/workforceMetrics';
import { MILLICENTS_PER_USD } from '../../domain/shared/money';
import { notSystemTask } from '../task/taskScope';
import {
  type DataScoreContext, type QuestionnaireTool, type ToolResult,
  type MaturityDataInputs, type TicketCoverageFigures, type DoraFigures, type AiSpendFigures,
  scoreAgenticMaturityData, scoreTicketRoleCoverage, scoreDoraQuickCheck, scoreAiSpend,
} from '@builderforce/agent-tools/diagnostics';
import { DAY_MS } from '../../domain/shared/time';

/**
 * A data provider, split in two halves — and the split is the whole point.
 *
 * `collect` does the IO: it reads a telemetry WINDOW that will have passed by the
 * time anyone re-reads the run. `score` is pure and turns those figures into
 * prose in ONE language.
 *
 * Before the split, a saved `kind='data'` run stored only the rendered English
 * and there was nothing to re-render from, so a snapshot taken by a German
 * manager read as German to an English teammate forever. Now the figures are
 * persisted as data (see `storedToolResult.ts`) and the chrome is composed at
 * READ time in the reader's language — which is also why the collected figures,
 * not the rendered result, are what the read-through cache holds: one telemetry
 * aggregation now serves all five locales instead of five.
 *
 * When `projectId` is supplied the collection is scoped to that project (sections
 * that cannot be attributed to a project fall back to "insufficient data").
 */
export interface ToolDataProvider {
  collect: (db: Db, tenantId: number, days: number, projectId?: number | null) => Promise<unknown>;
  score: (figures: unknown, ctx: DataScoreContext) => ToolResult;
}

/**
 * Bind a TYPED provider into the type-erased registry.
 *
 * The registry has to be erased — `ToolService` looks a provider up by id and
 * cannot know which figures shape it will get back — but each provider should
 * still be written against its own type. `score`'s parameter is contravariant, so
 * a `ToolDataProvider<DoraFigures>` is genuinely not a `ToolDataProvider<unknown>`
 * and TypeScript is right to refuse it.
 *
 * The one narrowing lives here rather than at four call sites. It is sound
 * because `collect` and `score` are two halves of ONE provider: the payload
 * `score` receives is always the payload this provider's own `collect` produced,
 * or a payload read back out of a run this provider wrote. The read side already
 * defends the remaining case — a stored payload whose shape has since moved on
 * degrades to the run's stored rendering rather than scoring garbage.
 */
function dataProvider<F>(p: {
  collect: (db: Db, tenantId: number, days: number, projectId?: number | null) => Promise<F>;
  score: (figures: F, ctx: DataScoreContext) => ToolResult;
}): ToolDataProvider {
  return { collect: p.collect, score: (figures, ctx) => p.score(figures as F, ctx) };
}

// ── DB aggregation provider ───────────────────────────────────────────────────

function norm01(v: number | null | undefined): number | null {
  if (v == null) return null;
  return v > 1 ? Math.min(1, v / 100) : Math.max(0, v);
}

const collectAgenticMaturity = async (db: Db, tenantId: number, days: number, projectId?: number | null): Promise<MaturityDataInputs> => {
  const since = new Date(Date.now() - days * DAY_MS);
  const forProject = projectId != null;

  // member_metrics_period is a per-member tenant snapshot (no project grain), so
  // when scoped to a project compute delivery live from its tasks (reusing the
  // shared scorer); at tenant grain read the snapshot aggregate.
  const memberAggP = forProject
    ? computeProjectDeliveryMetrics(db, tenantId, projectId!, days).then((p) => [{
        completed: p.completed,
        redo: 0,
        reopen: 0,
        // reworkRate is already (redo+reopen)/completed; carry it through so the
        // back-computed reworkRate below reproduces it exactly.
        rework: p.reworkRate,
        avgCycle: p.avgCycleTimeHours,
        avgHygiene: p.boardHygieneScore,
      }])
    : db.select({
        completed: sql<number>`coalesce(sum(${memberMetricsPeriod.completedCount}), 0)::int`,
        redo: sql<number>`coalesce(sum(${memberMetricsPeriod.redoCount}), 0)::int`,
        reopen: sql<number>`coalesce(sum(${memberMetricsPeriod.reopenCount}), 0)::int`,
        rework: sql<number | null>`null::double precision`,
        avgCycle: sql<number | null>`avg(${memberMetricsPeriod.avgCycleTimeHours})`,
        avgHygiene: sql<number | null>`avg(${memberMetricsPeriod.boardHygieneScore})`,
      }).from(memberMetricsPeriod).where(and(eq(memberMetricsPeriod.tenantId, tenantId), gte(memberMetricsPeriod.periodEnd, since)));

  const [memberAgg, deployAgg, outcomeAgg] = await Promise.all([
    memberAggP,

    db.select({
      total: sql<number>`count(*)::int`,
      failures: sql<number>`count(*) filter (where ${deploymentEvents.isFailure})::int`,
      avgMttrHours: sql<number | null>`avg(extract(epoch from (${deploymentEvents.restoredAt} - ${deploymentEvents.deployedAt})) / 3600.0) filter (where ${deploymentEvents.restoredAt} is not null)`,
    }).from(deploymentEvents).where(and(
      eq(deploymentEvents.tenantId, tenantId),
      gte(deploymentEvents.deployedAt, since),
      ...(forProject ? [eq(deploymentEvents.projectId, projectId!)] : []),
    )),

    runTelemetryDatabase(db).select({
      runs: sql<number>`count(*)::int`,
      avgScore: sql<number | null>`avg(${runModelOutcomes.score})`,
      ciGreen: sql<number>`count(*) filter (where ${runModelOutcomes.ciGreen})::int`,
      merged: sql<number>`count(*) filter (where ${runModelOutcomes.merged})::int`,
    }).from(runModelOutcomes).where(and(
      eq(runModelOutcomes.tenantId, tenantId),
      gte(runModelOutcomes.createdAt, since),
      codingEvidence,
      ...(forProject ? [eq(runModelOutcomes.projectId, projectId!)] : []),
    )),
  ]);

  const m = memberAgg[0]!, d = deployAgg[0]!, o = outcomeAgg[0]!;
  const weeks = Math.max(days / 7, 0.1);
  const completed = Number(m.completed) || 0;
  // Project path supplies reworkRate directly; tenant path back-computes it from
  // the snapshot's redo/reopen sums.
  const reworkRate = m.rework != null
    ? Number(m.rework)
    : completed > 0 ? (Number(m.redo) + Number(m.reopen)) / completed : null;
  const runs = Number(o.runs) || 0;
  const deployTotal = Number(d.total) || 0;

  return {
    delivery: completed > 0 ? { avgCycleTimeHours: m.avgCycle ?? null, reworkRate, completed } : null,
    projectManagement: completed > 0 ? { completed, avgHygiene: norm01(m.avgHygiene ?? null) } : null,
    devops: deployTotal > 0 ? { deploysPerWeek: deployTotal / weeks, changeFailureRate: Number(d.failures) / deployTotal, mttrHours: d.avgMttrHours ?? null, total: deployTotal } : null,
    quality: runs > 0 ? { ciGreenRate: Number(o.ciGreen) / runs, avgScore: o.avgScore ?? null, runs } : null,
    agenticOps: runs > 0 ? { runs, avgScore: o.avgScore ?? null, mergeRate: Number(o.merged) / runs } : null,
  };
};

const agenticMaturityProvider = dataProvider<MaturityDataInputs>({
  collect: collectAgenticMaturity,
  // Every string in this result already came from the tool or the shared chrome,
  // so it needed no copy map of its own — translating the questionnaire had
  // always translated its telemetry twin too.
  score: (figures, ctx) => scoreAgenticMaturityData(figures, ctx.chrome, ctx.tool as QuestionnaireTool),
});

const collectTicketRoleCoverage = async (db: Db, tenantId: number, _days: number, projectId?: number | null): Promise<TicketCoverageFigures> => {
  const forProject = projectId != null;
  const [agg] = await db
    .select({
      total: sql<number>`count(*)::int`,
      flagged: sql<number>`count(*) filter (where ${ticketAudits.status} = 'flagged')::int`,
      withReqs: sql<number>`count(*) filter (where ${ticketAudits.requiredCount} > 0)::int`,
      avgCoverage: sql<number | null>`avg(${ticketAudits.coverage}) filter (where ${ticketAudits.requiredCount} > 0)`,
    })
    .from(ticketAudits)
    .innerJoin(tasks, eq(ticketAudits.taskId, tasks.id))
    .where(and(eq(ticketAudits.tenantId, tenantId), ...(forProject ? [eq(tasks.projectId, projectId!)] : [])));

  return {
    withReqs: Number(agg?.withReqs) || 0,
    flagged: Number(agg?.flagged) || 0,
    avgCoverage: agg?.avgCoverage != null ? Math.round(Number(agg.avgCoverage)) : null,
  };
};

const ticketRoleCoverageProvider = dataProvider<TicketCoverageFigures>({
  collect: collectTicketRoleCoverage,
  score: scoreTicketRoleCoverage,
});

const collectDoraQuickCheck = async (db: Db, tenantId: number, days: number, projectId?: number | null): Promise<DoraFigures> => {
  const dora = await computeDora(db, tenantId, days, projectId ?? undefined);
  return {
    days,
    totalDeployments: dora.totalDeployments,
    deploymentFrequencyPerDay: dora.deploymentFrequencyPerDay,
    leadTimeHours: dora.leadTimeHours,
    changeFailureRatePct: dora.changeFailureRatePct,
    mttrHours: dora.mttrHours,
  };
};

const doraQuickCheckProvider = dataProvider<DoraFigures>({
  collect: collectDoraQuickCheck,
  score: scoreDoraQuickCheck,
});

const collectAiSpend = async (db: Db, tenantId: number, days: number, projectId?: number | null): Promise<AiSpendFigures> => {
  const since = new Date(Date.now() - days * DAY_MS);
  const forProject = projectId != null;

  const [usage] = await usageDatabaseOf(db)
    .select({
      calls: usageRequestCount(),
      millicents: sql<string>`coalesce(sum(${llmUsageLog.costUsdMillicents}), 0)`,
      tokens: sql<string>`coalesce(sum(${llmUsageLog.totalTokens}), 0)`,
      cacheReadTokens: sql<string>`coalesce(sum(${llmUsageLog.cacheReadTokens}), 0)`,
      promptTokens: sql<string>`coalesce(sum(${llmUsageLog.promptTokens}), 0)`,
      byoCalls: sql<number>`COALESCE(SUM(${llmUsageLog.calls}) FILTER (WHERE ${llmUsageLog.byo}), 0)::int`,
      attributedTasks: sql<number>`count(distinct ${llmUsageLog.taskId})::int`,
    })
    .from(llmUsageLog)
    .where(and(
      eq(llmUsageLog.tenantId, tenantId),
      gte(llmUsageLog.createdAt, since),
      ...(forProject ? [eq(llmUsageLog.projectId, projectId!)] : []),
    ));

  const calls = Number(usage?.calls) || 0;

  // Delivered tickets in the same window — the "cost per outcome" the estimator's
  // last recommendation asks for, from the same task table DORA's lead time uses.
  const [delivered] = await db
    .select({ completed: sql<number>`count(*)::int` })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(
      eq(projects.tenantId, tenantId),
      eq(tasks.archived, false),
      gte(tasks.completedAt, since),
      ...(forProject ? [eq(tasks.projectId, projectId!)] : []),
      notSystemTask,
    ));
  return {
    days,
    forProject,
    calls,
    costUsd: Number(usage?.millicents ?? 0) / MILLICENTS_PER_USD,
    tokens: Number(usage?.tokens) || 0,
    promptTokens: Number(usage?.promptTokens) || 0,
    cacheReadTokens: Number(usage?.cacheReadTokens) || 0,
    byoCalls: Number(usage?.byoCalls) || 0,
    attributedTasks: Number(usage?.attributedTasks) || 0,
    completedTickets: Number(delivered?.completed) || 0,
  };
};

const aiCostEstimatorProvider = dataProvider<AiSpendFigures>({
  collect: collectAiSpend,
  score: scoreAiSpend,
});

export const TOOL_DATA_PROVIDERS: Record<string, ToolDataProvider> = {
  'agentic-maturity': agenticMaturityProvider,
  'ticket-role-coverage': ticketRoleCoverageProvider,
  'dora-quickcheck': doraQuickCheckProvider,
  'ai-cost-estimator': aiCostEstimatorProvider,
};

export function hasDataProvider(toolId: string): boolean {
  return toolId in TOOL_DATA_PROVIDERS;
}
