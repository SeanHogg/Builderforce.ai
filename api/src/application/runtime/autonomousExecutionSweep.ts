/**
 * autonomousExecutionSweep — the always-on, server-side executor for the board's
 * autonomous agents.
 *
 * The board "autonomous trigger" ({@link routeLaneEntry}) fires when a
 * ticket ENTERS a lane (created / PATCHed / an agent advanced it). That covers the
 * live path, but a run whose kickoff was dropped (a `waitUntil` isolate evicted
 * before dispatch), a ticket created into a staffed lane while nothing was polling,
 * or simply a backlog of assigned work would otherwise sit "pending" forever — the
 * reported symptom (agents assigned, tickets reading "pending", nothing running).
 *
 * This sweep is the backstop that makes execution TRULY autonomous across ALL
 * tenants and ALL projects: every tick it finds agent-owned, non-terminal tickets
 * with no live run and fires the SAME canonical trigger the board uses, so an
 * eligible ticket starts within one tick no matter how it got stuck. It is the
 * cron half of "all customers' work executes in the cloud all the time".
 *
 * Token gate: a run is dispatched ONLY when the tenant still has token budget
 * (the same {@link getTenantTokenAvailability} the gateway + meter use). A tenant
 * that is out of tokens is SKIPPED — its pending agents are counted and its
 * managers get an upgrade nudge (once per UTC day) telling them how many agents are
 * waiting. Turning tokens back on (upgrade / daily reset) resumes execution on the
 * next tick with zero extra action.
 *
 * Best-effort + isolated: every per-tenant / per-ticket step is wrapped so one bad
 * tenant can't abort the sweep, and the dispatch trigger is itself idempotent
 * (dedupes on a live execution), so overlapping ticks never double-run a ticket.
 */
import { and, asc, eq, exists, inArray, isNotNull, not, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { buildRuntimeService } from '../../buildRuntimeService';
import { createTickDispatchBudget, MAX_TENANT_DISPATCHES_PER_TICK, tenantDispatchReserver, type TickDispatchBudget } from './tickDispatchBudget';
import { executions, tasks, projects, boards, pullRequests, swimlanes } from '../../infrastructure/database/schema';
import { laneAgentAssignments, laneJoinOn } from '../swimlane/laneAgentAssignments';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { RuntimeService } from './RuntimeService';
import { TaskStatus } from '../../domain/shared/types';
import { tenantMayRunAutonomously } from '../llm/tenantTokenAvailability';
import { sendPendingAgentsUpgradeEmail } from './pendingAgentsUpgradeEmail';
import { routeLaneEntry } from '../swimlane/laneEntryTrigger';
import type { Env } from '../../env';
import { enforceCloudRunCap } from './cloudRunLedger';
import { recordTenantAutoRunSkip, clearTenantAutoRunSkip } from './autoRunSkipLedger';
import type { AutoRunReason } from '../swimlane/evaluateAutoRun';
import { candidateFingerprint, loadBlockMemo, type BlockVerdict, type CandidateInputs } from './autoExecBlockMemo';
import { BATCH_SIZES } from '../operations/batchSizes';
import { eachRow, reportedStep } from '../operations/eachRow';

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
const autoExecBatchSize = BATCH_SIZES['auto-exec'];
/** The old name, kept as an alias of the one `BATCH_SIZES` entry (tests and callers import it). */
export { autoExecBatchSize as MAX_CANDIDATES_PER_TICK };

interface AutonomousSweepResult {
  candidates: number;
  dispatched: number;
  /** Tenants skipped because they were out of tokens. */
  tokenBlockedTenants: number;
  /** Total agent-owned tickets sitting pending under token-blocked tenants. */
  pendingUnderBlockedTenants: number;
  upgradeEmailsSent: number;
  /** Tenants skipped because their monthly cloud-run allowance is exhausted. */
  capBlockedTenants: number;
  /** Tickets sitting pending under those tenants — the "workspace over allowance"
   *  count a board can show once, globally, instead of per card. */
  pendingUnderCapBlockedTenants: number;
  /** Candidates skipped because their last block verdict still holds (autoExecBlockMemo). */
  memoSkipped: number;
}

interface CandidateTask extends CandidateInputs {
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
 * The lane evaluator ({@link routeLaneEntry}) still has the final say per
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

/**
 * One sweep pass. Called from the frequent cron tick in index.ts. Returns a small
 * result summary (used by the test + logged for observability).
 */
export async function runAutonomousExecutionSweep(
  env: Env,
  /** Shared per-tick ceiling. Omitted by a direct/manual call, which then gets its
   *  own private budget and behaves exactly as this sweep did standalone. */
  budget: TickDispatchBudget = createTickDispatchBudget(),
  /** `batchSize`: candidates read per pass (the operation's `ctx.batchSize`); defaults to the table entry. */
  opts: { batchSize?: number } = {},
): Promise<AutonomousSweepResult> {
  const db = buildDatabase(env);
  const runtimeService = buildRuntimeService(env, db);

  const nowMs = Date.now();
  if (!(await hasAutonomousCandidates(db))) {
    // Idle tick: one statement. Still prune the KV memo (no DB) so entries for tickets
    // that left the window do not outlive it.
    await (await loadBlockMemo(env)).save(new Set(), nowMs);
    return {
      candidates: 0, dispatched: 0, tokenBlockedTenants: 0, pendingUnderBlockedTenants: 0,
      upgradeEmailsSent: 0, capBlockedTenants: 0, pendingUnderCapBlockedTenants: 0, memoSkipped: 0,
    };
  }

  const candidates = await loadAutonomousCandidates(db, opts.batchSize ?? autoExecBatchSize);
  const byTenant = groupByTenant(candidates);
  const memo = await loadBlockMemo(env);

  const result: AutonomousSweepResult = {
    candidates: candidates.length,
    dispatched: 0,
    tokenBlockedTenants: 0,
    pendingUnderBlockedTenants: 0,
    upgradeEmailsSent: 0,
    capBlockedTenants: 0,
    pendingUnderCapBlockedTenants: 0,
    memoSkipped: 0,
  };

  await eachRow([...byTenant], {
    source: 'application/runtime/autonomousExecutionSweep.ts',
    operation: 'runAutonomousExecutionSweep',
    describe: ([tenantId]) => ({ logMessage: `tenant=${tenantId} failed`, tenantId }),
  }, async ([tenantId, tenantCandidates]) => {
    {
      // Memo first: a tenant whose every candidate is still inside its blocked-on-
      // unchanged-inputs window needs neither the token-gate nor the cloud-cap lookup
      // (each a statement or more) — nothing would be dispatched either way.
      if (tenantCandidates.every((c) => memo.isFresh(c.taskId, candidateFingerprint(c), nowMs))) {
        result.memoSkipped += tenantCandidates.length;
        return;
      }

      // Token gate — the ONLY reason to withhold autonomous execution. Fail OPEN on
      // an unknown (a usage-scan error must not silently freeze a tenant's board).
      //
      // BYO BYPASS: a workspace that funds runs from its OWN connected account is not
      // spending our pool, so exhausting our pool has nothing to say about whether its
      // scheduled work may run. Without this, a paying-their-own-way tenant's board
      // went quiet the moment the shared free budget ran dry — for a budget they were
      // not using. `tenantMayRunAutonomously` is the ONE predicate; the Evermind
      // teacher and the manager sweep ask the same question through it.
      const gate = await tenantMayRunAutonomously(db, tenantId, env);
      const availability = gate.availability;

      if (!gate.allowed && availability) {
        // The tenant is skipped WHOLESALE, above the trigger — so not one of its
        // tickets gets a per-ticket skip row, and each ticket's chain of custody shows
        // an unbroken silence for as long as the block lasts (measured: eleven days on
        // task 683, whose report still read "nothing is gating this ticket"). Writing a
        // row per ticket per tick would answer that at a cost of thousands of audit
        // rows a day per blocked tenant, which the DB budget cannot carry. Instead the
        // condition is modelled by `evaluateTaskAutoRun`, so the LIVE gate — the one a
        // lifecycle report reads — answers `tenant_token_limit` on demand and for free.
        result.tokenBlockedTenants += 1;
        result.pendingUnderBlockedTenants += tenantCandidates.length;
        // Nudge the tenant to upgrade — they have agents queued but no budget. Deduped
        // to once per UTC day per tenant inside the helper (KV-backed).
        await reportedStep(
          { source: 'application/runtime/autonomousExecutionSweep.ts', operation: 'runAutonomousExecutionSweep', context: { logMessage: `upgrade-email failed tenant=${tenantId}` } },
          async () => {
            const sent = await sendPendingAgentsUpgradeEmail(env, db, {
              tenantId,
              pendingAgents: tenantCandidates.length,
              reason: availability.reason,
              effectivePlan: availability.effectivePlan,
            });
            if (sent) result.upgradeEmailsSent += 1;
          },
          undefined,
        );
        return;
      }

      // CLOUD-RUN ALLOWANCE — checked ONCE for the tenant, before fanning out
      // (DISP-R3). The cap is a workspace fact: exhausted is exhausted, identically
      // for every ticket on every board. Discovering it per ticket inside
      // `dispatchCloudRunForTask` meant an over-cap tenant with 200 active tickets
      // wrote 200 `auto_run_skipped` rows per tick to say one thing — and gave the
      // board no way to show it as one thing either.
      //
      // Deliberately HERE and not in `evaluateTaskAutoRun`: the evaluator runs per
      // ticket on a sweep that looks at hundreds, and the cap costs two queries. At
      // this level it costs two queries per TENANT per tick, and the per-dispatch
      // check inside the dispatcher stays exactly where it is — this gate is an
      // optimisation and a telemetry fix, never the enforcement point. A cap read
      // that throws falls through and lets the dispatcher decide, as before.
      let capBlocked = false;
      await reportedStep({
        source: 'application/runtime/autonomousExecutionSweep.ts',
        operation: 'runAutonomousExecutionSweep',
        context: { logMessage: `cloud-run cap check failed tenant=${tenantId}; falling through to per-dispatch enforcement` },
      }, async () => {
        const cap = await enforceCloudRunCap(db, tenantId, env);
        capBlocked = !cap.allowed;
        if (!cap.allowed) {
          result.capBlockedTenants += 1;
          result.pendingUnderCapBlockedTenants += tenantCandidates.length;
          // ONE tenant-scoped event for the whole workspace, state-gated so a tenant
          // that stays over cap re-affirms at most once per TTL.
          await recordTenantAutoRunSkip(env, db, {
            tenantId,
            reason: 'cloud_run_limit' satisfies AutoRunReason,
            detail: {
              reason: 'cloud_run_limit' satisfies AutoRunReason, retryable: false, scope: 'tenant',
              used: cap.used, limit: cap.limit, plan: cap.effectivePlan,
              pendingTickets: tenantCandidates.length,
            },
            result: `Workspace over allowance: monthly cloud-run limit reached (${cap.used}/${cap.limit} on the ${cap.effectivePlan} plan). ${tenantCandidates.length} ticket(s) are waiting. Retrying will not clear this — upgrade at builderforce.ai/pricing. On-prem and VS Code runs stay unlimited.`,
          });
        }
      }, undefined);
      if (capBlocked) return;

      // Dispatch the tenant's oldest-waiting tickets, bounded per tick. Each fires the
      // canonical lane trigger, which re-evaluates gate/capability/live-run and starts
      // the run only when it genuinely should — so this is safe to call broadly.
      // Ceiling belongs to the TICK, not to this sweep — see tickDispatchBudget. Each
      // dispatching sweep used to hold its own private per-tenant counter, so the
      // manager / validator / QA sweeps could each grant a fresh 25 in the same
      // five-minute window and the aggregate was unbounded.
      //
      // Spent through the shared reserver rather than `hasRoom` + a post-hoc
      // `tryReserve`. That older shape traded correctness for a real property — no-ops
      // (already running / human-gated / no qualifying agent) are cheap and must not
      // starve genuinely-pending work — and paid for it with an overshoot of one per
      // concurrent sweep. `spend` gives both: it takes the slot BEFORE the trigger runs
      // and hands it straight back when nothing started.
      const runs = tenantDispatchReserver(budget, tenantId);
      let dispatchedForTenant = 0;
      let tenantExhausted = false;
      await eachRow(tenantCandidates, {
        source: 'application/runtime/autonomousExecutionSweep.ts',
        operation: 'runAutonomousExecutionSweep',
        describe: (c) => ({ logMessage: `dispatch failed tenant=${tenantId} task=${c.taskId}`, tenantId, taskId: c.taskId }),
      }, async (c) => {
        // Out of tenant budget for the whole tick — no later candidate fares better.
        if (tenantExhausted) return;
        // Blocked last time on unchanged inputs and still inside that reason's ceiling:
        // re-evaluating would cost ~10 round trips to reach the same refusal.
        const fingerprint = candidateFingerprint(c);
        if (memo.isFresh(c.taskId, fingerprint, nowMs)) {
          result.memoSkipped += 1;
          return;
        }
        const seen: { verdict?: BlockVerdict } = {};
        {
          const spend = await runs.spend(() => routeLaneEntry(env, db, runtimeService, {
            tenantId: c.tenantId,
            projectId: c.projectId,
            taskId: c.taskId,
            // A SNAPSHOT, deliberately: `c.status` is what the scan read, possibly
            // minutes and several lane moves ago. The evaluator re-reads the row and
            // gates on the lane the ticket is actually in — passing this only lets it
            // fall back when the row has since been deleted. Trusting the snapshot is
            // what let the sweep evaluate an auto-gated Implementation lane for a
            // ticket already sitting in a human-gated review lane, dispatch through
            // that gate, and drag the ticket backwards on every tick.
            status: c.status,
            submittedBy: 'system:auto-exec',
            // This sweep IS the backstop the work-gate signal wakes. Re-raising it for a
            // ticket the dispatcher then refuses kept the gate open on every tick — a
            // full fan-out every 5 minutes instead of the 30-minute floor — and an
            // unstarted ticket stays in this window for the next tick regardless.
            signalCronGate: false,
            onBlocked: (verdict) => { seen.verdict = verdict; },
            // The verdict this loop already gated on — reused so the evaluator's own
            // token gate costs no second lookup per ticket, and so the sweep and the
            // evaluator cannot disagree about the tenant's budget within one tick.
            ...(availability ? {
              tenantTokens: {
                hasTokens: availability.hasTokens,
                reason: availability.reason,
                usageToday: availability.usageToday,
                dailyLimit: availability.dailyLimit,
                effectivePlan: availability.effectivePlan,
              },
            } : {}),
          }), (v) => v === true);
          // Out of tenant budget for the whole tick — no later candidate fares better.
          if (spend.refused) { tenantExhausted = true; return; }
          if (spend.result) dispatchedForTenant += 1;
          if (seen.verdict) memo.record(c.taskId, fingerprint, seen.verdict, nowMs);
          else memo.forget(c.taskId);
        }
      });
      result.dispatched += dispatchedForTenant;
      // A dispatch got through, so the workspace is under allowance again — drop the
      // tenant marker so the NEXT time it fills up is recorded in full rather than
      // suppressed as a repeat of a condition that has since lifted.
      if (dispatchedForTenant > 0) await clearTenantAutoRunSkip(env, tenantId);
    }
  });

  await memo.save(new Set(candidates.map((c) => c.taskId)), nowMs);
  return result;
}
