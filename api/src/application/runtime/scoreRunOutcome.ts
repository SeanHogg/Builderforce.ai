import { reportCaughtError } from '../observability/caughtErrorReporter';
import { workSupportsRoutingSample, type RunWorkScorecard } from '@builderforce/agent-run';
import { parseJsonObject } from '../../domain/shared/json';
/**
 * Learned Model Routing (PRD 13 §6.4) — the OUTCOME scorer.
 *
 * Fires on every TERMINAL path of a cloud run (worker finalize, durable terminal
 * tick, container fail, cancel) and writes ONE `run_model_outcomes` row joining the
 * run's (action_type, resolved_model) to a composite 0..1 score. Idempotent on
 * `execution_id` (unique index) and best-effort — it must NEVER block or fail a run.
 *
 * The pure {@link computeOutcomeScore} implements D3 and is unit-tested in isolation;
 * `scoreRunOutcome` only gathers the inputs (all of which already exist: executions
 * status, the PR row, the turns' served-weaker flags, llm_usage_log cost/turns, any
 * resolved approval) and persists, then folds the result into the routing-table KV
 * blobs (Welford, no table scan) so the next run's seed reflects it.
 */

import { and, desc, eq, like, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { approvals, executions, pullRequests, tasks, toolAuditEvents, runModelOutcomes } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import {
  foldsIntoRouting,
  normalizeActionType,
  parseRunOutcomeEvidence,
  type NormalizedRunOutcome,
  type OutcomeSource,
  type RunOutcomeEvidence,
  type TerminalStatus,
} from '@builderforce/learned-routing';
import { computeOutcomeScore } from './outcomeScore';
import { runOutcomeTelemetryColumns } from './runOutcomeTelemetryColumns';

// The wire contract owns these two vocabularies (the on-prem host sends them, this
// scorer records them), so they are DEFINED in `@builderforce/learned-routing` and
// only re-exported here for the api callers that already import them from this module.
export type { NormalizedRunOutcome, OutcomeSource, TerminalStatus };
import { classifyRunFailure } from './runFailureReasons';
import { applyOutcomeToRoutingTable } from '../llm/routingTable';
import type { ModelRole } from '@builderforce/agent-tools';
import { WEAKER_SERVED_MARKER } from './cloudAgent/servedWeaker';

/** The role a CLOUD run's outcome scores. The primary loop is the run's coding work
 *  (`pickCloudModel` is called with role 'code'), so its merge/CI/completion outcome is
 *  evidence about the model as a coder. */
const CLOUD_RUN_ROLE: ModelRole = 'code';
import { bumpOutcomesVersion } from '../../infrastructure/cache/readThroughCache';
import { resolveTenantPlan } from '../tenant/tenantPlanSnapshot';
import { lexicalEval } from '../eval/semanticEval';
import { resolveUsageDatabase } from '../llm/usageLedger';
import { resolveRunModel } from './runUsageCost';
import { cloudRunId } from '../../domain/execution/cloudRunId';
import { runTelemetryDatabase } from '../shared/runTelemetryDatabase';
import { EXECUTION_TERMINAL_SET } from '../../domain/shared/terminalStatus';

/** The latest PR row for a task → (merged, ciGreen, closedUnmerged). merged also covers
 *  a merged-by status without an explicit mergedAt timestamp; closedUnmerged is a human
 *  closing the PR without merging (a literal rejection of the deliverable). */
async function resolveTaskPrSignal(db: Db, tenantId: number, taskId: number): Promise<{ merged: boolean; ciGreen: boolean; closedUnmerged: boolean }> {
  try {
    const [row] = await db
      .select({ status: pullRequests.status, mergedAt: pullRequests.mergedAt, buildStatus: pullRequests.buildStatus })
      .from(pullRequests)
      .where(and(eq(pullRequests.taskId, taskId), eq(pullRequests.tenantId, tenantId)))
      .orderBy(sql`${pullRequests.number} is not null desc`, desc(pullRequests.createdAt))
      .limit(1);
    if (!row) return { merged: false, ciGreen: false, closedUnmerged: false };
    const merged = row.status === 'merged' || row.mergedAt != null;
    return {
      merged,
      ciGreen: row.buildStatus === 'success',
      closedUnmerged: !merged && row.status === 'closed',
    };
  } catch {
    return { merged: false, ciGreen: false, closedUnmerged: false };
  }
}

/** Literal tool-use telemetry for a run: total tool calls (category='tool' audit rows
 *  whose result is a JSON tool payload) and how many returned an error (`ok:false`).
 *  ONE grouped query — no per-tool scan. */
async function resolveToolCounts(db: Db, tenantId: number, executionId: number): Promise<{ toolCalls: number; toolErrors: number; work?: RunWorkScorecard }> {
  try {
    const [row] = await db
      .select({
        // Real tool executions stringify a JSON result (`{...}`); auxiliary 'tool'
        // events (policy.blocked / finish.blocked) write plain-text results, excluded.
        calls: sql<number>`count(*) FILTER (WHERE ${toolAuditEvents.category} = 'tool' AND ${toolAuditEvents.result} LIKE '{%')::int`,
        errors: sql<number>`count(*) FILTER (WHERE ${toolAuditEvents.category} = 'tool' AND ${toolAuditEvents.result} LIKE '%"ok":false%')::int`,
        terminalArgs: sql<string | null>`max(${toolAuditEvents.args}) FILTER (WHERE ${toolAuditEvents.toolName} = 'run.outcome')`,
      })
      .from(toolAuditEvents)
      .where(scopedToTenant(toolAuditEvents, tenantId, eq(toolAuditEvents.executionId, executionId), sql`(${toolAuditEvents.category} = 'tool' OR ${toolAuditEvents.toolName} = 'run.outcome')`))
      .limit(1);
    const { work } = parseJsonObject<{ work?: RunWorkScorecard }>(row?.terminalArgs);
    return { toolCalls: Number(row?.calls) || 0, toolErrors: Number(row?.errors) || 0, ...(work ? { work } : {}) };
  } catch {
    return { toolCalls: 0, toolErrors: 0 };
  }
}

/**
 * Was any turn served by a WEAKER model than the run asked for? Each turn decided that when it was recorded
 * (`recordCloudLlmTurn` -> `servedWeakerThanRequested`, the catalog's `isWeakerModel`) and wrote it on its
 * `llm.complete` event; this asks the database whether ANY such event exists - a filter, so no sample of events
 * decides it and no ordering is needed.
 */
async function runWasDegraded(db: Db, tenantId: number, executionId: number): Promise<boolean> {
  try {
    const [hit] = await db
      .select({ id: toolAuditEvents.id })
      .from(toolAuditEvents)
      .where(scopedToTenant(toolAuditEvents, tenantId,
        eq(toolAuditEvents.executionId, executionId),
        eq(toolAuditEvents.toolName, 'llm.complete'),
        like(toolAuditEvents.args, `%${WEAKER_SERVED_MARKER}%`),
      ))
      .limit(1);
    return hit?.id !== undefined;
  } catch (err) {
    reportCaughtError(err, { source: "application/runtime/scoreRunOutcome.ts", operation: "runWasDegraded" });
    return false;
  }
}

/** Human review outcome for a run in ONE query: did a human APPROVE any bubbled-up
 *  action (pins completion to full), and did a human REJECT one (a literal rejection
 *  signal for trait reinforcement)? */
async function resolveApprovalOutcome(db: Db, tenantId: number, executionId: number): Promise<{ approved: boolean; rejected: boolean }> {
  try {
    const [row] = await db
      .select({
        approved: sql<number>`count(*) FILTER (WHERE ${approvals.status} = 'approved')::int`,
        rejected: sql<number>`count(*) FILTER (WHERE ${approvals.status} = 'rejected')::int`,
      })
      .from(approvals)
      .where(scopedToTenant(approvals, tenantId, eq(approvals.executionId, executionId)))
      .limit(1);
    return { approved: (Number(row?.approved) || 0) > 0, rejected: (Number(row?.rejected) || 0) > 0 };
  } catch {
    return { approved: false, rejected: false };
  }
}

const TERMINAL = EXECUTION_TERMINAL_SET;

/**
 * Score ONE terminal cloud run and persist it. Idempotent (unique execution_id): a
 * fresh run inserts the row AND folds the outcome into the routing blobs; a re-score
 * (e.g. the PR merged after the run finished) only UPDATES the mutable outcome fields
 * — it does NOT re-apply the routing increment (the scheduled reconcile repairs any
 * drift). No-ops on a non-terminal/missing execution. Never throws.
 */
export async function scoreRunOutcome(env: Env, db: Db, args: { executionId: number; evidence?: RunOutcomeEvidence }): Promise<void> {
  try {
    const [exec] = await db
      .select({ status: executions.status, taskId: executions.taskId, tenantId: executions.tenantId, cloudAgentRef: executions.cloudAgentRef, result: executions.result, errorMessage: executions.errorMessage })
      .from(executions)
      .where(eq(executions.id, args.executionId))
      .limit(1);
    if (!exec || !TERMINAL.has(exec.status)) return;
    const terminalStatus = exec.status as TerminalStatus;

    const [task] = await db
      .select({ projectId: tasks.projectId, actionType: tasks.actionType, title: tasks.title, description: tasks.description })
      .from(tasks)
      .where(scopedToTenant(tasks, exec.tenantId, eq(tasks.id, exec.taskId)))
      .limit(1);
    const projectId = task?.projectId ?? null;
    const actionType = normalizeActionType(task?.actionType);

    // ── Semantic eval (Layer 6) — inline, zero-cost lexical scoring of the run's
    // deliverable against the task it was asked to do. Drift monitoring reads these
    // over time; the /api/eval surface upgrades to an LLM-as-judge with full context.
    const evalScores = (() => {
      const question = [task?.title, task?.description].filter(Boolean).join('\n').trim();
      const answer = (exec.result ?? '').trim();
      if (!question || !answer) return null;
      return lexicalEval({ question, answer });
    })();

    const usageDb = resolveUsageDatabase(env, db);
    const telemetryDb = runTelemetryDatabase(db);
    const [{ model, steps, costMc }, pr, degraded, approval, toolCounts, plan] = await Promise.all([
      resolveRunModel(usageDb, args.executionId),
      resolveTaskPrSignal(db, exec.tenantId, exec.taskId),
      runWasDegraded(telemetryDb, exec.tenantId, args.executionId),
      resolveApprovalOutcome(db, exec.tenantId, args.executionId),
      resolveToolCounts(telemetryDb, exec.tenantId, args.executionId),
      resolveTenantPlan(env, exec.tenantId).then((p) => p.effectivePlan).catch(() => 'free' as const),
    ]);
    const approved = approval.approved;
    // Literal human-rejection: a bubbled-up approval was rejected OR the PR was closed
    // without merging. Consumed by trait reinforcement (was the cancelled-run proxy).
    const humanRejected = approval.rejected || pr.closedUnmerged;
    const routingSignal = workSupportsRoutingSample(toolCounts.work, terminalStatus === 'completed');

    const { score } = computeOutcomeScore({
      terminalStatus,
      merged: pr.merged,
      ciGreen: pr.ciGreen,
      degraded,
      steps,
      costMc,
      approved,
    });

    // AVAILABILITY, not quality (migration 0485). A run the provider refused with a 429
    // still scores 0 — it did not complete — but the router must not read that 0 as
    // "this model writes bad code". The classification is the platform's existing
    // failure taxonomy, so this records `classifyRunFailure`'s verdict rather than
    // inventing a second regex for the same question.
    // The failure is classified ONCE; both flags below are facts about a FAILED run only.
    const failure = terminalStatus === 'failed' ? classifyRunFailure(exec.errorMessage) : undefined;
    const rateLimited = failure === 'rate_limited';
    // The TENANT ran out of quota: stored, and never taught to routing (it says nothing about the model).
    const quotaExhausted = failure === 'quota_exhausted';

    const resolvedModel = model || 'unknown';
    // The run's own trace + efficiency report, when its terminal tick delivered them: validated and bounded by the ONE parse the
    // client door's body passes (`parseRunOutcomeEvidence`), then mapped by the ONE column mapper it uses, so a cloud row and a
    // client row carry the same two columns under the same caps. Only these two are taken: every other §8.2 field of a cloud row
    // is scored here from what the run persisted.
    const evidence = args.evidence ? parseRunOutcomeEvidence(args.evidence) : undefined;
    const { trace, efficiency } = runOutcomeTelemetryColumns(evidence ?? {});
    const evidenceColumns = evidence ? { trace, efficiency } : {};
    const rowValues = {
      tenantId: exec.tenantId,
      projectId,
      taskId: exec.taskId,
      executionId: args.executionId,
      cloudAgentRef: exec.cloudAgentRef ?? null,
      // The run's id in the shared run-id space, so a child run's `parent_run_id` can point at its owner's row.
      clientRunId: cloudRunId(args.executionId),
      actionType,
      role: CLOUD_RUN_ROLE,
      resolvedModel,
      plan,
      score,
      merged: pr.merged,
      ciGreen: pr.ciGreen,
      degraded,
      steps,
      costUsdMillicents: costMc,
      terminalStatus,
      rateLimited,
      quotaExhausted,
      // A cloud run is coding-run evidence (`codingEvidence`): stated, not left to the column default.
      routingSignal,
      // The PRD 35 §8.2 telemetry label: a server-scored run is a cloud run.
      entryPoint: 'cloud',
      // Literal reinforcement signals (migration 0333).
      toolCalls: toolCounts.toolCalls,
      toolErrors: toolCounts.toolErrors,
      humanRejected,
      faithfulness: evalScores?.faithfulness ?? null,
      answerRelevance: evalScores?.answerRelevance ?? null,
      hallucinationRate: evalScores?.hallucinationRate ?? null,
      evalMethod: evalScores?.method ?? null,
      ...evidenceColumns,
    };

    // Insert-once: a newly inserted row folds into the routing blobs; an existing one
    // only refreshes its mutable outcome fields (so a late merge/CI is captured) WITHOUT
    // re-incrementing the blob (which is not idempotent — the reconcile self-heals).
    const inserted = await telemetryDb
      .insert(runModelOutcomes)
      .values(rowValues)
      .onConflictDoNothing({ target: runModelOutcomes.executionId })
      .returning({ id: runModelOutcomes.id });

    if (inserted.length === 0) {
      await telemetryDb
        .update(runModelOutcomes)
        .set({
          score, merged: pr.merged, ciGreen: pr.ciGreen, degraded, steps, costUsdMillicents: costMc, resolvedModel, plan, rateLimited, quotaExhausted, routingSignal,
          clientRunId: cloudRunId(args.executionId),
          // Refresh the literal signals on re-score too (a late PR-close / approval lands here).
          toolCalls: toolCounts.toolCalls, toolErrors: toolCounts.toolErrors, humanRejected,
          // A re-score that carries the run's trace (the terminal tick's own) records it; one that does not (a late PR merge)
          // leaves the stored trace as it was.
          ...evidenceColumns,
          // Re-evaluate on re-score too (the deliverable text may have settled).
          ...(evalScores
            ? {
                faithfulness: evalScores.faithfulness,
                answerRelevance: evalScores.answerRelevance,
                hallucinationRate: evalScores.hallucinationRate,
                evalMethod: evalScores.method,
              }
            : {}),
        })
        .where(eq(runModelOutcomes.executionId, args.executionId))
        .catch((error) => reportCaughtError(error, { source: "application/runtime/scoreRunOutcome.ts", operation: "scoreRunOutcome", context: { logMessage: '[run-outcome] evaluation score persistence failed', details: {
          tenantId: exec.tenantId,
          executionId: args.executionId,
          error,
        } } }));
      return;
    }

    // Fold into the routing table — but only for a run that actually ran a model.
    // A run that produced no LLM call ('unknown') carries no model attribution, so
    // learning from it would pollute the ranking.
    if (model) {
      // A run the person stopped, or one the tenant's quota ended, is stored but teaches routing nothing.
      if (foldsIntoRouting({ terminalStatus, quotaExhausted, routingSignal })) {
        await applyOutcomeToRoutingTable(env, db, {
          tenantId: exec.tenantId,
          projectId,
          actionType,
          role: CLOUD_RUN_ROLE,
          model,
          score,
          // An unknown cost (null) is folded into nothing: the run still teaches its score, never a free price.
          ...(costMc !== null ? { costMc } : {}),
          merged: pr.merged,
          rateLimited,
        });
      }
      // Orphan the tenant's SFT/DPO datasets + variant-eval views (see client path).
      await bumpOutcomesVersion(env, exec.tenantId);
    }
  } catch (error) {
    // Never let scoring fail a run.
    reportCaughtError(error, { source: "application/runtime/scoreRunOutcome.ts", operation: "scoreRunOutcome" });
  }
}
