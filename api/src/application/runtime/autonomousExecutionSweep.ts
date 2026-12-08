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
 * Which tickets it looks at (the bounded candidate scan) is `autonomousExecutionCandidates`;
 * its names are re-exported here so every existing import keeps working.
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
import { buildDatabase } from '../../infrastructure/database/connection';
import { buildRuntimeService } from '../../buildRuntimeService';
import { createTickDispatchBudget, tenantDispatchReserver, type TickDispatchBudget } from './tickDispatchBudget';
import { tenantMayRunAutonomously } from '../llm/tenantTokenAvailability';
import { sendPendingAgentsUpgradeEmail } from './pendingAgentsUpgradeEmail';
import { routeLaneEntry } from '../swimlane/laneEntryTrigger';
import type { Env } from '../../env';
import { enforceCloudRunCap } from './cloudRunLedger';
import { recordTenantAutoRunSkip, clearTenantAutoRunSkip } from './autoRunSkipLedger';
import type { AutoRunReason } from '../swimlane/evaluateAutoRun';
import { candidateFingerprint, loadBlockMemo, type BlockVerdict } from './autoExecBlockMemo';
import { eachRow, reportedStep } from '../operations/eachRow';
import {
  autoExecBatchSize, groupByTenant, hasAutonomousCandidates, loadAutonomousCandidates,
} from './autonomousExecutionCandidates';

export {
  MAX_CANDIDATES_PER_TICK, autonomousCandidatesQuery, hasAutonomousCandidates, loadAutonomousCandidates, groupByTenant,
} from './autonomousExecutionCandidates';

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
