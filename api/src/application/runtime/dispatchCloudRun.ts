/**
 * The canonical cloud-run dispatcher — create AND start a run for a ticket.
 *
 * This is the ONE choke point every autonomous cloud entry funnels through (the
 * lane trigger, the lane requirement gate, the AI Manager, the validator /
 * security / incident dispatchers, the CI-webhook auto-fix loop, plus the HTTP
 * submit routes), which is why the backpressure guards live here rather than in
 * any one caller — see {@link dispatchCloudRunForTask}.
 *
 * WHY IT IS IN THE APPLICATION LAYER. It used to live in
 * `presentation/routes/runtimeRoutes`, and six application modules imported it
 * from there — an inverted dependency arrow that made an HTTP adapter
 * load-bearing for business logic, froze the route file against being split, and
 * kept a latent import cycle alive (`check-application-layering` is the ratchet
 * that froze it). Nothing here needs a request: it takes `env`, `db`, the
 * runtime service and a `waitUntil`, exactly as its non-HTTP callers always
 * supplied them. The routes now import it from here like everyone else.
 *
 * This module is the public path of the dispatcher: the refusal vocabulary
 * (`cloudDispatchOutcome`), the run shapes (`submittedExecution`) and the post-submit core
 * (`startDispatchedExecution`) live in their own modules and are re-exported below.
 */
import { and, eq } from 'drizzle-orm';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { RuntimeService } from './RuntimeService';
import { parseCloudAgentRef } from './cloudDispatch';
import { recordCloudToolEvent } from './cloudAgentEngine';
import { recordAutoRunSkip, clearAutoRunSkip } from './autoRunSkipLedger';
import { enforceCloudRunCap } from './cloudRunLedger';
import { preflightDispatchEntitlements } from './dispatchEntitlements';
import { agentExecutionEnabledCached } from './agentExecutionGate';
import { assessRerunBackoff, type AutoRunReason } from '../swimlane/evaluateAutoRun';
import { authorizeManagedTaskExecution } from '../kanban/managedExecutionGuard';
import { markLifecycleNeutral, describeAuthority, MANAGED_OVERRIDE_EVENT } from './executionAuthority';
import type { ExecutionReadMemo } from './executionReadMemo';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { projects, tasks } from '../../infrastructure/database/schema';
import { admissionOutcome, admissionRefusalOf, cloudStartRefusalOf, preAdmitRun } from './dispatchAdmission';
import { admitDispatchWindow } from './dispatchWindow';
import type { DeferredParkRequest } from './deferredDispatch';
import { submittingUserId } from './dispatcherLabel';
import { triggerOperation } from '../operations/triggerOperation';
import { refuse, type CloudDispatchOutcome } from './cloudDispatchOutcome';
import type { ExecutionTaskRow, SubmittedExecution } from './submittedExecution';
import { startDispatchedExecution } from './startDispatchedExecution';

export { ENTITLEMENT_REFUSALS, dispatchError } from './cloudDispatchOutcome';
export type { CloudDispatchOutcome, CloudDispatchRefusalReason } from './cloudDispatchOutcome';
export { storedPayloadOf } from './submittedExecution';
export type { ExecutionTaskRow, SubmittedExecution } from './submittedExecution';
export { startDispatchedExecution } from './startDispatchedExecution';

/**
 * Context-free dispatch: create AND start a cloud run for a task. Used by every
 * non-HTTP dispatcher (the lane trigger, the lane requirement gate's reviewer /
 * producer runs, the AI Manager, the validator / security / incident dispatchers,
 * the CI-webhook auto-fix loop). Returns the new execution id, or — when it refuses —
 * a {@link CloudDispatchRefusal} naming WHICH of its guards declined and what would
 * clear it, so no caller has to guess (see that type for the failure that motivated it).
 *
 * ── THIS IS WHERE BACKPRESSURE LIVES ────────────────────────────────────────────
 * The consecutive-failure breaker and the re-run cooldown used to sit inside
 * `evaluateTaskAutoRun`, which only the lane trigger consults — so the nine other
 * callers below dispatched with no backpressure whatsoever. Measured on task 467:
 * 134 runs, all failing on the same cloud-run-cap message, every five minutes, with
 * a three-strike breaker that never saw one of them.
 *
 * Both guards therefore run HERE, at the single choke point every autonomous cloud
 * entry already funnels through, so a dispatch path cannot opt out of them by
 * construction. `force` is the deliberate, explicit override for a HUMAN-initiated
 * dispatch (Run now, a manager approving a held run, "fix with agent") — a person
 * clicking is the same override the breaker always honoured.
 *
 * The cloud-run cap is NOT subject to `force`: it is a billing entitlement, not
 * backpressure, so a human cannot click past it either. It is checked BEFORE the
 * execution row is created, so a quota refusal no longer materialises as a `failed`
 * run that every scheduler then retries as though it were transient.
 */
export async function dispatchCloudRunForTask(
  env: Env,
  db: Db,
  runtimeService: RuntimeService,
  waitUntil: (p: Promise<unknown>) => void,
  params: {
    taskId: number; tenantId: number; payload?: string; submittedBy?: string;
    agentHostId?: number | null;
    /** HUMAN-initiated dispatch: skip the failure breaker + re-run cooldown (never
     *  the cloud-run cap). Autonomous callers must leave this unset. */
    force?: boolean;
    /** A ONE-SHOT dispatcher that no sweep re-evaluates (CI auto-fix, incident, security,
     *  validation): a `deferred` admission is parked and retried by the `deferred-dispatch`
     *  sweep instead of being dropped. Lane and role dispatchers leave this unset (`auto-exec`
     *  re-sweeps them). */
    parkIfDeferred?: DeferredParkRequest;
    /**
     * A request-scoped memo of the ticket's execution rows (DISP-R1). Supplying it
     * saves ONE query on a path that just read the same list — the lane trigger,
     * which loads it in `evaluateTaskAutoRun` microseconds earlier.
     *
     * It carries ROWS, never a verdict. The breaker below still calls
     * `assessRerunBackoff` on them itself, so a caller can spare the dispatcher a
     * round trip but cannot talk it out of refusing. Handing in a precomputed
     * verdict is the one thing this deliberately does not allow: it would let a
     * dispatch path opt out of the breaker, which is the bug the choke point
     * exists to make impossible.
     */
    execMemo?: ExecutionReadMemo;
    /**
     * Called with the new execution's id AFTER its row exists and BEFORE the run starts — the
     * window a caller needs to attach a fact the run must read at its first tick (PRD 48 §4.6:
     * a person's merge grant, which the run's prep reads to state it). Never fails the dispatch:
     * the hook owns its own error handling.
     */
    onSubmitted?: (executionId: number) => Promise<void>;
  },
): Promise<CloudDispatchOutcome> {
  // A dispatch is when stranded executions are failed so they stop holding capacity: the lazy half of `exec-reaper` (throttled by the operation).
  void triggerOperation(env, undefined, 'exec-reaper', 'lazy');
  const [taskRow] = await db
    .select({
      id: tasks.id, title: tasks.title, description: tasks.description,
      assignedAgentHostId: tasks.assignedAgentHostId, assignedAgentRef: tasks.assignedAgentRef,
      assignedUserId: tasks.assignedUserId,
      // The lane is part of an auto-run skip's STATE (see autoRunSkipLedger): the same
      // refusal on a different lane is a different fact about the ticket.
      status: tasks.status,
      priority: tasks.priority, projectId: tasks.projectId,
      // The ticket's write scope (HOST-G015): read here so the dispatcher needs no second query.
      writePaths: tasks.writePaths,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.id, params.taskId), eq(projects.tenantId, params.tenantId)))
    .limit(1);
  if (!taskRow) return refuse('task_not_found');

  // The workspace switch — a REFUSAL, not the exception `RuntimeService.submit` would
  // throw further in. Every dispatch path comes through here (lane entry, the manager's
  // role runs, sign-off drives, Run now), and each of them used to get as far as submit,
  // throw, and be logged as a dispatcher failure: thirteen per cron tick in production
  // for one workspace that had simply been switched off. Submit still enforces it
  // authoritatively; this is the cheap cached pre-check (see agentExecutionGate.ts).
  if (!(await agentExecutionEnabledCached(env, db, params.tenantId))) return refuse('execution_disabled');

  const submittedBy = params.submittedBy ?? 'system:autofix';

  // (0) MANAGED AUTHORIZATION — a REFUSAL, not an exception.
  //
  // This used to `throw`, and the throw was the whole failure mode: it happens BEFORE the
  // execution row exists, so nothing counted it. The lane trigger's catch recorded a raw
  // `auto_run_error` (unbounded — one row per sweep tick, on a database held under
  // $5/month), the failure breaker and the re-run cooldown never saw a failure to back
  // off from, and every other caller `.catch(() => null)`d it into silence. A managed
  // board therefore refused every autonomous dispatch forever, invisibly.
  //
  // It is the same KIND of answer as the two guards below — "this run must not start,
  // and here is why" — so it is recorded and returned the same way: through the
  // state-gated skip ledger, with a real `AutoRunReason` the lifecycle ledger can resolve.
  const authorization = await authorizeManagedTaskExecution(db, params.tenantId, params.taskId, params.payload);
  // A MANAGED board admitted a run that names no stage role, on a declared authority —
  // a person directing execution, or platform machinery. Two things are owed for that,
  // and both are owed HERE, at the one point that knows the board is managed AND that
  // this run carries no attribution (the caller knows neither):
  //
  //  1. The run is made LIFECYCLE-NEUTRAL. It executes and reports, but it may not move
  //     the lane or satisfy a manifest slot — so the sign-off gate it stepped around
  //     cannot also be stepped over, and the control the guard exists to enforce is
  //     exactly as intact after the override as before it.
  //  2. The override is RECORDED against the ticket, naming who authorized it and why.
  //     An override nobody can see afterwards is indistinguishable from a hole.
  let payload = params.payload;
  if (authorization.allowed && authorization.authority) {
    payload = markLifecycleNeutral(payload);
    await recordCloudToolEvent(db, {
      tenantId:      params.tenantId,
      cloudAgentRef: taskRow.assignedAgentRef ?? submittedBy,
      executionId:   null,
      sessionKey:    `task:${params.taskId}`,
      toolName:      MANAGED_OVERRIDE_EVENT,
      category:      'planning',
      detail:        { taskId: params.taskId, lane: taskRow.status, authority: authorization.authority, submittedBy },
      result:        `Managed-board gate overridden by ${describeAuthority(authorization.authority)}. The run cannot advance the lane or satisfy a sign-off slot.`.slice(0, 300),
    }).catch((error) => {
      // The run is authorized either way — telemetry must never block it. But an
      // override whose audit row failed to write is exactly the case an operator needs
      // to hear about, so it is REPORTED rather than swallowed.
      reportCaughtError(error, { source: 'application/runtime/dispatchCloudRun.ts', operation: 'managed_gate_override_audit', context: { logMessage: '[managed-override] audit row failed to write', details: { tenantId: params.tenantId, taskId: params.taskId } } });
    });
  }
  if (!authorization.allowed) {
    await recordAutoRunSkip(env, db, {
      tenantId: params.tenantId,
      taskId: params.taskId,
      cloudAgentRef: taskRow.assignedAgentRef ?? submittedBy,
      lane: taskRow.status,
      reason: 'managed_no_role' satisfies AutoRunReason,
      detail: {
        taskId: params.taskId, reason: 'managed_no_role' satisfies AutoRunReason,
        managed: authorization.managed, refusal: authorization.reason ?? null, submittedBy,
      },
      result: `Dispatch refused: ${authorization.reason ?? 'managed execution is not authorized'}`,
    });
    return refuse('managed_no_role', authorization.reason);
  }

  // (1) CLOUD-RUN CAP — checked before the execution row exists. A quota refusal is
  // not a run that failed; it is a run that must not start, and it cannot clear by
  // retrying (only a new billing month or an upgrade clears it). Creating a `failed`
  // execution for it is what made every scheduler treat it as a transient blip and
  // retry it on the next tick. Refuse, record WHY against the ticket, create nothing.
  //
  // ONLY for a cloud-bound dispatch. On-prem runs execute on the user's own machine
  // and are unlimited by policy (it is what the refusal message itself promises), so
  // a task with a pinned host skips the pre-flight entirely. Delivery to that host can
  // still fail and fall through to cloud — which is why the gate inside
  // `startDispatchedExecution` stays, and why `cloudGate` is only handed down when it
  // was actually resolved here.
  const hostPinned = (params.agentHostId ?? taskRow.assignedAgentHostId) != null;

  // (1a) ADMISSION, pre-row (PRD 09 D6 / D8): one live run per ticket and the plan's
  // concurrent cap, refused BEFORE a row exists so no failed run is left for the circuit
  // breaker. An AUTONOMOUS caller gets `deferred` (see `admissionOutcome`). The cap look is
  // skipped for a pinned host only as a shortcut: a pinned run that falls back to the cloud is
  // admitted again, after its row exists, in `startDispatchedExecution`.
  const actingUserId = submittingUserId(submittedBy);
  const admissionCtx = {
    tenantId: params.tenantId, taskId: params.taskId, cloudAgentRef: taskRow.assignedAgentRef ?? submittedBy,
    lane: taskRow.status as string | null, submittedBy, force: params.force === true,
    ...(params.parkIfDeferred ? { park: { ...params.parkIfDeferred, payload: params.payload, agentHostId: params.agentHostId } } : {}),
  };
  const preAdmission = await preAdmitRun(env, db, { tenantId: params.tenantId, taskId: params.taskId, actingUserId, checkCap: !hostPinned });
  if (preAdmission) return admissionOutcome(env, db, preAdmission, admissionCtx);

  const cloudGate = hostPinned ? undefined : await enforceCloudRunCap(db, params.tenantId, env);
  if (cloudGate && !cloudGate.allowed) {
    await recordAutoRunSkip(env, db, {
      tenantId: params.tenantId,
      taskId: params.taskId,
      cloudAgentRef: taskRow.assignedAgentRef ?? submittedBy,
      lane: taskRow.status,
      reason: 'cloud_run_limit',
      // `reason` must be a real AutoRunReason: the lifecycle ledger reads this blob to
      // resolve the ticket's stall reason, and an off-vocabulary value would resolve to
      // no explanation at all — the silent-gap failure mode this whole pass removes.
      detail: {
        taskId: params.taskId, reason: 'cloud_run_limit' satisfies AutoRunReason, retryable: false,
        used: cloudGate.used, limit: cloudGate.limit, plan: cloudGate.effectivePlan, submittedBy,
      },
      result: `Dispatch refused: monthly cloud-run allowance reached (${cloudGate.used}/${cloudGate.limit} on the ${cloudGate.effectivePlan} plan). Retrying will not clear this — upgrade at builderforce.ai/pricing. On-prem and VS Code runs stay unlimited.`,
    });
    return refuse('cloud_run_limit', `${cloudGate.used}/${cloudGate.limit} runs used on the ${cloudGate.effectivePlan} plan.`);
  }

  // (1b) MODEL ENTITLEMENT + PER-AGENT BUDGET (MK-09-E6 / MK-09-B1). Billing
  // entitlements, like the cloud-run cap: checked before a row exists, and a human
  // click cannot override them. A plan-lookup or spend-table miss fails open inside
  // the preflight (no refusal) so a blip does not halt every dispatch.
  const entitlement = hostPinned ? null : await preflightDispatchEntitlements(env, db, {
    tenantId: params.tenantId,
    submittedBy,
    payload,
    cloudAgentRef: parseCloudAgentRef(payload) ?? taskRow.assignedAgentRef ?? undefined,
  });
  if (entitlement) return { executionId: null, refusal: entitlement };

  // (2) FAILURE BREAKER + RE-RUN COOLDOWN — the same verdict `evaluateTaskAutoRun`
  // shows in triage, applied to EVERY autonomous dispatcher rather than only the lane
  // trigger. A human dispatch (`force`) overrides, exactly as it always did.
  if (!params.force) {
    const backoff = assessRerunBackoff(
      // Same rows either way — the memo only decides whether they cost a query.
      params.execMemo
        ? await params.execMemo.listByTask(params.taskId)
        : (await runtimeService.listByTask(params.taskId, { slim: true })).map((e) => e.toPlain()),
      Date.now(),
    );
    if (backoff.blockedBy) {
      await recordAutoRunSkip(env, db, {
        tenantId: params.tenantId,
        taskId: params.taskId,
        cloudAgentRef: taskRow.assignedAgentRef ?? submittedBy,
        lane: taskRow.status,
        // The failure COUNT is part of the state: each additional failed run is a real
        // change (it is what walks the ticket toward the breaker), not a repeat.
        reason: backoff.blockedBy,
        stateDiscriminator: backoff.consecutiveFailures,
        detail: {
          taskId: params.taskId, reason: backoff.blockedBy, submittedBy,
          consecutiveFailures: backoff.consecutiveFailures,
          ...(backoff.cooldownRemainingMs ? { cooldownRemainingMs: backoff.cooldownRemainingMs } : {}),
        },
        result: `Dispatch refused (${backoff.blockedBy}) for task ${params.taskId}: ${backoff.consecutiveFailures} consecutive failed runs. A human "Run now" overrides.`,
      });
      return refuse(backoff.blockedBy, `${backoff.consecutiveFailures} consecutive failed run(s).`);
    }

    // (2b) DISPATCH WINDOW — the tenant's ceiling on event-triggered dispatch, held across
    // triggers (no tick owns a budget any more). Taken LAST among the pre-row refusals, so a
    // dispatch that was going to be refused anyway never spends a slot. A person's Run now
    // (`force`) skips it; the refusal is admission, so the ticket is retried when it reopens.
    const windowFull = await admitDispatchWindow(env, params.tenantId);
    if (windowFull) return admissionOutcome(env, db, windowFull, admissionCtx);
  }

  // A per-run pinned host (e.g. an approved high-priority on-prem run) overrides
  // the task's assignee for THIS dispatch so host targeting survives the replay.
  // `writePaths` was selected above, so it is carried as LOADED (null = unscoped) and the
  // dispatch core never reads the ticket again for it.
  const effectiveTaskRow = (params.agentHostId != null
    ? { ...taskRow, assignedAgentHostId: params.agentHostId, writePaths: taskRow.writePaths ?? null }
    : { ...taskRow, writePaths: taskRow.writePaths ?? null }) as ExecutionTaskRow;

  const execution = await runtimeService.submit({
    taskId: params.taskId,
    agentHostId: effectiveTaskRow.assignedAgentHostId ?? undefined,
    tenantId: params.tenantId,
    submittedBy,
    // `payload`, not `params.payload`: an override was re-stamped above and the run must
    // carry the neutrality marker it was admitted under.
    payload,
  });
  // A run is starting — drop the skip-suppression marker so a stall AFTER this run is
  // recorded in full rather than swallowed as a repeat of the pre-run state.
  await clearAutoRunSkip(env, params.tenantId, params.taskId);
  // The caller's facts the run must read at its first tick — after the row exists, before the start.
  if (params.onSubmitted) await params.onSubmitted(execution.id);
  // A resolved `cloudGate` is handed down so the choke point below does not re-run the
  // cap query — one check per dispatch, two places that can act on it. Omitted for a
  // host-pinned dispatch, so a host that fails delivery still gets capped down there.
  const started = await startDispatchedExecution(
    env, db, runtimeService, waitUntil, params.tenantId,
    execution as SubmittedExecution, effectiveTaskRow, payload,
    { ...(cloudGate ? { cloudGate } : {}), actingUserId },
  );
  // Lost the post-insert race (or a pinned host fell back to a full cloud): the row was
  // settled and never started, so there is no run to report. Same outcome as the pre-row check.
  const lostAdmission = admissionRefusalOf(started);
  if (lostAdmission) return admissionOutcome(env, db, lostAdmission, admissionCtx);
  const refusal = cloudStartRefusalOf(started);
  return refusal ? { executionId: null, refusal } : { executionId: execution.id };
}
