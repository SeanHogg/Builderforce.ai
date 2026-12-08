/**
 * autonomousExecutionCandidates — WHICH tickets the autonomous-execution sweep looks at each tick:
 * the bounded, priority-ordered, cross-tenant candidate scan and its idle-tick probe. Dispatching
 * them is `autonomousExecutionSweep`.
 */
import { and, asc, eq, exists, inArray, isNotNull, not, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';
import { executions, tasks, projects, boards, pullRequests, swimlanes } from '../../infrastructure/database/schema';
import { laneAgentAssignments, laneJoinOn } from '../swimlane/laneAgentAssignments';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { RuntimeService } from './RuntimeService';
import { TaskStatus } from '../../domain/shared/types';
import type { CandidateInputs } from './autoExecBlockMemo';
import { BATCH_SIZES } from '../operations/batchSizes';

/** The non-terminal statuses whose lane an agent could work — the candidate scan
 *  is bounded to these (Done/Blocked are excluded up front; the lane evaluator
 *  still has the final say per ticket). */
const RUNNABLE_STATUSES: string[] = [
  TaskStatus.BACKLOG, TaskStatus.TODO, TaskStatus.READY, TaskStatus.IN_PROGRESS, TaskStatus.IN_REVIEW,
];

/**
 * Storm guards. The sweep runs every few minutes; these bound one tick's work so a huge
 * backlog is drained across ticks instead of dispatching thousands at once.
 *
 * THE PACING ONLY WORKS IF A LIVE TICKET VACATES ITS SLOT. This bound used to be
 * justified by "each dispatched ticket becomes a live run and is skipped next tick, so
 * the backlog naturally paces itself" — but the skip happened in the EVALUATOR, one layer
 * below, while the ticket kept its place in this window. The ordering is total and stable
 * (manager rank, then priority, then `updated_at`), so with more qualifying tickets than
 * the limit the window is the SAME rows on every tick and everything below it is
 * structurally unreachable — not delayed, unreachable. It is the identical defect 0381
 * fixed one layer up for the PR loop's unordered `LIMIT 20`.
 *
 * Measured on project 11, 2026-07-29: 372 of 670 stalled tickets `never_started`, the
 * oldest idle 49 days, on a board that completed 2,151 agent runs that same day and holds
 * 708 managed tickets against this 400-row window. The board was not idle and the tickets
 * were not ineligible — they were never looked at.
 *
 * {@link loadAutonomousCandidates} now excludes tickets with a live run, which is what the
 * paragraph above always claimed: a dispatched ticket leaves the window for as long as it
 * is running, and the next-priority ticket takes the slot.
 */
export const autoExecBatchSize = BATCH_SIZES['auto-exec'];
/** The old name, kept as an alias of the one `BATCH_SIZES` entry (tests and callers import it). */
export { autoExecBatchSize as MAX_CANDIDATES_PER_TICK };

export interface CandidateTask extends CandidateInputs {
  taskId: number;
  projectId: number;
  tenantId: number;
  status: string;
}

/**
 * Load the non-terminal, non-archived tickets that could auto-run, across every
 * tenant, oldest-waiting first (so the longest-stuck work goes first). A ticket
 * qualifies when EITHER:
 *   • it is agent-OWNED (`tasks.assigned_agent_ref` set) — the concrete "# of
 *     agents pending" the board shows, OR
 *   • its current-status lane is STAFFED (the swimlane matching its status has ≥1
 *     `swimlane_agent_assignments` row) — a lane agent should pick it up even
 *     though no one owns the ticket.
 * The lane evaluator (`routeLaneEntry`) still has the final say per
 * ticket (gate / capability / live-run), so this is a superset filter that only
 * bounds the scan.
 *
 * Split from {@link loadAutonomousCandidates} and left SYNCHRONOUS so the rendered SQL can
 * be asserted without a connection (`.toSQL()`); the defect this window carried lived
 * entirely in the WHERE clause, which no in-memory test of the sweep can see. Same reason
 * `managedTasksQuery` is split out of the manager pass.
 */
function autonomousCandidateWhere(db: Db) {
  // A ticket with a run already in flight cannot be dispatched — the evaluator refuses
  // it — so it must not hold a slot in the bounded window. Rehearsals do not count
  // (`mode = 'live'`), or a dry run would park a ticket out of the window for its whole
  // duration. See {@link MAX_CANDIDATES_PER_TICK} for what leaving them in cost.
  const hasLiveRun = exists(
    db
      .select({ one: sql`1` })
      .from(executions)
      .where(and(
        // The outer candidate scan is cross-tenant by design, so correlate the
        // tenant explicitly as well as the task id. Relying on globally unique task
        // ids is not a tenant boundary and fails the repository's scope invariant.
        eq(executions.tenantId, projects.tenantId),
        eq(executions.taskId, tasks.id),
        eq(executions.mode, 'live'),
        inArray(executions.status, RuntimeService.NON_TERMINAL_STATUSES),
      )),
  );

  // Correlated EXISTS: does the ticket's project board have a swimlane whose key
  // matches the ticket's status AND that lane carries an agent assignment?
  const laneStaffed = exists(
    db
      .select({ one: sql`1` })
      .from(laneAgentAssignments)
      .innerJoin(swimlanes, laneJoinOn(swimlanes.id))
      .innerJoin(boards, eq(boards.id, swimlanes.boardId))
      .where(and(eq(boards.projectId, tasks.projectId), eq(swimlanes.key, tasks.status))),
  );

  // Open PR repairs are a SERIAL integration queue. Starting every failed PR's
  // ticket in parallel guarantees that each branch is stale again as soon as the
  // head lands; on the reference project it also produced thousands of retries a
  // day while the merge count stayed at zero. A normal ticket remains eligible.
  // A ticket with a failed open PR is eligible only when it owns the oldest failed
  // PR for its tenant+project. The manager uses the same stable created-at/id order.
  const candidatePr = alias(pullRequests, 'auto_exec_candidate_pr');
  const earlierPr = alias(pullRequests, 'auto_exec_earlier_pr');
  const hasFailedOpenPr = exists(
    db.select({ one: sql`1` }).from(candidatePr).where(and(
      eq(candidatePr.tenantId, projects.tenantId),
      eq(candidatePr.projectId, tasks.projectId),
      eq(candidatePr.taskId, tasks.id),
      eq(candidatePr.status, 'open'),
      eq(candidatePr.buildStatus, 'failure'),
    )),
  );
  const ownsFailedPrHead = exists(
    db.select({ one: sql`1` }).from(candidatePr).where(and(
      eq(candidatePr.tenantId, projects.tenantId),
      eq(candidatePr.projectId, tasks.projectId),
      eq(candidatePr.taskId, tasks.id),
      eq(candidatePr.status, 'open'),
      eq(candidatePr.buildStatus, 'failure'),
      not(exists(
        db.select({ one: sql`1` }).from(earlierPr).where(and(
          eq(earlierPr.tenantId, candidatePr.tenantId),
          eq(earlierPr.projectId, candidatePr.projectId),
          eq(earlierPr.status, 'open'),
          eq(earlierPr.buildStatus, 'failure'),
          sql`(${earlierPr.createdAt}, ${earlierPr.id}) < (${candidatePr.createdAt}, ${candidatePr.id})`,
        )),
      )),
    )),
  );

  return and(
      eq(tasks.archived, false),
      // Runnable lanes only — Done/Blocked are excluded here (a blocked ticket waits
      // on a dependency, not an agent); the lane evaluator gates the rest per ticket.
      inArray(tasks.status, RUNNABLE_STATUSES),
      or(isNotNull(tasks.assignedAgentRef), laneStaffed),
      // The window is a QUEUE, not a leaderboard — see MAX_CANDIDATES_PER_TICK.
      not(hasLiveRun),
      // Failed open PRs share one moving base branch. Only its stable head may
      // consume an agent run; the tail becomes eligible as the head leaves.
      or(not(hasFailedOpenPr), ownsFailedPrHead),
    );
}

export function autonomousCandidatesQuery(db: Db, limit: number) {
  return db
    .select({
      taskId: tasks.id,
      projectId: tasks.projectId,
      tenantId: projects.tenantId,
      status: tasks.status,
      // The verdict inputs that live on the ticket and its runs — the block memo's
      // fingerprint. Read here so a memoised skip costs no extra round trip.
      updatedAt: tasks.updatedAt,
      assignedAgentRef: tasks.assignedAgentRef,
      lastExecutionId: sql<number | null>`(select max(lx.id) from executions lx where lx.tenant_id = ${projects.tenantId} and lx.task_id = ${tasks.id})`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(autonomousCandidateWhere(db))
    // Priority-first dispatch: the AI Manager's computed `manager_rank` (highest
    // value × urgency = rank 1) leads, then the raw priority tier, then oldest-waiting
    // as the final tiebreak. Unranked tickets (null rank) sort last so a groomed
    // backlog always runs before an ungroomed one. This is the fix for "items are not
    // ordered in priority" — the executor now drains the backlog by importance, not
    // just by arrival.
    .orderBy(
      sql`${tasks.managerRank} asc nulls last`,
      sql`case ${tasks.priority} when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end`,
      asc(tasks.updatedAt),
    )
    .limit(limit);
}

/**
 * Cheap `LIMIT 1` probe over the SAME predicate as {@link autonomousCandidatesQuery}, with
 * no ranking: an idle tick (nothing runnable) pays one early-exit lookup instead of the
 * ranked, limited cross-tenant sort, and stops before any further statement.
 */
export async function hasAutonomousCandidates(db: Db): Promise<boolean> {
  const [row] = await db
    .select({ one: sql<number>`1` })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(acrossTenants(tasks, 'scheduled_sweep', autonomousCandidateWhere(db)))
    .limit(1);
  return !!row;
}

/** Run {@link autonomousCandidatesQuery}. */
export async function loadAutonomousCandidates(db: Db, limit: number): Promise<CandidateTask[]> {
  return autonomousCandidatesQuery(db, limit);
}

/** Group candidates by tenant, preserving the oldest-first order within each. */
export function groupByTenant<T extends { tenantId: number }>(candidates: T[]): Map<number, T[]> {
  const byTenant = new Map<number, T[]>();
  for (const c of candidates) {
    const list = byTenant.get(c.tenantId);
    if (list) list.push(c);
    else byTenant.set(c.tenantId, [c]);
  }
  return byTenant;
}
