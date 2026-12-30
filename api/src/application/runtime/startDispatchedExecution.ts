/**
 * The post-submit dispatch core, free of any request context: given a submitted execution, resolve
 * who runs it and where, admit it, and hand it to an On-Prem host or the cloud executor.
 *
 * The pieces live beside it, each named for the one thing it does: `runAttribution` (repo pin, ticket
 * claim), `cloudStartPreflight` (the cloud-start refusals), `cloudExecutorKickoff` (the durable runner
 * and GitHub Actions hand-off), `dispatchAdmission` (the admission gates).
 */
import { resolveDefaultRepoForTask } from '../repos/resolveDefaultRepo';
import { RuntimeService } from './RuntimeService';
import {
  resolveCloudSurface, cloudAgentTypeLabel, parseCloudAgentRef, parseModel, withDefaultModel,
} from './cloudDispatch';
import { ensureTaskPrd } from './cloudAgent/prd';
import { resolveArtifacts } from '../artifact/resolveArtifacts';
import { notifyExecutionSubscribers } from './executionEvents';
import { recordCloudToolEvent } from './cloudToolEvents';
import { resolveCloudAgent } from './cloudAgent/agent';
import { resolveDefaultCloudAgentRef } from './defaultCloudAgent';
import { enforceCloudRunCap, type CloudRunCapResult } from './cloudRunLedger';
import { resolveProjectInferenceModel } from '../llm/projectEvermind';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { ExecutionStatus } from '../../domain/shared/types';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { deliverToPinnedHosts, getDispatchTargets, type DispatchMessage } from './hostDelivery';
import { admitCloudRun } from './dispatchAdmission';
import { hostBypassReason, isHostBoundRun, type HostBypassReason } from './runHostBinding';
import { dispatchWritePaths } from './cloudAgent/runWritePaths';
import { storedPayloadOf, type ExecutionTaskRow, type SubmittedExecution } from './submittedExecution';
import { pinTaskRepoSelection, attributeRunToAgent } from './runAttribution';
import { cloudStartGuards } from './cloudStartPreflight';
import { strictPinnedPayload } from './dispatchStrictPin';
import { kickoffCloudExecutor } from './cloudExecutorKickoff';

/** The route-telemetry `reason` recorded when a pinned host is passed over. */
const HOST_BYPASS_DETAIL: Record<HostBypassReason, string> = {
  'cloud-only-agent': 'agent runtime_support=cloud; pinned host ignored',
  'write-scoped': 'run is write-scoped; pinned host cannot enforce it',
};

/** The post-submit dispatch core, free of any request context. */
export async function startDispatchedExecution(
  env: Env,
  db: Db,
  runtimeService: RuntimeService,
  waitUntil: (p: Promise<unknown>) => void,
  tenantId: number,
  execution: SubmittedExecution,
  taskRow: ExecutionTaskRow,
  payload: string | undefined,
  /** A cloud-run cap verdict the caller already resolved, so the pre-submit gate in
   *  {@link dispatchCloudRunForTask} and this one never query it twice. */
  opts?: { cloudGate?: CloudRunCapResult; actingUserId?: string | null },
): Promise<unknown> {
  // The gated payload `submit` stored (see `storedPayloadOf`); the `payload` argument is only its fallback.
  const dispatched = storedPayloadOf(execution, payload);
  // On-Prem (hosted) execution happens ONLY when a host is explicitly pinned on the
  // task — a cloud agent is never broadcast to a client machine. Resolve a dispatch
  // target only for a pinned host (skips a needless all-online-hosts scan on the
  // common cloud-run path).
  const pinnedHostId = taskRow.assignedAgentHostId;
  const hostTargets = pinnedHostId != null ? await getDispatchTargets(db, tenantId, pinnedHostId) : [];

  // The executing cloud agent is whoever the caller pinned in the payload, else
  // the ticket's assigned agent (the swimlane's agent — `tasks.assignedAgentRef`).
  // Without this fallback an "Auto" run on a ticket assigned to a custom cloud
  // agent silently executed + was attributed as the gateway default, not the
  // assigned agent. Used for BOTH per-agent capability resolution (scope='agent')
  // and run attribution (engine/label/ref).
  //
  // An AUTO/DEFAULT run has neither — no payload pin, no assignee — and used to resolve
  // to `undefined`, which skipped every identity effect below: the ticket was never
  // claimed, `executions.cloud_agent_ref` stayed NULL, and the board could not say who
  // worked it. `resolveDefaultCloudAgentRef` gives that run the agent the workspace
  // would have assigned (the manager's own picker, then the role-capability oracle);
  // when nothing resolves it returns a TYPED reason, recorded below, so an anonymous
  // run says WHY it is anonymous instead of merely being anonymous.
  const pinnedAgentRef = parseCloudAgentRef(dispatched) ?? taskRow.assignedAgentRef ?? undefined;
  const defaultAgent = pinnedAgentRef
    ? null
    : await resolveDefaultCloudAgentRef(env, db, { tenantId, projectId: taskRow.projectId, taskId: taskRow.id });
  const cloudAgentRef = pinnedAgentRef ?? defaultAgent?.ref ?? undefined;

  // The repo pin is persisted BEFORE the repo is resolved below, so the pin is honored.
  await pinTaskRepoSelection(db, tenantId, taskRow, dispatched);

  const [artifacts, agent, repoRef] = await Promise.all([
    resolveArtifacts(db, {
      tenantId,
      taskId: taskRow.id,
      agentHostId: taskRow.assignedAgentHostId ?? undefined,
      cloudAgentRef,
    }),
    resolveCloudAgent(env, tenantId, cloudAgentRef),
    resolveDefaultRepoForTask(db, tenantId, taskRow.id),
  ]);

  // Per-agent containment: `ide_agents.status != active` is the quarantine switch.
  // Refuse the named teammate without disturbing peers or the workspace-wide switch.
  if (agent.active === false) {
    const msg = `Agent "${agent.label ?? agent.ref ?? 'agent'}" is quarantined and cannot start executions. Re-enable it in Workforce before retrying.`;
    await runtimeService.update(execution.id, { status: ExecutionStatus.FAILED, errorMessage: msg });
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
      toolName: 'runtime.quarantined', category: 'governance',
      detail: { agentRef: agent.ref }, result: msg,
    });
    const updated = await runtimeService.getExecution(execution.id);
    notifyExecutionSubscribers(execution.id, {
      type: 'done', executionId: execution.id, status: updated.status,
      execution: updated.toPlain(), ts: new Date().toISOString(),
    });
    return updated.toPlain();
  }

  // ADMISSION (PRD 09 D6 / D8) - before any irreversible side effect (the ticket claim, the PRD
  // draft). A run with no usable host is cloud-bound NOW and is ranked against its peers; a run
  // headed for a pinned host is held to the per-task dedupe only, and is admitted again as a
  // cloud run below if the host does not take it.
  // A write-scoped run (HOST-G015: the ticket's `write_paths`, or a payload allowlist) runs
  // only where the scope is enforced — the cloud — so a pinned host is passed over. Asked
  // only when a host is pinned; the dispatcher's task row already carries the column.
  const writeScoped = pinnedHostId != null
    && (await dispatchWritePaths(db, tenantId, taskRow, dispatched)) !== null;
  // THE routing rule, shared with every caller that must know it before dispatch (`runHostBinding`).
  const hostBound = isHostBoundRun(pinnedHostId, agent.runtimeSupport, writeScoped);
  const bypass = hostBypassReason(pinnedHostId, agent.runtimeSupport, writeScoped);
  const refusedUpFront = await admitCloudRun(env, db, runtimeService, {
    tenantId, taskId: taskRow.id, executionId: execution.id, cloudAgentRef: agent.ref,
    actingUserId: opts?.actingUserId ?? null, cloudBound: !hostBound,
  });
  if (refusedUpFront) return refusedUpFront;

  await attributeRunToAgent(db, tenantId, taskRow, execution, agent, defaultAgent);

  // Fold the agent's own model into the payload up front so EVERY surface — the
  // on-prem host included — runs AS the agent's model, never silently the gateway
  // default. (The cloud branch reuses this same effective payload below.)
  //
  // Project Evermind consumer emitter (single point, all surfaces). When the agent
  // has NO explicit base model AND the project is configured to run on its own
  // self-learning model, default to the project's CURRENT Evermind head (a concrete
  // `evermind/<ref>`, resolved ONCE here — the run boundary → pull-on-boundary). Every
  // surface then agrees: the cloud loop hard-pins the `evermind/` route, on-prem sends
  // it to the gateway (which routes it to the evermind vendor). Precedence:
  // payload pin > agent.baseModel > project Evermind > gateway default. Off/unseeded →
  // undefined → today's behaviour. [[evermind-learning-architecture]]
  //
  // The pin is emitted unconditionally now that Evermind tool-calls (constrained
  // decoding — see application/llm/evermindToolCall). This used to be gated on
  // `modelSupportsTools`, withholding the pin entirely because a tool-less head
  // handed `tools` narrates the calls it cannot emit and does zero work. That
  // failure mode is gone at the source, and the remaining risk — a head that CAN
  // form a call but picks one at random — is caught per-request by the vendor's
  // confidence gate, which 400s so the run's SOFT pin cascades to a coding model.
  // Deciding it there (with the actual margin in hand) beats deciding it here on a
  // static flag that could only ever say "never".
  const projectEvermindPin = agent.baseModel
    ? undefined
    // An agent TASK run is a coding turn on every surface, so the project head must
    // also clear the coding-quality gate (≥90% of the frontier baseline on the coding
    // eval, for this exact version) — closed → no pin → today's model selection.
    : await resolveProjectInferenceModel(env as Env, db, tenantId, taskRow.projectId, { purpose: 'coding' });
  // Strictness is decided HERE by THE strict-pin decision the cloud run makes (`decideStrictPin`), over the model the cloud run would run on (the caller's pin,
  // else the agent's base model, else the project's Evermind head, which is strict only when it clears the coding gate): the
  // on-prem host forwards `modelStrict` and never infers it (D4). A cloud run decides its own pick (`cloudRunHost`).
  const folded = withDefaultModel(dispatched, agent.baseModel ?? projectEvermindPin);
  // The project head was resolved through the coding gate just above, so the decision takes that answer rather than asking again.
  // The decided payload is for HOST delivery only: it may have dropped a `tenant_model:` ref and stamped its directives and
  // sampling, which the cloud path never reads. Every cloud path (the start guards, a fallen-back run's kickoff) takes `folded`,
  // the undecided payload, so `cloudRunHost` expands the ref and applies its directives itself.
  const hostPayload = hostBound
    ? await strictPinnedPayload(env as Env, db, tenantId, folded, projectEvermindPin ? { qualifiedEvermindHead: projectEvermindPin } : {})
    : folded;

  // Where the agent asked this run to execute (an On-Prem fall-back to the cloud is always durable).
  const surface = resolveCloudSurface(agent.runtimeSurface, pinnedHostId != null);
  const { checkCloudStart, refuseCloudStart } = cloudStartGuards({
    env, db, runtimeService, tenantId, execution, taskRow, agent, surface, effectivePayload: folded, repoRef,
  });
  if (!hostBound) {
    const refusal = await checkCloudStart();
    if (refusal) return refuseCloudStart(refusal);
  }

  // PRD-first at the dispatch choke point. Host-delivered runs never reach
  // prepareCloudRun (the previous sole caller), so an On-Prem / pinned-host
  // execution used to skip the draft entirely. Rehearsal never enters this
  // function, so readOnly is always false here. Best-effort: a draft miss
  // still starts the run (the agent can write a PRD later via update_prd).
  // Drafted only on a path that starts the run (right before host delivery, or once
  // every cloud refusal has passed), and at most once when an offline host falls back.
  let prdPrepared = false;
  const preparePrd = async () => {
    if (prdPrepared) return;
    prdPrepared = true;
    await ensureTaskPrd(
      env as Env,
      db,
      execution.id,
      { title: taskRow.title, description: taskRow.description },
      tenantId,
      taskRow.projectId,
      taskRow.id,
      agent.label ?? 'BuilderForce Agent',
      // The draft is a CLOUD-side call drafted before delivery is known to succeed (a host-bound run drafts it ahead of
      // delivery and never again on fallback), so it takes the run's own model from `folded`: the host decision may have
      // dropped a `tenant_model:` ref or an unpinned Evermind head, which would draft it on the wrong model.
      parseModel(folded) ?? agent.baseModel,
    ).catch((error) => reportCaughtError(error, {
      source: 'application/runtime/startDispatchedExecution.ts',
      operation: 'startDispatchedExecution',
      context: {
        logMessage: '[runtime-dispatch] PRD-first ensure failed',
        details: { tenantId, executionId: execution.id, taskId: taskRow.id, error },
      },
    }));
  };

  const message: DispatchMessage = {
    type: 'task.assign',
    executionId: execution.id,
    taskId: taskRow.id,
    payload: hostPayload,
    agentLabel: agent.label,
    repo: repoRef ? { repoId: repoRef.repoId, defaultBranch: repoRef.defaultBranch } : undefined,
    task: { title: taskRow.title, description: taskRow.description },
    artifacts,
  };

  // ONE agent engine runs every run. A cloud run runs it on the durable runner
  // (CloudRunnerDO) on every plan, with the Cloudflare Container — or the repo's own
  // GitHub Actions runner — as its sandbox; an On-Prem host (the client's machine,
  // reached via the AGENT_HOST_RELAY) runs the same engine natively. The plan decides
  // only what the run is charged (the cloud-run allowance below), never where it runs.
  const typeLabel = cloudAgentTypeLabel(surface);

  // Dispatch to an On-Prem host when one is explicitly pinned AND the agent's
  // declared `runtime_support` permits host execution (an agent marked cloud-only
  // is never delivered to a pinned host — it falls through to the cloud executor).
  // The engine no longer gates this: the on-prem host runtime runs the V2 Agent
  // natively, so V2 IS delivered to the machine (the surface is just where the one
  // engine runs). preferred_runtime (for runtime_support==='both') is resolved on
  // the swimlane path; here a host run still requires an explicit pin, so it cannot
  // route AWAY from a pinned host.
  if (bypass !== null) {
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
      toolName: 'runtime.route', category: 'planning',
      detail: { reason: HOST_BYPASS_DETAIL[bypass], pinnedHostId, ranOn: 'cloud' },
      result: bypass === 'write-scoped'
        ? 'This run may write only under a fixed folder, which only the cloud enforces; the pinned On-Prem host was not used — running in the cloud.'
        : `Agent "${agent.label ?? agent.ref ?? 'cloud agent'}" is cloud-only (runtime_support=cloud); the pinned On-Prem host was not used — running in the cloud.`,
    }).catch((error) => reportCaughtError(error, { source: "application/runtime/startDispatchedExecution.ts", operation: "startDispatchedExecution", context: { logMessage: '[runtime-dispatch] route telemetry failed', details: { tenantId, executionId: execution.id, error } } }));
  }
  if (hostBound) await preparePrd();
  const delivered = hostBound
    && await deliverToPinnedHosts(env, db, waitUntil, { tenantId, executionId: execution.id, cloudAgentRef: agent.ref, targets: hostTargets, message });

  const notifyDone = async () => {
    const updated = await runtimeService.getExecution(execution.id);
    notifyExecutionSubscribers(execution.id, {
      type: 'done',
      executionId: execution.id,
      status: updated.status,
      execution: updated.toPlain(),
      ts: new Date().toISOString(),
    });
  };

  if (!delivered) {
    // Monthly cloud-run allowance: a cloud run executes on OUR infra even with a BYO model,
    // so it consumes the allowance. This choke point covers every cloud entry. Over the cap
    // fails fast with an upgrade hint; superadmin / unlimited pass; a metering error fails OPEN.
    // An autonomous dispatch was already refused pre-row (its verdict arrives via `opts`); an
    // HTTP submit lands here and gets a visible failed run carrying the reason.
    const cloudGate = opts?.cloudGate ?? await enforceCloudRunCap(db, tenantId, env);
    if (!cloudGate.allowed) {
      const msg = `Monthly cloud-run allowance reached (${cloudGate.used}/${cloudGate.limit} on the ${cloudGate.effectivePlan} plan). Upgrade at builderforce.ai/pricing to run more cloud agents — on-prem and VS Code runs stay unlimited.`;
      await recordCloudToolEvent(db, {
        tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
        toolName: 'runtime.route', category: 'planning',
        detail: { reason: 'cloud_run_limit_exceeded', used: cloudGate.used, limit: cloudGate.limit, plan: cloudGate.effectivePlan },
        result: msg,
      }).catch((error) => reportCaughtError(error, { source: "application/runtime/startDispatchedExecution.ts", operation: "startDispatchedExecution", context: { logMessage: '[runtime-dispatch] cloud-cap telemetry failed', details: { tenantId, executionId: execution.id, error } } }));
      await runtimeService.update(execution.id, { status: ExecutionStatus.FAILED, errorMessage: msg }).catch((error) => reportCaughtError(error, { source: "application/runtime/startDispatchedExecution.ts", operation: "startDispatchedExecution", level: 'warning', context: { logMessage: '[runtime-dispatch] cloud-cap terminal transition rejected', details: { tenantId, executionId: execution.id, error } } }));
      await notifyDone();
      return runtimeService.getExecution(execution.id).then((e) => e.toPlain()).catch(() => ({ id: execution.id, status: ExecutionStatus.FAILED }));
    }

    // A pinned host that was offline or rejected the run falls back to the cloud: it is a
    // cloud run now, so it is admitted (stamped, counted, ranked) like any other.
    if (hostBound) {
      const refusedAsCloud = await admitCloudRun(env, db, runtimeService, {
        tenantId, taskId: taskRow.id, executionId: execution.id, cloudAgentRef: agent.ref,
        actingUserId: opts?.actingUserId ?? null, cloudBound: true,
      });
      if (refusedAsCloud) return refusedAsCloud;
    }

    // Every cloud run is driven by the durable runner (CloudRunnerDO). The run carries
    // its OWN model so it is never silently attributed to the gateway default.
    const hasCloudRunner = !!env.CLOUD_RUNNER;

    // A host-bound run that fell back to the cloud is entitlement-checked only when the cloud will actually start it
    // (after admission, as for a run that was cloud-bound from the start). With no executor available nothing is
    // dispatched to the cloud, and the run ends below as 'runtime unavailable' without being refused for a plan.
    // A host-bound run never resolves to github_actions (resolveCloudSurface picks it only with no host pinned),
    // so the cloud runner is the only executor this fallback can reach.
    if (hostBound && hasCloudRunner) {
      const refusal = await checkCloudStart();
      if (refusal) return refuseCloudStart(refusal);
    }
    await preparePrd();

    kickoffCloudExecutor({
      env, db, runtimeService, waitUntil, tenantId, execution, taskRow, agent, artifacts, surface,
      effectivePayload: folded, typeLabel, hasCloudRunner, notifyDone,
    });
  }

  // Announce the queued/dispatched execution immediately.
  notifyExecutionSubscribers(execution.id, {
    type: 'status_change',
    executionId: execution.id,
    status: execution.status,
    execution: execution.toPlain(),
    ts: new Date().toISOString(),
  });

  return execution.toPlain();
}
