import { createDurableErrorReporter, type DurableErrorReporter } from '../../application/observability/durableErrorReporter';
/**
 * CloudRunnerDO — the ONE cloud runtime. Every cloud run, on every plan, runs the one
 * engine here across Durable Object `alarm()` ticks: ONE LLM step per tick, with the
 * conversation state persisted in DO storage between ticks. Its shell and working tree
 * come from the run's SANDBOX — the Cloudflare Container, or the repo's GitHub Actions
 * runner, which polls this DO for the engine's requests (`sandbox/runSandboxHost.ts`). Each tick is a fresh Worker invocation with a fresh CPU/subrequest
 * budget, so a multi-step run never hits the ~30s `waitUntil` wall that kills the
 * interim Worker path — it just keeps ticking until the agent calls `finish`.
 *
 * Mirrors {@link AnalysisRunnerDO}: a cursor in `state.storage` is the
 * idempotency/resume anchor; the `executions` row mirrors status for the polling
 * UI, and `updated_at` is bumped every tick so the orphan reaper treats an
 * actively-ticking run as alive (heartbeat) and only reaps one that has gone
 * silent. Kickoff: the route POSTs `/start`; no long work happens in `fetch()`.
 */
import { and, eq } from 'drizzle-orm';
import { buildDatabase, type Db } from '../database/connection';
import { runInDurableObjectScope } from '../../application/shared/requestScope';
import { executions } from '../database/schema';
import { resolveAgentEngine } from '../../application/runtime/cloudAgentEngine';
import { markCloudExecutionRunning } from '../../application/runtime/cloudPrepare';
import { evolveCloudLimbicState } from '../../application/runtime/cloudLimbic';
import type { CloudLoopState } from '../../application/runtime/cloudRunState';
import { heartbeatExecution } from '../../application/runtime/cloudAgent/runContext';
import { parseModel } from '../../application/runtime/cloudDispatch';
import { withFirstTick, withHandoffRecorded } from '../../application/runtime/handoffStartTimeout';
import { parseCloudTickPayload } from '../../application/runtime/cloudTickPayload';
import { ACTIONS_RUNNER_WAIT_MS, RunSandboxHost } from '../../application/runtime/sandbox/runSandboxHost';
import { dispatchGithubActionsRun } from '../../application/runtime/githubActionsDispatch';
import { scoreRunOutcome } from '../../application/runtime/scoreRunOutcome';
import type { RunOutcomeEvidence } from '@builderforce/learned-routing';
import { isInfrastructureEviction } from '../../application/runtime/orphanReasons';
import { landedRunStatus } from '../../application/runtime/emptyDiffFinalize';
import { settleLateSteersSafely } from '../../application/runtime/lateSteerFollowUp';
import { settleCloudChildLineage } from '../../application/runtime/cloudChildRuns';
import type { CloudRunDelegation } from '../../application/runtime/cloudRunDelegation';
import { buildRuntimeService } from '../../buildRuntimeService';
import type { RuntimeService } from '../../application/runtime/RuntimeService';
import { ExecutionStatus, asExecutionId } from '../../domain/shared/types';
import { readJsonBody } from '../../domain/shared/json';
import { jsonResponse } from '../http/jsonResponse';
import { buildExecutionRepository } from '../../buildExecutionRepository';
import type { Env } from '../../env';
import { reportedFallback } from '../../application/observability/caughtErrorReporter';
import { createAlarmCursor } from './alarmCursor';
import { RunConcludedCheck } from './cloudRunConcluded';
import { sandboxRunOf, type Cursor, type StartBody } from './cloudRunnerCursor';
import { runPrepTick, type ExecutionStamp } from './cloudRunnerPrep';
import { reportFailureAs } from '../../application/observability/reportedFailure';
import { errorMessageOf } from '../../domain/shared/errors';

export class CloudRunnerDO implements DurableObject {
  declare readonly '__DURABLE_OBJECT_BRAND': never;

  private readonly db: Db;
  private readonly runtimeService: RuntimeService;
  /** Bound once here so no call site can forget the runtime override. */
  private readonly reportError: DurableErrorReporter;
  /** The cursor and its alarm: ONE state machine shared with the other alarm-driven DO (alarmCursor.ts). */
  private readonly cursors = createAlarmCursor<Cursor>(() => this.state.storage);
  /** Whether the run already concluded elsewhere (cached; see cloudRunConcluded.ts). */
  private readonly concluded: RunConcludedCheck;
  /** The run's sandbox: which one, the tick's handle, and the Actions runner's mailbox. */
  private readonly sandboxHost: RunSandboxHost;

  constructor(private readonly state: DurableObjectState, private readonly env: Env) {
    this.reportError = createDurableErrorReporter('infrastructure/relay/CloudRunnerDO.ts', env, state);
    this.db = buildDatabase(env);
    this.concluded = new RunConcludedCheck(this.db, state.storage, this.reportError);
    // Same canonical RuntimeService the Worker request handler uses, so a durable
    // run's status transitions move the ticket, record metrics, write audit events,
    // and trigger the next-lane agent identically — no raw open-coded db.update.
    this.runtimeService = buildRuntimeService(env, this.db);
    this.sandboxHost = new RunSandboxHost(env, this.db, state.storage);
  }

  fetch(request: Request): Promise<Response> {
    return runInDurableObjectScope('CloudRunnerDO', this.env, this.state, () => this.handleFetch(request));
  }

  private async handleFetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname.endsWith('/start')) {
      const body = await readJsonBody<StartBody>(request);
      if (!body || typeof body.executionId !== 'number') return new Response('bad request', { status: 400 });
      await this.start(body);
      return jsonResponse({ ok: true }, 202);
    }
    // Resume a run paused on ask_human: a human answered (delivered as a pending
    // steer the loop drains on its next tick), so flip back to running and re-arm
    // the alarm. The cursor (incl. loop resume state) was kept across the pause.
    if (request.method === 'POST' && url.pathname.endsWith('/resume')) {
      const cursor = await this.cursors.load();
      if (!cursor) return jsonResponse({ ok: false, reason: 'no paused run' }, 409);
      await markCloudExecutionRunning(this.runtimeService, cursor.executionId);
      // An Actions run released its runner while it waited: queue a fresh one.
      if (cursor.sandbox === 'actions') {
        this.sandboxHost.reopen(cursor.sandbox);
        cursor.sandboxWaitSince = undefined;
        await this.cursors.save(cursor);
        await dispatchGithubActionsRun(this.env, this.db, { tenantId: cursor.tenantId, taskId: cursor.taskId, executionId: cursor.executionId })
          .catch((error) => this.reportError(error, { operation: 'resume', context: { logMessage: '[cloud-runner] Actions runner re-dispatch failed', details: { executionId: cursor.executionId } } }));
      }
      await this.cursors.arm();
      // Narrate the resume into the ticket's linked Brain chats — this is the ONLY
      // authoritative "actually resumed" point (a wake with no cursor 409s above).
      // The approval id (threaded from the answer) uniquifies the idempotency key so
      // each ask_human Q&A cycle narrates exactly one resumed line.
      const body = await readJsonBody<{ approvalId?: string }>(request);
      await this.runtimeService.postLifecycleMilestoneById(cursor.executionId, 'resumed', {
        eventNonce: typeof body?.approvalId === 'string' ? body.approvalId : null,
      });
      return jsonResponse({ ok: true }, 202);
    }
    // The run's GitHub Actions runner: it cannot be called, so it polls here for the
    // engine's next sandbox request and posts each result back (`sandbox/sandboxMailbox.ts`).
    if (request.method === 'POST' && url.pathname.endsWith('/sandbox/next')) {
      return Response.json(await this.sandboxHost.handleRunnerPoll((await this.cursors.load()) != null));
    }
    if (request.method === 'POST' && url.pathname.endsWith('/sandbox/result')) {
      const body = await readJsonBody<{ id?: unknown; result?: unknown }>(request);
      const taken = typeof body?.id === 'string' && this.sandboxHost.handleRunnerResult(body.id, body.result);
      return Response.json({ ok: taken }, { status: taken ? 200 : 409 });
    }
    // The run was concluded elsewhere (RuntimeService.cancel). Remember it so the next
    // tick — and the in-flight step's cancel poll — stop without reading the row. A DO
    // with no run (container/host executions, or already cleaned up) records nothing.
    if (request.method === 'POST' && url.pathname.endsWith('/concluded')) {
      if (await this.cursors.load()) {
        await this.concluded.mark();
        // A run parked on a question has no alarm: arm one, so the next tick sees the flag and
        // cleans up (releasing its sandbox and deleting the cursor). Cleanup also clears the
        // alarm, and a tick already running just finishes into the same cleanup.
        await this.cursors.arm();
      }
      return new Response(null, { status: 204 });
    }
    return new Response('not found', { status: 404 });
  }

  private async start(body: StartBody): Promise<void> {
    // THE shared reader (`cloudDispatch.parseModel`), not a local re-parse. The inline
    // copy that used to live here is how the durable surface — where reviewer runs
    // actually execute — missed the supersession rewrite that reader applies: a payload
    // pinned to a retired id led the BYO chain and 503'd. Two parsers for one field is
    // one parser too many.
    const model = parseModel(body.payload);

    // Already concluded before we start (cancelled, or reaped) → don't transition or spend.
    // A self-heal requeue reuses this DO (`exec:<id>`), so a flag left by an earlier
    // life must not stop it: the start always reads the row itself.
    await this.concluded.clear();
    if (await this.concluded.isConcluded(body, { fresh: true })) return;

    // MK-09-D2: the handoff is recorded when the cursor and alarm exist. A run that
    // never reaches its first tick fails closed at the start-timeout, not at 15 min.
    const recordedAt = new Date().toISOString();
    const payload = withHandoffRecorded(body.payload, recordedAt);
    const cursor: Cursor = { ...body, payload, stage: 'prep', model };
    await this.cursors.save(cursor);
    await this.patchExecution(body, { payload, updatedAt: new Date() }, 'start', '[cloud-runner] handoff stamp failed');
    await markCloudExecutionRunning(this.runtimeService, body.executionId);
    await this.cursors.arm();
  }

  /** A best-effort write onto this run's execution row: a failure is reported, never thrown. */
  private async patchExecution(
    run: { executionId: number; tenantId: number },
    set: ExecutionStamp,
    operation: string,
    logMessage: string,
  ): Promise<void> {
    await this.db.update(executions).set({ payload: set.payload, updatedAt: set.updatedAt })
      .where(and(eq(executions.id, run.executionId), eq(executions.tenantId, run.tenantId)))
      .catch((error) => this.reportError(error, { operation, context: { logMessage, details: { executionId: run.executionId } } }));
  }

  alarm(): Promise<void> {
    return runInDurableObjectScope('CloudRunnerDO', this.env, this.state, () => this.handleAlarm());
  }

  private async handleAlarm(): Promise<void> {
    const cursor = await this.cursors.load();
    if (!cursor) return;
    // MK-09-D2: the first tick is the proof the recorded handoff was not dropped.
    if (cursor.payload && !cursor.payload.includes('"firstTickAt"')) {
      cursor.payload = withFirstTick(cursor.payload, new Date().toISOString());
      await this.cursors.save(cursor);
      await this.patchExecution(cursor, { payload: cursor.payload, updatedAt: new Date() }, 'alarm', '[cloud-runner] first-tick stamp failed');
    }

    // Cross-tick conclusion: the /cancel endpoint flipped the row to CANCELLED, or
    // staleExecutionReaper failed it, from another isolate. Already terminal — just
    // stop and clean up.
    if (await this.concluded.isConcluded(cursor)) {
      // No tick ran here, so there is no settled state to read a trace from: the row's trace and efficiency stay ABSENT (unmeasured).
      await this.cleanup(cursor.executionId);
      return;
    }
    // Heartbeat: prove the run is alive so the orphan reaper doesn't reap an
    // actively-ticking run (the cloud ceiling measures from updated_at). The ONE
    // throttled writer the container ops use too — the alarm re-arms per LLM step, so
    // an unthrottled beat here was a write every few seconds per run. This DO is one
    // isolate, so the beat's in-isolate gate makes most ticks skip the round trip too.
    await heartbeatExecution(this.db, cursor.executionId);

    try {
      if (cursor.stage === 'prep') {
        await runPrepTick(cursor, {
          env: this.env, db: this.db, runtimeService: this.runtimeService, sandboxHost: this.sandboxHost, cursors: this.cursors,
          patchExecution: (run, set, operation, logMessage) => this.patchExecution(run, set, operation, logMessage),
          cleanup: (executionId) => this.cleanup(executionId),
        });
        return;
      }

      // An Actions run holds until GitHub has scheduled its runner and it has polled: the
      // engine's first shell call would otherwise wait out a queued job inside one tick.
      if (await this.sandboxHost.awaitingRunner(cursor.sandbox)) {
        cursor.sandboxWaitSince ??= Date.now();
        if (Date.now() - cursor.sandboxWaitSince > ACTIONS_RUNNER_WAIT_MS) {
          throw new Error(`GitHub Actions did not start the agent runner within ${Math.round(ACTIONS_RUNNER_WAIT_MS / 60_000)} minutes. Check the workflow run in the repository's Actions tab.`);
        }
        await this.cursors.save(cursor);
        await this.cursors.arm(10_000);
        return;
      }

      // One LLM step per tick; resume from the saved run state. The engine is resolved
      // through the ONE seam (resolveAgentEngine) — this surface only says it is durable
      // and hands over THIS tick's evolving affect. The engine hands the run to the cloud
      // adapter, which calls the one agent with `maxSteps: 1` and the cursor's `RunState`
      // (PRD 35 WS3); the directive and the resume/deferral wiring are the adapter's.
      // What the board compiled at dispatch (sign-off, chat, bias, arc stage, governance gates, a sub-agent's spec), re-read from
      // the payload every tick on purpose — see `cloudTickPayload`.
      const { requiredSignoff, originatingChatId, routingBias, arcStage, policyGates, child } = parseCloudTickPayload(cursor.payload);
      // Its place in a delegation tree: every run may spawn; a sub-agent also carries its spec.
      const delegation: CloudRunDelegation = { parent: cursor, runtime: this.runtimeService, ...(child ? { spec: child } : {}) };
      const engine = resolveAgentEngine({
        env: this.env, db: this.db, executionId: cursor.executionId, tenantId: cursor.tenantId,
        taskRow: { id: cursor.taskId, title: cursor.taskTitle, description: cursor.taskDescription },
        projectId: cursor.projectId, agentLabel: cursor.agentLabel, cloudAgentRef: cursor.cloudAgentRef,
        isCancelled: () => this.concluded.isConcluded(cursor),
        ...(routingBias ? { routingBias } : {}),
        ...(arcStage ? { arcStage } : {}),
        ...(originatingChatId != null ? { originatingChatId } : {}),
        ...(requiredSignoff ? { requiredSignoff } : {}),
        ...(cursor.execParams ? { execParams: cursor.execParams } : {}),
        ...(cursor.shipPolicy ? { shipPolicy: cursor.shipPolicy } : {}),
        ...(cursor.standardsOverride ? { standardsOverride: cursor.standardsOverride } : {}),
        // The board's dispatch provenance (source, the approval that unlocked the run) rides the payload (PRD 35 §6.9).
        ...(cursor.payload ? { dispatchPayload: cursor.payload } : {}),
        surface: {
          kind: 'durable', maxSteps: 1,
          ...(cursor.limbic && cursor.limbicState ? { limbicState: cursor.limbicState } : {}),
          ...(cursor.sandbox ? { sandbox: this.sandboxHost.forTick(sandboxRunOf(cursor), cursor.sandbox) } : {}),
        },
        delegation,
      });
      const result = await engine.run({
        systemPrompt: cursor.systemPrompt ?? '', userContent: cursor.userContent ?? '', model: cursor.model,
        ...(cursor.loop ? { resume: cursor.loop } : {}),
        ...(policyGates?.length ? { policy: { gates: policyGates } } : {}),
      });

      // V3: evolve affect from this tick's outcome (amygdala) toward setpoints
      // (hypothalamus) so the next tick's directive reflects how the run is going.
      if (cursor.limbic && cursor.limbicState) {
        cursor.limbicState = evolveCloudLimbicState(cursor.limbicState, cursor.limbicSetpoints, result);
      }

      // A steered stop still settled: its trace (to the stop) goes to the outcome scorer like a finished run's.
      if (result.cancelled) { await this.cleanup(cursor.executionId, result.evidence); return; }

      // Paused on a human question: persist the resume state but do NOT re-arm the
      // alarm — the run sleeps (no token spend) until /resume wakes it after the
      // question is answered. The cursor is kept so /resume can continue from here.
      if (result.awaitingInput) {
        cursor.loop = result.state as CloudLoopState | undefined;
        await this.cursors.save(cursor);
        await this.sandboxHost.park(cursor.sandbox);
        // The guarded non-terminal write (`ExecutionRepository.update`): a cancel / reap that landed between the tick start and here keeps the
        // row, and the run then owes no 'paused' milestone for a run that is not paused.
        const executionPort = buildExecutionRepository(this.db);
        const paused = await executionPort.findById(asExecutionId(cursor.executionId))
          .then((row) => (row && !row.isTerminal ? executionPort.update(row.markPaused()) : null)) // a run that concluded meanwhile is a benign race: nothing to pause or report
          .then((saved) => saved?.status === ExecutionStatus.PAUSED)
          .catch((error) => { reportFailureAs(this.reportError, 'alarm', '[cloud-runner] pause transition failed', { executionId: cursor.executionId, tenantId: cursor.tenantId })(error); return false; });
        // Narrate the pause — WITH the question — into the ticket's linked Brain
        // chats, so the human driving the conversation sees what the agent needs
        // (Slack/email via approvalNotifier are the only other channels). Keyed by
        // approval id: repeat pauses each narrate once; a retried tick dedupes.
        if (paused) await this.runtimeService.postLifecycleMilestoneById(cursor.executionId, 'paused', { questionText: result.awaitingInput.question, eventNonce: result.awaitingInput.approvalId });
        return;
      }

      if (!result.finished) {
        cursor.loop = result.state as CloudLoopState | undefined;
        await this.cursors.saveAndArm(cursor);
        return;
      }

      // Terminal: mark the execution (canonical transition — moves the ticket to
      // In Review, records metrics/audit, and fires the next-lane agent) and stop.
      // Skip when the run already concluded (retried alarm, reaper, cancellation)
      // — that transition can only be rejected, and would clobber a cancellation.
      if (!(await this.concluded.isConcluded(cursor, { fresh: true }))) {
        await this.runtimeService.update(
          cursor.executionId,
          result.ok
            ? {
                status: landedRunStatus({ ok: true, noChanges: result.noChanges }),
                result: result.output,
                ...(result.telemetry ? { telemetry: result.telemetry } : {}),
              }
            : { status: ExecutionStatus.FAILED, errorMessage: result.output, ...(result.telemetry ? { telemetry: result.telemetry } : {}), ...(result.blocker ? { blocker: result.blocker } : {}) },
        ).catch(reportFailureAs(this.reportError, 'alarm', '[cloud-runner] terminal transition was rejected', { executionId: cursor.executionId, tenantId: cursor.tenantId }, 'warning'));
      }
      // The terminal result's own trace + efficiency report go to the outcome scorer with the rest of the run's outcome.
      await this.cleanup(cursor.executionId, result.evidence);
    } catch (err) {
      const message = errorMessageOf(err);

      // A PLATFORM EVICTION is not a run failure. Cloudflare resets every live
      // Durable Object when a new Worker version is deployed, so an ordinary deploy
      // interrupts every in-flight run at once. Failing them wrote the raw
      // "Durable Object reset because its code was updated." onto the ticket AND
      // spent a strike against the 3-failure autonomy breaker — three deploys in an
      // hour could halt a healthy ticket (task 683: 3 of 5 failures, one 47-minute
      // deploy window).
      //
      // The cursor is persisted on every tick, so the run is resumable exactly where
      // it stopped: re-arm the alarm and leave the row `running`. If even that write
      // is lost (the isolate may be going away as we speak), the row simply stays
      // non-terminal and `staleExecutionReaper` self-heals it onto a fresh durable
      // runner within minutes — the machinery that already exists for a dropped run.
      // Either way we must NOT cleanup(): that deletes the cursor this run resumes from.
      if (isInfrastructureEviction(message)) {
        await this.cursors.saveAndArm(cursor).catch(reportFailureAs(this.reportError, 'alarm', '[cloud-runner] crash cursor persistence failed; reaper must recover', { executionId: cursor.executionId, tenantId: cursor.tenantId }));
        return;
      }

      // Don't clobber a run that already concluded; otherwise fail it so it isn't stuck.
      if (!(await this.concluded.isConcluded(cursor, { fresh: true }))) {
        await this.runtimeService.update(cursor.executionId, {
          status: ExecutionStatus.FAILED,
          errorMessage: message,
        }).catch(reportFailureAs(this.reportError, 'alarm', '[cloud-runner] crash failure transition was rejected', { executionId: cursor.executionId, tenantId: cursor.tenantId }, 'warning'));
      }
      // The tick threw before it settled: there is no settled state, so the row's trace and efficiency stay ABSENT (unmeasured).
      await this.cleanup(cursor.executionId);
    }
  }

  private async cleanup(executionId?: number, evidence?: RunOutcomeEvidence): Promise<void> {
    // The run is over: release its sandbox (the container's clone, the Actions runner).
    const ending = await this.cursors.load();
    if (ending?.sandbox) await this.sandboxHost.close(sandboxRunOf(ending), ending.sandbox)
      .catch(reportedFallback(undefined, { source: 'infrastructure/relay/CloudRunnerDO.ts', operation: 'closeSandbox', context: { executionId: ending.executionId } }));
    // Terminal — a steer that arrived after the loop's last tick is LATE: it starts a
    // follow-up run under the person who sent it (a cancelled run's is released,
    // visibly) — lateSteerFollowUp.ts. Every DO terminal path (finish, cancel, error)
    // routes through here, and the row is already terminal, so the follow-up never
    // starts beside the run it follows. Idempotent: a claimed steer is never re-claimed.
    if (executionId != null) {
      // A child's report goes to its chat and its parent; a parent's live children stop.
      await settleCloudChildLineage(this.db, this.runtimeService, executionId);
      await settleLateSteersSafely({ env: this.env, db: this.db, runtimeService: this.runtimeService }, { executionId });
      // Learned Model Routing: the single durable-surface terminal chokepoint —
      // every DO terminal path (finish, cancel, error) routes through cleanup, so
      // scoring here covers them all. Idempotent + best-effort (never blocks).
      await scoreRunOutcome(this.env, this.db, { executionId, ...(evidence ? { evidence } : {}) }).catch(reportFailureAs(this.reportError, 'cleanup', '[cloud-runner] outcome scoring failed', { executionId }));
    }
    await this.cursors.drop();
    await this.concluded.clear();
    await this.cursors.disarm();
  }
}
