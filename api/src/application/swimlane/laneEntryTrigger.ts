import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * laneEntryTrigger — the ONE funnel every writer that lands a ticket in a lane
 * goes through.
 *
 * Two exports, one behind the other:
 *
 *  • {@link maybeAutoRunOnLaneEntry} — the board "autonomous trigger" itself (moved
 *    here from `presentation/routes/taskRoutes`, which now re-exports it so every
 *    existing import path keeps working). It lives in the APPLICATION layer because
 *    non-HTTP writers (the board-sync inbound reconcile, the QA finding router, the
 *    cron sweeps, the MCP tools) must be able to reach it without importing a route
 *    module.
 *
 *  • {@link onTaskLandedInLane} — the writer-facing funnel. A writer that creates or
 *    moves a ticket often knows only `taskId` (board-sync knows the project but not
 *    the resolved lane; a finding router knows neither), so this resolves the missing
 *    `projectId` / `status` from the row in ONE query and then fires the trigger.
 *    It never throws and never needs the caller to build a RuntimeService.
 *
 * Before this funnel existed, four writers landed tasks in lanes with a raw insert /
 * `createTask` and never fired the trigger — a Jira/Linear ticket synced into a
 * staffed auto-gated lane, a QA finding's fix ticket, an architecture-analysis
 * ticket and a quality "fix with agent" ticket were all rescued only by the ≤5-minute
 * cron sweep (autonomousExecutionSweep), if at all. Every one of those call sites now
 * routes through here instead of re-implementing the trigger call ad hoc.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { tasks, projects } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { RuntimeService } from '../runtime/RuntimeService';
import { buildRuntimeService } from '../../buildRuntimeService';
import { dispatchCloudRunForTask } from '../runtime/dispatchCloudRun';
import { recordCloudToolEvent } from '../runtime/cloudAgentEngine';
import {
  autoRunSkipState, claimAutoRunSkipState, clearAutoRunSkip, emitAutoRunSkip, recordAutoRunSkip,
} from '../runtime/autoRunSkipLedger';
import {
  AUTO_RUN_AWAITING_APPROVAL_TOOL, AUTO_RUN_DISPATCHED_TOOL, AUTO_RUN_ERROR_TOOL,
} from '../runtime/autoRunSkipReader';
import { classifyTriggerError } from './triggerErrorClass';
import { evaluateExecutionApprovalGate } from '../runtime/executionApprovalGate';
import { evaluateTaskAutoRun, type TenantTokenVerdict } from './evaluateAutoRun';
import { enforceLaneRequirements } from './laneRequirementGate';
import { resolveLaneAgentHostId } from './laneAgentHost';
import { tryCoordinatorLaneEntry } from './laneCoordinatorEntry';
import { findCanonicalBoard } from './canonicalBoard';
import { TicketAuditService } from '../audit/ticketAuditService';
import { TicketParticipantsService } from '../kanban/ticketParticipants';
import { buildRoleRunPayload, requestRoleRun, type RoleRunRequest } from '../kanban/requestRoleRun';
import { composeDispatcherLabel } from '../runtime/dispatcherLabel';
import { roleDisplayName } from '../kanban/roleCatalog';
import { signalPendingWork } from '../operations/workIndicators';
import { runningOperationKeys, triggerOperation } from '../operations/triggerOperation';
import { triggerDeferredDispatch } from '../operations/deferredDispatchTrigger';
import { createExecutionReadMemo } from '../runtime/executionReadMemo';
import { currentRequestScope } from '../shared/requestScope';
import { mutationCanTriggerLaneEntry, type LaneEntryInputs } from './laneEntryChange';
import { errorMessageOf } from '../../domain/shared/errors';

export { mutationCanTriggerLaneEntry, type LaneEntryInputs } from './laneEntryChange';

/**
 * Whether a ticket that CAN run now should raise the KV work-gate signal.
 *
 * The signal means "new work arrived since the fan-out last looked". It is raised so a
 * request-path kickoff dropped by an evicted isolate is rescued on the next tick. It
 * must NOT be raised by the fan-out's own re-evaluation: the auto-exec sweep, the
 * manager pass and the PR-merge sweep all funnel through this trigger, and a ticket that
 * passes evaluation but is then refused by the dispatcher (cap, breaker, cooldown) used
 * to re-signal on every tick — holding the gate open forever, so every 5-minute tick ran
 * the full fan-out (288/day) instead of the floor's 48. Inside the scheduled invocation
 * the tick is already running and the next floor sweep re-discovers the ticket anyway.
 *
 * Two ways to say "don't": the caller passes `signalCronGate: false` (the auto-exec sweep
 * does, so its forced run through the admin route stays quiet too), or the call runs in
 * the sweep invocation, whose request scope `src/index.ts` opens with
 * `method: 'CRON'` — that covers every cron-path caller without threading a flag through
 * each of them.
 */
function shouldSignalCronGate(requested: boolean | undefined): boolean {
  if (requested === false) return false;
  return currentRequestScope()?.method !== 'CRON' && runningOperationKeys().length === 0;
}

/**
 * How a lane-entry caller shapes the dispatch. Carried by {@link routeLaneEntry} (the one door)
 * down to the one-agent engine, so a caller that needs `force`, a pre-resolved token verdict or
 * the sweep's `onBlocked` memo loses none of it by going through the router.
 */
export interface LaneEntryRunOptions {
  /** Pre-resolved workspace token verdict (the sweep resolves one per tenant). */
  tenantTokens?: TenantTokenVerdict;
  /**
   * A HUMAN asked for this tick. Passed to the lane requirement gate so an explicitly
   * requested ROLE dispatch overrides the failure breaker / re-run cooldown, exactly as
   * "Run now" does. It deliberately does NOT relax the lane's own auto-run decision
   * below — that stays the evaluator's call.
   */
  force?: boolean;
  /**
   * False when the caller IS the backstop fan-out (the auto-exec sweep), so a
   * ticket it re-evaluates never re-raises the cron work-gate signal. Defaults to
   * signalling — except inside the scheduled invocation; see shouldSignalCronGate.
   */
  signalCronGate?: boolean;
  /**
   * Told WHY the ticket was refused, so the auto-exec sweep can skip re-asking until
   * that reason's inputs change (autoExecBlockMemo). Not called on a run or an error.
   */
  onBlocked?: (verdict: { reason: string; cooldownRemainingMs?: number }) => void;
}

/**
 * Board "autonomous trigger" — the SERVER-SIDE source of truth. When a ticket
 * enters a lane (created into it, or its status PATCHed into it by ANY client —
 * board drag, the status dropdown, the brain, a raw API call) and that lane has
 * a configured agent with a non-human gate, auto-start the run AS that agent.
 * This used to live only in the board frontend, so brain-created / API / non-
 * board status changes silently skipped the run (the reported bug).
 *
 * There is ONE agent engine (the V2 Agent) behind ONE surface-aware dispatcher
 * ({@link dispatchCloudRunForTask}): the agent's backplane — Durable Object,
 * Container, or an on-prem machine (a long-lived runtime, equivalent to a
 * container) — is resolved inside the dispatcher, not here. So this trigger just
 * hands the lane's agent ref + model to that single dispatcher, the same one the
 * manual run and CI auto-fix use.
 *
 * Best-effort: a dispatch failure must never block or fail the status change — but
 * it is no longer SILENT. An actual throw (a DB blip, a dispatcher error) emits an
 * `auto_run_error` tool-audit event before returning false, so it is distinguishable
 * from an ordinary "lane not staffed" skip. That blindness is exactly what hid the
 * original dropped-dispatch bug described below.
 *
 * The caller keeps THIS promise alive (the board-drag path wraps the whole call in
 * one `c.executionCtx.waitUntil(...)` registered while the request is still being
 * handled; the execution-completion path awaits it). Crucially, the executor
 * kickoff is AWAITED inside here rather than re-scheduled on the request's
 * `executionCtx`: this handler runs AFTER the Worker response has already returned,
 * and registering a fresh `executionCtx.waitUntil()` from a closed request context
 * throws ("I/O on behalf of a different request") — which this function's
 * `try/catch` would silently swallow, leaving the execution row created but never
 * dispatched. That was the reported "drag into a staffed lane never fires the
 * agent" bug: the run was submitted but its `orchestrate()` kickoff was dropped.
 *
 * This is the ONE-AGENT ENGINE behind {@link routeLaneEntry}, not a door: every caller —
 * the board drag, an agent advancing its own ticket (RuntimeService.onLaneEntry), the
 * sweeps, the manager and the coordinator — enters through {@link routeLaneEntry}, which
 * decides between the manager, the SwimlaneCoordinator and this engine. It is exported
 * for the router and the engine's own tests ONLY; `check:dispatch-budget` fails any other
 * importer.
 */
export async function maybeAutoRunOnLaneEntry(
  env: Env,
  db: Db,
  runtimeService: RuntimeService,
  args: {
    tenantId: number; projectId: number; taskId: number; status: string; submittedBy: string;
    originLaneKey?: string;
  } & LaneEntryRunOptions,
): Promise<boolean> {
  try {
    // ONE read-only evaluation answers "should this run, as which agent, and if
    // not why" — shared verbatim with the triage diagnostic + Run-now endpoints so
    // the trigger and the UI can never disagree. It already applies the terminal/
    // board/lane/gate resolution, the owner-fallback, the capability guardrail, the
    // same-lane loop guard, the per-ticket re-run cooldown, the live-run idempotency
    // check and the workspace token gate.
    // ONE read of this ticket's executions for the whole attempt: the evaluation
    // below and the dispatch further down both need the list, and without the memo
    // a lane-trigger dispatch queried it twice (DISP-R1). Created here and dropped
    // when this call returns — it is a memo for one attempt, never a cache.
    const execMemo = createExecutionReadMemo(runtimeService);
    const evaln = await evaluateTaskAutoRun(db, runtimeService, {
      execMemo,
      tenantId:     args.tenantId,
      projectId:    args.projectId,
      taskId:       args.taskId,
      status:       args.status,
      originLaneKey: args.originLaneKey,
      ...(args.tenantTokens ? { tenantTokens: args.tenantTokens } : {}),
      env,
      // This trigger runs the REAL requirement gate a few lines below and records its
      // own `lane_requirement_gate` skip from that authoritative outcome, so the
      // evaluator's read-only probe would be duplicated work here — and a probe that
      // disagreed with the enforcement in the same tick would be worse than no probe.
      skipRequirementProbe: true,
    });

    // THE LANE, as the evaluator resolved it live from the row — NOT `args.status`.
    // A caller working from a stale snapshot (the sweep scans hundreds of tickets and
    // dispatches them one at a time) would otherwise gate against one lane and then
    // stamp the run, the telemetry and the loop-guard `laneKey` with another. Every
    // use below is deliberately `lane`, so a ticket that moved between the caller's
    // read and this evaluation is handled as the lane it is actually IN.
    const lane = evaln.status;

    // Pillar 2 — lane requirement gating: entering a lane recomputes the ticket's
    // role/diagnostic audit and, when a required reviewer (e.g. the Architect) has
    // not signed off, flags the ticket and dispatches that reviewer for a round-trip
    // back to the Developer. When a reviewer run is owed this hop (or a 'hard' gate
    // is unmet), the lane's NORMAL agent is suppressed until the review clears.
    const gate = await enforceLaneRequirements(env, db, runtimeService, new TicketAuditService(db), {
      tenantId:    args.tenantId,
      projectId:   args.projectId,
      taskId:      args.taskId,
      status:      lane,
      submittedBy: args.submittedBy,
      ...(args.force ? { force: true } : {}),
    });
    if (gate.blocked) {
      // INSTRUMENT THE BLOCK. This was the one non-run path in the whole trigger that
      // returned silently: every other refusal below emits `auto_run_skipped`, so a
      // ticket held here left NO row in `tool_audit_events` at all. Measured on task
      // 173 — held in `in_review` awaiting a `code-reviewer` sign-off, swept every few
      // minutes for eleven days, and its chain of custody showed an unbroken gap over
      // exactly that period. The lifecycle report could then only fall back to a stale
      // `human_gate` from before the lane was re-gated, because the condition actually
      // holding the ticket had never been written down.
      //
      // `evaluateTaskAutoRun` cannot supply this reason (it does not model the
      // requirement gate — see EVALUATED_AUTO_RUN_REASONS), so this recorded skip is
      // the ONLY evidence of it, and the ledger deliberately keeps it even when the
      // live gate answers `will_run`.
      await recordAutoRunSkip(env, db, {
        tenantId:      args.tenantId,
        taskId:        args.taskId,
        cloudAgentRef: evaln.candidate?.agentRef ?? evaln.assignedAgentRef ?? args.submittedBy,
        lane,
        reason:        'lane_requirement_gate',
        detail:        {
          taskId: args.taskId,
          lane,
          reason: 'lane_requirement_gate',
          ...(gate.dispatchedReviewers.length ? { dispatchedReviewers: gate.dispatchedReviewers } : {}),
          ...(gate.dispatchedProducers.length ? { dispatchedProducers: gate.dispatchedProducers } : {}),
        },
        result: `Auto-run skipped (lane_requirement_gate) for task ${args.taskId} on lane '${lane}': `
          + `awaiting role sign-off${gate.dispatchedReviewers.length ? ` — dispatched reviewer(s): ${gate.dispatchedReviewers.join(', ')}` : ''}`
          + `${gate.dispatchedProducers.length ? ` — dispatched producer(s): ${gate.dispatchedProducers.join(', ')}` : ''}.`,
      });
      args.onBlocked?.({ reason: 'lane_requirement_gate' });
      return false;
    }

    // A lane whose every candidate agent lacks its required capabilities is a
    // configuration error, not a silent no-op. Emit a `capability_mismatch` warning
    // so a mis-staffed lane is diagnosable (the triage diagnostic surfaces the same).
    if (evaln.decision.capabilityMismatches?.length) {
      // ONE claim for the whole mismatch SET (re-staffing the lane with a different
      // wrong-role agent IS a state change worth re-recording), then a row per agent so
      // each lands on that agent's own tool-audit timeline.
      const mismatchState = autoRunSkipState(
        lane,
        `capability_mismatch:${evaln.decision.capabilityMismatches.map((m) => m.agentRef).sort().join(',')}`,
      );
      const mismatchIsNew = await claimAutoRunSkipState(env, args.tenantId, args.taskId, mismatchState);
      for (const m of evaln.decision.capabilityMismatches) {
        if (!mismatchIsNew) continue;
        console.warn(
          `[capability_mismatch] task ${args.taskId} lane '${lane}': agent '${m.agentRef}' lacks required capabilities [${m.missing.join(', ')}] — skipped for auto-run`,
        );
        // Surface the skip as a first-class Observability event, not just a server
        // log: a mis-staffed lane whose candidate agent lacks its required
        // capabilities is a diagnosable configuration error that the Triage control
        // otherwise only shows on-demand. Task-scoped (no execution was created — the
        // run was skipped) + keyed to the agent ref so it lands in that agent's
        // tool-audit timeline alongside its runs. Best-effort (recordCloudToolEvent
        // swallows its own errors) so telemetry never blocks the trigger.
        await emitAutoRunSkip(db, {
          tenantId:      args.tenantId,
          taskId:        args.taskId,
          cloudAgentRef: m.agentRef,
          detail:        { taskId: args.taskId, lane, reason: 'capability_mismatch', agentRef: m.agentRef, missing: m.missing },
          result:        `Auto-run skipped: agent '${m.agentRef}' lacks required capabilities [${m.missing.join(', ')}] for lane '${lane}'.`,
        });
      }
    }
    // For every OTHER non-run reason (no_agent, human_gate, terminal_lane, no_lane,
    // no_board, already_running, same_lane_reentry, cooldown_active, not_executable,
    // tenant_token_limit) the trigger previously returned false with no surfaced
    // event, leaving a stuck ticket undiagnosable from the agent timeline. Emit one
    // best-effort Observability event for any skip reason NOT already covered by the
    // capability_mismatch loop above.
    if (!evaln.canRunNow && evaln.reason !== 'capability_mismatch') {
      const skipAgentRef =
        evaln.decision.agentRef ??
        evaln.staffedAgentRefs[0] ??
        evaln.assignedAgentRef ??
        args.submittedBy;
      await recordAutoRunSkip(env, db, {
        tenantId:      args.tenantId,
        taskId:        args.taskId,
        cloudAgentRef: skipAgentRef,
        lane,
        // `already_running` names the LIVE RUN in its state so a ticket that moves from
        // one blocking run to the next is re-recorded rather than suppressed as "same".
        reason:        evaln.reason,
        ...(evaln.liveExecution ? { stateDiscriminator: evaln.liveExecution.id } : {}),
        // NAME THE LIVE RUN. `already_running` on its own reads as "busy", which is
        // wrong for the case that actually freezes tickets: a run PAUSED on an
        // `ask_human` question counts as live and holds the ticket for up to the
        // 72-hour paused deadline. Recording the id + status turns a wall of
        // identical skips into "run #4413 has been waiting for a human since 04:40".
        detail: {
          taskId: args.taskId, lane, reason: evaln.reason,
          ...(evaln.cooldownRemainingMs ? { cooldownRemainingMs: evaln.cooldownRemainingMs } : {}),
          ...(evaln.liveExecution ? { liveExecutionId: evaln.liveExecution.id, liveExecutionStatus: evaln.liveExecution.status } : {}),
        },
        result: `Auto-run skipped (${evaln.reason}) for task ${args.taskId} on lane '${lane}'`
          + `${evaln.liveExecution ? ` — run #${evaln.liveExecution.id} is ${evaln.liveExecution.status}` : ''}.`,
      });
    }
    if (!evaln.canRunNow) {
      args.onBlocked?.({ reason: evaln.reason, cooldownRemainingMs: evaln.cooldownRemainingMs });
      return false;
    }

    // The ticket is about to RUN, so drop its skip-suppression marker: a stall that
    // recurs after a real run is new information, and must not be swallowed as a
    // repeat of the state recorded before the run.
    await clearAutoRunSkip(env, args.tenantId, args.taskId);

    // This ticket SHOULD run. On a request path, signal the KV work-gate so the next
    // frequent cron tick runs the backstop fan-out (dispatch within 5 min) even if
    // the live kickoff below is dropped by an evicted isolate — the exact
    // stranded-run case autonomousExecutionSweep exists to rescue. Never from the
    // fan-out itself (see shouldSignalCronGate). Best-effort KV put; the 30-min floor
    // sweep backstops a lost signal. See operations/workIndicators.ts.
    if (shouldSignalCronGate(args.signalCronGate)) {
      await signalPendingWork(env);
      // The event half: the same lane entry runs the backstop fan-out (a no-op inside an operation's own run).
      void triggerOperation(env, undefined, 'auto-exec');
    }

    // Hand the lane's agent + model to the single surface-aware dispatcher (the
    // `cloudAgentRef` payload key is the existing dispatch contract — the V2 agent
    // ref the dispatcher resolves + attributes the run to). `laneKey` records which
    // lane this run serves so a completion that re-enters the SAME lane (a loop) is
    // suppressed by the same-lane guard above on the next hop.
    const payloadObj: { cloudAgentRef?: string; model?: string; laneKey?: string; runtime?: string } = { laneKey: lane };
    // Same fallback chain as the skip row above: a lane whose decision carries no agent
    // still dispatches as its candidate / the ticket owner, and the run must say so.
    const dispatchAgentRef = evaln.decision.agentRef ?? evaln.candidate?.agentRef ?? evaln.assignedAgentRef ?? undefined;
    if (dispatchAgentRef) payloadObj.cloudAgentRef = dispatchAgentRef;
    if (evaln.decision.model) payloadObj.model = evaln.decision.model;
    if (evaln.decision.runtime) payloadObj.runtime = evaln.decision.runtime;

    // ── THE BACKPLANE THE LANE WAS STAFFED ON ───────────────────────────────────
    // `swimlane_agent_assignments.runtime`/`target` were never read on this path, so a
    // lane pinned to an on-prem machine (or a specific remote host) was dispatched to
    // the cloud anyway — the operator's runtime choice discarded on every drag. Resolve
    // it to the `agentHostId` the dispatcher already accepts. Null = cloud, which is
    // exactly what every lane resolved to before.
    const laneAgentHostId = await resolveLaneAgentHostId(
      db, args.tenantId, evaln.decision.runtime, evaln.decision.target,
    ).catch(() => null);

    // ── ROLE ATTRIBUTION ON A LIFECYCLE-MANAGED BOARD ────────────────────────────
    // A managed board refuses any dispatch whose payload carries no role
    // (`authorizeManagedTaskExecution`), and the bare payload above never carried one —
    // so on a managed board this trigger could never dispatch AT ALL. It threw at the
    // dispatcher, the catch below wrote `auto_run_error`, and because the throw preceded
    // the execution row there was no failure to count: the breaker and the cooldown never
    // engaged and the refusal repeated every sweep forever. See `managedLaneRoles.ts`.
    //
    // The evaluator now resolves the role AND the agent together from the SAME authority
    // the guard enforces, so the payload built here is accepted by construction. The run
    // goes out through `requestRoleRun`, which additionally marks the manifest slot
    // `in_progress` — the record that this stage was asked, and what lets the lane's
    // sign-off round-trip proceed on the next hop.
    const roleRun: RoleRunRequest | null = evaln.managedRole
      ? {
        tenantId: args.tenantId,
        projectId: args.projectId,
        taskId: args.taskId,
        roleKey: evaln.managedRole.roleKey,
        roleName: roleDisplayName(evaln.managedRole.roleKey),
        agentRef: evaln.managedRole.agentRef,
        model: evaln.decision.model ?? null,
        laneKey: lane,
        kind: 'producer',
        submittedBy: composeDispatcherLabel(args.submittedBy, 'producer', evaln.managedRole.roleKey),
        // The lane's staffed backplane, honoured on this branch too. It was resolved
        // above and then dropped here, so a MANAGED board whose lane was pinned to an
        // on-prem machine had every role run sent to the cloud instead -- the operator's
        // runtime choice discarded on exactly the boards that govern it most tightly.
        ...(laneAgentHostId != null ? { agentHostId: laneAgentHostId } : {}),
      }
      : null;

    // Collect the dispatcher's deferred executor kickoff (`orchestrate()`) and AWAIT
    // it here instead of letting it re-register on the (already-closed) request
    // `executionCtx`. We are off the response path, so awaiting the kickoff costs
    // nothing the user waits on — but it guarantees the run is actually started
    // rather than created-then-dropped. See this function's header for the why.
    const payload = roleRun
      ? buildRoleRunPayload(roleRun)
      : (Object.keys(payloadObj).length > 0 ? JSON.stringify(payloadObj) : undefined);

    // GOVERNANCE APPROVAL GATE — the autonomous path used to bypass this entirely.
    // The gate was route-private in `runtimeRoutes`, so only HTTP submits were held
    // for manager sign-off: a high/urgent ticket dragged into a staffed lane (or
    // swept up by cron) started a billable run with no approval at all, which is the
    // exact control the /api/approvals queue exists to enforce. It is idempotent —
    // an outstanding pending row is reused rather than stacked on every sweep tick —
    // and it persists `payload` so a manager's later approval replays THIS run, not
    // a differently-shaped one. Hence gating AFTER `payloadObj` is built.
    const [gateTask] = await db.select({
      id:                   tasks.id,
      title:                tasks.title,
      priority:             tasks.priority,
      projectId:            tasks.projectId,
      assignedAgentHostId:  tasks.assignedAgentHostId,
    }).from(tasks).where(eq(tasks.id, args.taskId)).limit(1);

    if (gateTask) {
      const gate = await evaluateExecutionApprovalGate(
        db, args.tenantId, args.submittedBy, gateTask, null, { payload },
      );
      if (!gate.allowed) {
        // Not a failure: the approval row is created and the manager notified. Same
        // `false` every other "didn't run" path returns — but it gets its own event
        // so the board can distinguish "awaiting sign-off" from "lane not staffed".
        await recordCloudToolEvent(db, {
          tenantId:      args.tenantId,
          cloudAgentRef: evaln.decision.agentRef ?? args.submittedBy,
          executionId:   null,
          sessionKey:    `task:${args.taskId}`,
          toolName:      AUTO_RUN_AWAITING_APPROVAL_TOOL,
          category:      'planning',
          detail:        { taskId: args.taskId, lane, approvalId: gate.approvalId, reason: gate.reason },
          result:        `Auto-run held for approval (${gate.reason}) on task ${args.taskId}, lane '${lane}'.`.slice(0, 300),
        }).catch((error) => { /* best-effort telemetry — never block the trigger */ 
          reportCaughtError(error, { source: "application/swimlane/laneEntryTrigger.ts", operation: "maybeAutoRunOnLaneEntry" });
        });
        return false;
      }
    }

    if (roleRun) {
      // `requestRoleRun` owns dispatch + slot attribution + the activity row, and returns
      // null when the dispatcher refused (cap, breaker, cooldown) — which it has already
      // recorded as a skip. A refusal is NOT a dispatch, so say so and return false
      // rather than reporting a run that never started.
      const { executionId } = await requestRoleRun(env, db, runtimeService, new TicketParticipantsService(db), roleRun);
      if (executionId == null) return false;
    } else {
      const deferred: Promise<unknown>[] = [];
      const outcome = await dispatchCloudRunForTask(env, db, runtimeService, (p) => { deferred.push(Promise.resolve(p)); }, {
        taskId: args.taskId,
        tenantId: args.tenantId,
        payload,
        submittedBy: args.submittedBy,
        // Honour the lane's staffed backplane. Undefined (cloud) leaves the dispatcher's
        // own host-pin resolution untouched, so a cloud lane behaves exactly as before.
        ...(laneAgentHostId != null ? { agentHostId: laneAgentHostId } : {}),
        // The rows the evaluation above already loaded. The dispatcher still runs
        // the breaker on them itself — this only spares it the second query.
        execMemo,
      });
      await Promise.allSettled(deferred);
      // Same contract as the role branch: the dispatcher records its own refusal (a replay
      // the admission dedupes names the live run there), and a refusal is not a dispatch.
      if (outcome.executionId == null) return false;
    }

    // Autonomy TOOK this hop. Every REFUSAL above is recorded, but a success used to
    // leave only an `executions` row — so "did autonomy advance this ticket, or did a
    // human?" could only ever be inferred, never read. Recording the positive decision
    // alongside the negatives makes the ticket's lifecycle ledger a complete chain:
    // the auditor sees the decision AND the run it produced, on the same lane, in order.
    // Same task-scoped session key the skip events use, so one query returns them all.
    // Best-effort — telemetry must never turn a dispatched run into a reported failure.
    await recordCloudToolEvent(db, {
      tenantId:      args.tenantId,
      cloudAgentRef: dispatchAgentRef ?? args.submittedBy,
      executionId:   null,
      sessionKey:    `task:${args.taskId}`,
      toolName:      AUTO_RUN_DISPATCHED_TOOL,
      category:      'planning',
      detail:        {
        taskId: args.taskId, lane, reason: 'will_run',
        agentRef: dispatchAgentRef ?? null, submittedBy: args.submittedBy,
        // Which backplane actually took the run — without it the ledger cannot tell an
        // on-prem lane dispatch from a cloud one.
        runtime: evaln.decision.runtime ?? 'cloud', agentHostId: laneAgentHostId,
        // The ROLE the run was attributed to, on a managed board. Without it the ledger
        // cannot tell a Coordinator-issued stage run from a generic lane dispatch.
        ...(evaln.managedRole ? { roleKey: evaln.managedRole.roleKey, roleSource: evaln.managedRole.source } : {}),
      },
      result:        (`Auto-run dispatched for task ${args.taskId} on lane '${lane}'`
        + `${dispatchAgentRef ? ` as ${dispatchAgentRef}` : ''}`
        + `${evaln.managedRole ? ` acting as '${evaln.managedRole.roleKey}'` : ''}.`).slice(0, 300),
    }).catch((error) => { /* best-effort telemetry — never block the trigger */ 
      reportCaughtError(error, { source: "application/swimlane/laneEntryTrigger.ts", operation: "maybeAutoRunOnLaneEntry" });
    });
    return true;
  } catch (err) {
    // Best-effort: the status change already succeeded; an autonomous-run failure
    // must not surface as a failed PATCH/create — so we still return false.
    //
    // But a THROW is not a decision. Every non-run REASON above is instrumented via
    // `auto_run_skipped`; without this event an exception (DB blip, dispatcher throw,
    // "I/O on behalf of a different request") is indistinguishable from "lane not
    // staffed" and leaves no trace at all. That blindness is precisely what hid the
    // original dropped-dispatch bug, so the error gets its own distinct event.
    const message = errorMessageOf(err);
    const stack = err instanceof Error ? err.stack ?? null : null;
    // Recorded so the autonomy summary can group trigger errors by cause (AE-04).
    const errorClass = classifyTriggerError(err);
    const errorName = err instanceof Error ? err.name : typeof err;
    reportCaughtError(err, { source: "application/swimlane/laneEntryTrigger.ts", operation: "maybeAutoRunOnLaneEntry", context: { logMessage: `[auto_run_error] task ${args.taskId} lane '${args.status}':`, details: err } });
    // STATE-GATED, like every skip beside it. An error is not exempt from the write
    // amplification rule: the sweep re-evaluates a broken ticket every few minutes, and
    // a recurring exception (a managed refusal before it became a first-class skip, a
    // persistent DB blip) wrote the identical row forever — after the skip paths were
    // gated this was the LAST unbounded writer in the trigger. The state includes the
    // message, so a DIFFERENT error is still recorded immediately, and the ledger's
    // `DISTINCT ON (session_key) ORDER BY ts DESC` read is unaffected either way.
    if (await claimAutoRunSkipState(env, args.tenantId, args.taskId, autoRunSkipState(args.status, `error:${message}`))) {
      await recordCloudToolEvent(db, {
        tenantId:      args.tenantId,
        cloudAgentRef: args.submittedBy,
        executionId:   null,
        sessionKey:    `task:${args.taskId}`,
        toolName:      AUTO_RUN_ERROR_TOOL,
        category:      'error',
        detail:        { taskId: args.taskId, lane: args.status, error: message, errorClass, errorName, stack },
        result:        `Auto-run failed with an error for task ${args.taskId} on lane '${args.status}': ${message}`.slice(0, 300),
      }).catch((error) => { /* telemetry is best-effort — never rethrow out of the trigger */ 
        reportCaughtError(error, { source: "application/swimlane/laneEntryTrigger.ts", operation: "maybeAutoRunOnLaneEntry" });
      });
    }
    return false;
  }
}

/** What a writer knows when it lands a ticket in a lane. `projectId` / `status` are
 *  optional: whatever is missing is resolved from the task row in one query. */
export interface LaneEntrySignal {
  tenantId: number;
  taskId: number;
  /** The ticket's project, when the writer already has it (skips a lookup). */
  projectId?: number | null;
  /** The lane the ticket now sits in, when the writer already has it. */
  status?: string | null;
  /** Attribution for the dispatched run (e.g. 'system:board-sync'). */
  submittedBy: string;
  /** The lane the ticket came FROM, for the same-lane re-entry loop guard. */
  originLaneKey?: string;
  /** Reuse the caller's RuntimeService instead of building one. */
  runtimeService?: RuntimeService;
  /** The mutation that landed it, when it was an UPDATE (see {@link routeLaneEntry}). */
  change?: LaneEntryChange;
}

/** A ticket write as the lane trigger sees it: the trigger inputs before and after.
 *  `before` null is a create. */
export interface LaneEntryChange {
  before: LaneEntryInputs | null;
  after: LaneEntryInputs;
}

/**
 * WHICH ENGINE runs the lane. The board's own configuration decides:
 *
 *  • a LIFECYCLE-MANAGED board hands the ticket to `onManagedBoard` (the multi-role
 *    manager state machine) when the caller supplies one;
 *  • a lane the simple executor cannot express — several staffed agents, a success
 *    policy, a lane action, a browser-claimed agent — is driven by the
 *    SwimlaneCoordinator — except a WRITE-SCOPED ticket, which goes to the cloud dispatcher below (`dispatchWriteScope.ts`);
 *  • everything else keeps the direct one-agent lane trigger.
 *
 * Every lane-entry caller goes through here, so the two engines cannot diverge by which
 * door the ticket came in.
 */
export async function routeLaneEntry(
  env: Env,
  db: Db,
  runtimeService: RuntimeService,
  args: {
    tenantId: number;
    projectId: number;
    taskId: number;
    status: string;
    submittedBy: string;
    originLaneKey?: string;
    /** What a lifecycle-managed board does. Omitted → the managed branch is SKIPPED and the
     *  ticket goes to the coordinator / one-agent engine, which is what the internal
     *  `onTaskLandedInLane` writers have always done AND what a caller already INSIDE the
     *  manager state machine (coordinateTicket, ManagerService, triageStage) must do: it
     *  cannot re-enter the manager, and nothing below this branch ever calls the manager. */
    onManagedBoard?: () => Promise<void>;
    /**
     * The ticket write behind this call. When it cannot change the outcome
     * ({@link mutationCanTriggerLaneEntry}) nothing is evaluated: every engine below
     * starts with board / lane / execution reads. Omitted by callers that are not a
     * ticket write (staffing backfill) or that always land a ticket (creates).
     */
    change?: LaneEntryChange;
  } & LaneEntryRunOptions,
): Promise<boolean> {
  if (args.change && !mutationCanTriggerLaneEntry(args.change.before, args.change.after)) return false;
  if (args.onManagedBoard) {
    const board = await findCanonicalBoard(db, args.projectId, args.tenantId).catch(() => null);
    if (board?.lifecycleManaged) {
      await args.onManagedBoard().catch((error) => {
        reportCaughtError(error, { source: 'application/swimlane/laneEntryTrigger.ts', operation: 'routeLaneEntry:managed' });
      });
      // The manager pass re-ranks and assigns the backlog the lane entry just changed; parked dispatches get a retry.
      void triggerOperation(env, undefined, 'manager');
      void triggerDeferredDispatch(env);
      return true;
    }
  }

  // Callers that used to enter the engine directly never saw a throw, so the router keeps that contract.
  // The coordinator gets the same dispatch options the engine honours (force, token verdict, onBlocked) and re-reads the
  // ticket's lane itself, so a stale `args.status` snapshot cannot drag a ticket back.
  const staged = await tryCoordinatorLaneEntry(env, db, runtimeService, {
    tenantId: args.tenantId, projectId: args.projectId, taskId: args.taskId, status: args.status,
    submittedBy: args.submittedBy,
    ...(args.force ? { force: true } : {}),
    ...(args.tenantTokens ? { tenantTokens: args.tenantTokens } : {}),
    ...(args.onBlocked ? { onBlocked: args.onBlocked } : {}),
  }).catch((error) => {
    reportCaughtError(error, { source: 'application/swimlane/laneEntryTrigger.ts', operation: 'routeLaneEntry:coordinator' });
    return 'refused' as const;
  });
  if (staged !== 'not_applicable') return staged === 'started';

  return maybeAutoRunOnLaneEntry(env, db, runtimeService, {
    tenantId: args.tenantId,
    projectId: args.projectId,
    taskId: args.taskId,
    status: args.status,
    submittedBy: args.submittedBy,
    ...(args.originLaneKey ? { originLaneKey: args.originLaneKey } : {}),
    ...(args.tenantTokens ? { tenantTokens: args.tenantTokens } : {}),
    ...(args.force ? { force: true } : {}),
    ...(args.signalCronGate === false ? { signalCronGate: false } : {}),
    ...(args.onBlocked ? { onBlocked: args.onBlocked } : {}),
  });
}

/**
 * THE funnel: fire the canonical lane trigger for a ticket that a writer just
 * landed in a lane. Resolves any missing `projectId` / `status` from the row,
 * builds a RuntimeService if the caller has none, and never throws (a telemetry
 * or dispatch failure must never fail the write that produced the ticket).
 *
 * Callers: board-sync inbound (`boardsync/drizzleStore.upsertTask`), the QA finding
 * router, the repo-analysis run route and the quality "fix with agent" route.
 * The trigger itself is idempotent (it dedupes on a live execution), so calling it
 * after a writer has already started its own run is a safe no-op — the evaluation
 * returns `already_running`.
 */
export async function onTaskLandedInLane(env: Env, db: Db, signal: LaneEntrySignal): Promise<boolean> {
  try {
    // Before the row lookup below: a write that cannot change the outcome costs nothing.
    if (signal.change && !mutationCanTriggerLaneEntry(signal.change.before, signal.change.after)) return false;
    let projectId = signal.projectId ?? null;
    let status = signal.status ?? null;
    if (projectId == null || status == null) {
      const [row] = await db
        .select({ projectId: tasks.projectId, status: tasks.status })
        .from(tasks)
        .where(eq(tasks.id, signal.taskId))
        .limit(1);
      if (!row) return false;
      projectId ??= row.projectId;
      status ??= row.status;
    }
    if (projectId == null || !status) return false;

    const runtimeService = signal.runtimeService ?? buildRuntimeService(env, db);
    return await routeLaneEntry(env, db, runtimeService, {
      tenantId:  signal.tenantId,
      projectId,
      taskId:    signal.taskId,
      status,
      submittedBy: signal.submittedBy,
      ...(signal.originLaneKey ? { originLaneKey: signal.originLaneKey } : {}),
    });
  } catch (err) {
    // The trigger instruments its OWN throws; this catch only covers the resolution
    // step above, which must never break the writer that produced the ticket.
    reportCaughtError(err, { source: "application/swimlane/laneEntryTrigger.ts", operation: "onTaskLandedInLane", context: { logMessage: `[lane-entry] resolve failed for task ${signal.taskId}`, details: err } });
    return false;
  }
}
