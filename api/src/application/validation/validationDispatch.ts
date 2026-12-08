/**
 * Validator dispatch — kicks off the Validator agent to review "Done" work items
 * against the codebase, and the recurring sweep that re-reviews them so each item
 * accrues MULTIPLE review passes over time (the "reviewed multiple times" behaviour).
 *
 * The Validator is a normal, assignable cloud agent (seeded + published to the
 * marketplace, migration 0271) whose persona/skills make it perform an acceptance
 * review and report via the `reviews.record` MCP tool (→ ValidationService: review
 * ledger + GAP tasks). Auto-review therefore activates per-tenant the moment a tenant
 * has a Validator agent — no separate feature flag, no dead seam: no Validator ⇒ the
 * sweep is a no-op for that tenant; Validator present ⇒ its Done items get reviewed.
 *
 * Dispatch reuses the ONE canonical cloud-run path (dispatchCloudRunForTask), pinning
 * the Validator ref in the payload — the same contract the board lane-auto-run uses.
 */
import { and, eq, isNull, lt, lte, or, sql, ne, inArray } from 'drizzle-orm';
import { tasks, projects, ideAgents, executions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { findBuiltinAgentId } from '../agent/builtinAgentRef';
import { dispatchCloudRunForTask } from '../runtime/dispatchCloudRun';
import { stampExecutionAuthority, systemInitiated } from '../runtime/executionAuthority';
import { buildRuntimeService } from '../../buildRuntimeService';
import { buildDatabase } from '../../infrastructure/database/connection';
import { TaskStatus, TaskType } from '../../domain/shared/types';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { VALIDATOR_REVIEW_LANE_KEY } from './validatorReviewMarker';
import { HOUR_MS } from '../../domain/shared/time';

/** Re-review a Done item at most this often — one fresh pass per interval. */
const REVIEW_INTERVAL_MS = 20 * HOUR_MS; // ~daily, with slack for the cron tick
/** Cap Done items reviewed per tenant per sweep so a big backlog can't fan out unbounded. */
const MAX_REVIEWS_PER_TENANT = 15;
/** A distinct lane key so the run isn't confused with (or suppressed by) board lane-auto-run.
 *  Shared with the runtime, which treats a run stamped with it as non-mutating. */
const REVIEW_LANE_KEY = VALIDATOR_REVIEW_LANE_KEY;

/**
 * The tenant's Validator agent id, or null when the tenant has none. A Validator is
 * an active ide_agents row marked `builtin_kind='validator'` (migration 0289) —
 * a stable marker independent of the display name, so a team can rename the agent
 * (e.g. to "Alice") without breaking auto-review. Cheap indexed lookup.
 */
export async function findTenantValidatorRef(db: Db, tenantId: number): Promise<string | null> {
  return findBuiltinAgentId(db, tenantId, 'validator');
}

/** True when the task already has a live (pending/running) execution — don't double-dispatch. */
async function hasLiveRun(db: Db, taskId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: executions.id })
    .from(executions)
    .where(and(eq(executions.taskId, taskId), inArray(executions.status, ['pending', 'running'])))
    .limit(1);
  return !!row;
}

/**
 * Dispatch ONE Validator review of a Done task. Best-effort; returns the execution id
 * or null (no Validator, task not found/owned, a live run already exists, or dispatch
 * failed). Reused by the sweep and by any explicit "review now" caller.
 */
export async function dispatchValidatorReview(
  env: Env,
  db: Db,
  params: { tenantId: number; taskId: number; validatorRef?: string | null; submittedBy?: string },
): Promise<number | null> {
  const validatorRef = params.validatorRef ?? (await findTenantValidatorRef(db, params.tenantId));
  if (!validatorRef) return null;
  if (await hasLiveRun(db, params.taskId)) return null;

  const runtimeService = buildRuntimeService(env, db);
  // An acceptance review runs AGAINST an already-Done ticket and holds its lane
  // regardless (`validatorReviewMarker`). It performs no lifecycle role either, so a
  // managed board admits it on a declared system authority rather than refusing it.
  const payload = stampExecutionAuthority(
    JSON.stringify({ cloudAgentRef: validatorRef, laneKey: REVIEW_LANE_KEY, validatorReview: true }),
    systemInitiated('validator-review', `Acceptance review of ticket #${params.taskId}.`),
  );
  const deferred: Promise<unknown>[] = [];
  try {
    const { executionId: execId } = await dispatchCloudRunForTask(env, db, runtimeService, (p) => { deferred.push(Promise.resolve(p)); }, {
      taskId: params.taskId,
      tenantId: params.tenantId,
      payload,
      submittedBy: params.submittedBy ?? `validator:${validatorRef}`,
      // One-shot: no sweep re-evaluates a review, so a deferred admission is parked and retried.
      parkIfDeferred: { kind: 'validation' },
    });
    await Promise.allSettled(deferred);
    return execId;
  } catch {
    return null; // best-effort — a dispatch failure must not break the sweep/caller
  }
}

/**
 * FAST on-Done trigger: the instant a ticket first enters a done-class lane, kick a
 * Validator review so acceptance feedback lands in minutes, not on the next daily
 * sweep. Safe against the completion loop because a Validator review run is stamped
 * non-mutating ({@link VALIDATOR_REVIEW_LANE_KEY}) — it records a verdict without
 * moving the ticket, so it can never re-enter Done and re-trigger itself. Best-effort:
 * skips GAP tickets (review OUTPUT, not input), a tenant with no Validator, and a
 * ticket with a live run; never throws. Returns the review execution id, or null.
 */
export async function triggerFastValidatorReview(
  env: Env,
  db: Db,
  params: { tenantId: number; taskId: number },
): Promise<number | null> {
  const validatorRef = await findTenantValidatorRef(db, params.tenantId);
  if (!validatorRef) return null;
  const [t] = await db
    .select({ taskType: tasks.taskType, archived: tasks.archived })
    .from(tasks)
    .where(eq(tasks.id, params.taskId))
    .limit(1);
  if (!t || t.archived || t.taskType === TaskType.GAP) return null;
  return dispatchValidatorReview(env, db, { tenantId: params.tenantId, taskId: params.taskId, validatorRef, submittedBy: `validator:on-done` });
}

export interface ValidatorSweepResult {
  tenantsWithValidator: number;
  dispatched: number;
}

/**
 * Daily sweep: for every tenant that has a Validator agent, dispatch a review for its
 * Done items that have never been reviewed or whose last review is older than the
 * interval — so Done work is validated once and then re-validated on a cadence,
 * accumulating multiple passes. GAP tasks themselves are excluded (they are the
 * output of review, not its input). Bounded per tenant.
 */
export async function runValidatorReviewSweep(env: Env, db: Db = buildDatabase(env)): Promise<ValidatorSweepResult> {
  const out: ValidatorSweepResult = { tenantsWithValidator: 0, dispatched: 0 };

  // Tenants that own a Validator agent (the natural opt-in).
  const validators = await db
    .select({ tenantId: ideAgents.tenantId, id: ideAgents.id })
    .from(ideAgents)
    .where(and(
      eq(ideAgents.status, 'active'),
      eq(ideAgents.builtinKind, 'validator'),
    ));
  const refByTenant = new Map<number, string>();
  for (const v of validators) if (!refByTenant.has(v.tenantId)) refByTenant.set(v.tenantId, v.id);
  out.tenantsWithValidator = refByTenant.size;
  if (refByTenant.size === 0) return out;

  const cutoff = new Date(Date.now() - REVIEW_INTERVAL_MS);

  // Done items due for (re)review, oldest-reviewed first, for EVERY validator tenant in one statement
  // (was one per tenant), each tenant still capped at MAX_REVIEWS_PER_TENANT.
  const dueByTenant = await dueReviewTaskIdsByTenant(db, [...refByTenant.keys()], cutoff, MAX_REVIEWS_PER_TENANT);

  for (const [tenantId, validatorRef] of refByTenant) {
    for (const taskId of dueByTenant.get(tenantId) ?? []) {
      const execId = await dispatchValidatorReview(env, db, { tenantId, taskId, validatorRef });
      if (execId != null) out.dispatched += 1;
    }
  }
  return out;
}

/**
 * The Done items due for (re)review, per tenant, in ONE statement: a `row_number()` window per tenant
 * (oldest-reviewed first, never-reviewed first) keeps at most `perTenant` of each. A tenant with
 * nothing due is absent from the map.
 */
export async function dueReviewTaskIdsByTenant(
  db: Db,
  tenantIds: readonly number[],
  cutoff: Date,
  perTenant: number,
): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (tenantIds.length === 0) return out;
  const ranked = db
    .select({
      id: tasks.id,
      tenantId: projects.tenantId,
      rank: sql<number>`row_number() over (partition by ${projects.tenantId} order by ${tasks.lastReviewedAt} asc nulls first)`.as('review_rank'),
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(
      inArray(projects.tenantId, [...tenantIds]),
      eq(tasks.status, TaskStatus.DONE),
      ne(tasks.taskType, TaskType.GAP),
      eq(tasks.archived, false),
      or(isNull(tasks.lastReviewedAt), lt(tasks.lastReviewedAt, cutoff)),
    ))
    .as('ranked_reviews');
  const rows = await db
    .select({ id: ranked.id, tenantId: ranked.tenantId })
    .from(ranked)
    .where(lte(ranked.rank, perTenant))
    .orderBy(ranked.tenantId, ranked.rank);
  for (const row of rows) {
    const ids = out.get(row.tenantId) ?? [];
    ids.push(row.id);
    out.set(row.tenantId, ids);
  }
  return out;
}
