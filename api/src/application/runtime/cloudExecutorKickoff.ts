/**
 * Hands an admitted cloud run to its executor: the durable runner (CloudRunnerDO), optionally with
 * the repo's GitHub Actions runner as its sandbox. The executor is decided INSIDE `waitUntil` (the
 * Actions pre-flight costs a GitHub call and must not block the submit response), and any failure
 * ends the row `failed` rather than leaving it stranded pending.
 */
import { eq } from 'drizzle-orm';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { resolveDefaultRepoForTask } from '../repos/resolveDefaultRepo';
import { dispatchGithubActionsRun, githubActionsAvailable } from './githubActionsDispatch';
import { cloudRunnerStub } from './cloudRunnerStub';
import { chooseCloudExecutor, isTerminalExecutionStatus, withExecutor, type resolveCloudSurface } from './cloudDispatch';
import { recordCloudToolEvent, type resolveCloudAgent } from './cloudAgentEngine';
import type { resolveArtifacts } from '../artifact/resolveArtifacts';
import { ExecutionStatus } from '../../domain/shared/types';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { executions } from '../../infrastructure/database/schema';
import type { RuntimeService } from './RuntimeService';
import type { ExecutionTaskRow, SubmittedExecution } from './submittedExecution';

export interface CloudKickoffInput {
  env: Env;
  db: Db;
  runtimeService: RuntimeService;
  waitUntil: (p: Promise<unknown>) => void;
  tenantId: number;
  execution: SubmittedExecution;
  taskRow: ExecutionTaskRow;
  agent: Awaited<ReturnType<typeof resolveCloudAgent>>;
  artifacts: Awaited<ReturnType<typeof resolveArtifacts>>;
  surface: ReturnType<typeof resolveCloudSurface>;
  effectivePayload: string | undefined;
  typeLabel: string;
  hasCloudRunner: boolean;
  /** Announces the execution's terminal state to its live subscribers. */
  notifyDone: () => Promise<void>;
}

export function kickoffCloudExecutor(input: CloudKickoffInput): void {
  const {
    env, db, runtimeService, waitUntil, tenantId, execution, taskRow, agent, artifacts, surface,
    effectivePayload, typeLabel, hasCloudRunner, notifyDone,
  } = input;

  // The GitHub Actions surface has no binding and no liveness probe — a runner
  // does not exist until GitHub schedules one — so the pre-flight is "can this
  // be QUEUED": a linked GitHub repo whose default branch carries the agent
  // workflow. Resolved inside orchestrate() because it costs a GitHub call.
  const wantsGithubActions = surface === 'github_actions';

  // The payload the run is dispatched with. Once `orchestrate` resolves the executor
  // it re-stamps this (and the executions row) with `executor` so the orphan reaper /
  // read-path repair pick the right per-surface silence ceiling. The kickoff closures
  // read this variable (not `effectivePayload`) so they carry the stamped copy.
  let dispatchPayload = effectivePayload;

  const failCloudRuntimeUnavailable = async (reason: string) => {
    const msg = `Cloud execution could not start because no durable executor was available: ${reason}. `
      + 'The unsafe in-request Worker fallback was not started because multi-step runs exceed its background-execution limit. '
      + 'Verify the CLOUD_RUNNER Durable Object binding and deployment, then re-run the task.';
    await runtimeService.update(execution.id, {
      status: ExecutionStatus.FAILED,
      errorMessage: msg,
    }).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudExecutorKickoff.ts", operation: "failCloudRuntimeUnavailable", level: 'warning', context: { logMessage: '[runtime-dispatch] unavailable-runtime terminal transition rejected', details: { tenantId, executionId: execution.id, error } } }));
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
      toolName: 'run.failed', category: 'error',
      detail: { reason, phase: 'durable_kickoff' },
      result: msg,
    }).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudExecutorKickoff.ts", operation: "failCloudRuntimeUnavailable", context: { logMessage: '[runtime-dispatch] unavailable-runtime telemetry failed', details: { tenantId, executionId: execution.id, error } } }));
    await notifyDone().catch((error) => reportCaughtError(error, { source: "application/runtime/cloudExecutorKickoff.ts", operation: "failCloudRuntimeUnavailable", context: { logMessage: '[runtime-dispatch] unavailable-runtime live notification failed', details: { tenantId, executionId: execution.id, error } } }));
  };

  /**
   * Queue the run onto the repo's GitHub Actions runners.
   *
   * Unlike the other two starters this hands off to infrastructure we do not
   * control and cannot call back into: `workflow_dispatch` returns 204 meaning
   * "accepted into GitHub's queue", not "a runner started". The run becomes
   * real only when the runner's first heartbeat reaches
   * /api/runtime/github-actions/op — which is why this surface carries a much
   * larger orphan-reaper ceiling (CLOUD_GITHUB_ACTIONS_SILENCE_MS).
   *
   * A dispatch that GitHub rejects IS terminal, though: nothing was queued, so
   * no runner will ever call back and the run would otherwise sit pending until
   * reaped ~20 minutes later with a misleading "silent run" reason.
   */
  const startGithubActions = async () => {
    const res = await dispatchGithubActionsRun(env, db, {
      tenantId, taskId: taskRow.id, executionId: execution.id,
    }).catch((e) => ({ ok: false as const, code: 'threw', reason: e instanceof Error ? e.message : String(e) }));

    if (!res.ok) {
      await failCloudRuntimeUnavailable(`GitHub Actions dispatch failed: ${res.reason}`);
      return;
    }

    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
      toolName: 'runtime.queued', category: 'planning',
      detail: { surface: 'github_actions' },
      result: 'Queued on GitHub Actions — waiting for a runner to be scheduled.',
    }).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudExecutorKickoff.ts", operation: "startGithubActions", context: { logMessage: '[runtime-dispatch] GitHub Actions dispatch telemetry failed', details: { tenantId, executionId: execution.id, error } } }));
  };

  const startDurable = async (): Promise<boolean> => {
    const cloudRunner = env.CLOUD_RUNNER;
    if (!cloudRunner) {
      await failCloudRuntimeUnavailable('the CLOUD_RUNNER binding is not configured');
      return false;
    }
    try {
      const stub = cloudRunnerStub(cloudRunner, execution.id);
      const res = await stub.fetch('https://cloud-runner/start', {
        method: 'POST',
        body: JSON.stringify({
          executionId: execution.id, tenantId, projectId: taskRow.projectId,
          taskId: taskRow.id, taskTitle: taskRow.title, taskDescription: taskRow.description,
          cloudAgentRef: agent.ref, agentLabel: agent.label ?? 'BuilderForce Agent',
          payload: dispatchPayload, artifacts,
        }),
      });
      if (!res.ok) {
        await failCloudRuntimeUnavailable(`CloudRunnerDO /start returned HTTP ${res.status}`);
        return false;
      }
      return true;
    } catch (e) {
      await failCloudRuntimeUnavailable(`CloudRunnerDO /start threw: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };

  // Decide the executor INSIDE waitUntil: the Actions pre-flight costs a GitHub call
  // and must not block the submit response. The decision and the dispatch telemetry
  // reflect where the run ACTUALLY lands.
  const orchestrate = async () => {
    const actionsAvailable = wantsGithubActions
      ? await resolveDefaultRepoForTask(db, tenantId, taskRow.id)
          .then((r) => (r ? githubActionsAvailable(env, db, tenantId, r.repoId) : false))
          .catch(() => false)
      : false;
    const executor = chooseCloudExecutor({ hasCloudRunner, wantsGithubActions, githubActionsAvailable: actionsAvailable });

    // Stamp the resolved executor onto the payload + the executions row so the orphan
    // reaper and read-path repair measure this run against the RIGHT silence ceiling:
    // a long-lived durable run heartbeats once per alarm tick and a tick
    // spans one slow LLM step, so it must not be reaped at the serverless 90s wall
    // (execution #136). The row is what the reaper reads; the kickoff body carries the
    // same stamped copy so a self-heal re-dispatch keeps it.
    dispatchPayload = executor === 'unavailable'
      ? effectivePayload
      : withExecutor(effectivePayload, executor);
    await db.update(executions).set({ payload: dispatchPayload })
      .where(eq(executions.id, execution.id)).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudExecutorKickoff.ts", operation: "orchestrate", context: { logMessage: '[runtime-dispatch] executor payload stamp failed', details: { tenantId, executionId: execution.id, executor, error } } }));

    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
      toolName: 'runtime.dispatch', category: 'planning',
      detail: { agentType: typeLabel, surface, model: agent.baseModel ?? 'gateway-default', executor },
      result: `Dispatching ${typeLabel} to the ${executor} cloud executor (model: ${agent.baseModel ?? 'gateway default'}).`,
    });

    // Explain a github_actions→durable downgrade, so the timeline says WHY rather
    // than silently running somewhere the tenant did not choose.
    if (wantsGithubActions && executor !== 'github_actions') {
      await recordCloudToolEvent(db, {
        tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
        toolName: 'runtime.fallback', category: 'planning',
        detail: { requestedSurface: 'github_actions', ranOn: executor, reason: 'agent workflow not available on the linked repo' },
        result: `${typeLabel}: the GitHub Actions agent workflow is not present on the linked repo — running on the ${executor} executor instead.`,
      });
    }

    // An Actions run is the durable runner too — its engine — with the queued runner as
    // its sandbox: start the runner first, so it exists before the job polls it.
    if (executor === 'github_actions') {
      if (await startDurable()) await startGithubActions();
    } else if (executor === 'durable') await startDurable();
    else await failCloudRuntimeUnavailable('the CLOUD_RUNNER binding is not configured');
  };
  // orchestrate() fails fast when durable kickoff is unavailable. It never runs the multi-step loop inside waitUntil: that path is
  // subject to the background-execution wall that caused the original timeouts.
  // Catch any unexpected orchestration failure so the row is never stranded pending.
  waitUntil(orchestrate().catch(async (err) => {
    try {
      const current = await runtimeService.getExecution(execution.id);
      if (isTerminalExecutionStatus(current.status)) return;
      const msg = `Cloud dispatch failed before any executor took the run: ${err instanceof Error ? err.message : String(err)}`;
      await runtimeService.update(execution.id, { status: ExecutionStatus.FAILED, errorMessage: msg }).catch((transitionError) => reportCaughtError(transitionError, { source: "application/runtime/cloudExecutorKickoff.ts", operation: "kickoffCloudExecutor", level: 'warning', context: { logMessage: '[runtime-dispatch] orchestration failure transition rejected', details: { tenantId, executionId: execution.id, transitionError } } }));
      await recordCloudToolEvent(db, {
        tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
        toolName: 'run.failed', category: 'error',
        detail: { reason: err instanceof Error ? err.message : String(err), phase: 'dispatch' },
        result: msg,
      });
      await notifyDone();
    } catch (recoveryError) {
      reportCaughtError(recoveryError, { source: "application/runtime/cloudExecutorKickoff.ts", operation: "kickoffCloudExecutor", context: { logMessage: '[runtime-dispatch] orchestration recovery failed; stale reaper is the backstop', details: {
        tenantId,
        executionId: execution.id,
        recoveryError,
      } } });
    }
  }));
}
