/**
 * cloudAdapter — the CLOUD adapter of the one agent (PRD 35 WS3, §3.1 / §4).
 *
 * The ONE caller of `openRun` on the cloud surface. It builds PORTS from the cloud host and
 * hands the run to the agent; it has NO loop, NO policy and NO branch on behaviour. Every
 * behaviour difference arrives through a port or through `RunPolicy` data the board compiled
 * (the sign-off, the approval gates, the dispatch provenance); `RunPolicy.entryPoint` is a
 * telemetry label and is never read here beyond being stamped.
 *
 *   model        — `cloudAdapterModel`: the metered plan-proxy call + containment (one request);
 *   capabilities — `cloudProvider` composed by `cloudAgent/runProvider` (git API, sandbox, IDE
 *                  workspace, rehearsal as a decorator), under the declared footprint limits;
 *   store        — the Durable Object cursor: the agent's `RunState` is plain JSON, saved after
 *                  every step, so a tick (`maxSteps: 1`) resumes exactly where the last stopped;
 *   events       — the run timeline + the WS6 outcome row (`cloudAdapterPorts`);
 *   human        — the durable pause: park on an approval, `/resume` wakes it;
 *   steering     — the execution's pending steers, drained at every step boundary;
 *   context      — the evolving affect directive, per turn (the prep already inlined the rest), and the
 *                  project's BFKP knowledge as the pack's recall (`cloudRecall`, OWN-G010);
 *   extensions   — the curated platform tools.
 *
 * The finish gates, guards, verify and compaction are bound with the couplings this surface has
 * (`cloudAdapterHooks`); what they DO is the agent's.
 */
import { openRun, recordWorkflowSpan, workflowScope, type WorkflowOperation, type RunPorts, type RunState } from '@builderforce/agent-run';
import { NO_PACK, taskOf } from './cloudTask';
export { taskOf } from './cloudTask';
import { policyOf } from './cloudRunPolicy';
import type { CloudEngineContext } from './cloudAgentEngine';
import { cloudModelPort } from './cloudAdapterModel';
import { cloudSurfacePorts } from './cloudAdapterHooks';
import { isInfrastructureEviction } from './orphanReasons';
import { trustedLegacyApprovals } from './cloudLegacyApprovals';
import { durableHuman, pendingSteering, timelineSink } from './cloudAdapterPorts';
import { containProvider, platformTools } from './cloudAdapterTools';
import { releaseLeases, settleCloudRun, type RunStash } from './cloudRunTail';
import { openCloudRunHost, type CloudRunHost } from './cloudRunHost';
import type { CloudLoopOpts, CloudLoopResult } from './cloudRunOpts';
import { toRunState } from './cloudRunState';
import { errorMessageOf } from '../../domain/shared/errors';
import { cloudRecallSource } from './cloudRecall';
import type { RecallSource } from '@builderforce/agent-run';

/** The context source's knowledge port, when the run has one. */
const withRecall = (recall: RecallSource | undefined) => (recall ? { recall } : {});

// The run's policy data lives in its own module (`cloudRunPolicy`); re-exported for the callers that read it from the adapter.
export { policyOf } from './cloudRunPolicy';

/**
 * Run one cloud run through the one agent.
 *
 * The Durable Object calls this once per alarm tick with `maxSteps: 1` and the cursor's saved
 * state; the Worker surface calls it unbounded in one invocation. Both produce the same trace —
 * the resume state is plain JSON in the cursor.
 */
export async function runCloudAgent(
  rc: CloudEngineContext,
  input: { model: string | undefined; systemPrompt: string; userContent: string },
  opts: CloudLoopOpts,
): Promise<CloudLoopResult> {
  // The timeline sink needs the host's resolved identity. Keep the original wall times until it is bound.
  const setup: Array<{ operation: WorkflowOperation; start: number; end: number }> = [];
  let setupAt = Date.now();
  const opened = await openCloudRunHost(rc, input, opts, opts.resume ? undefined : operation => {
    const end = Date.now();
    setup.push({ operation, start: setupAt, end });
    setupAt = end;
  });
  // A run the platform halted, or whose connected accounts none resolved, never started: it lands failed with the refusal as its
  // error, and the terminal transition records its (count-less) outcome row.
  if ('stopped' in opened) return opened.stopped;
  const { host } = opened;
  const { env, db, refs, cancel } = host;

  const resume: RunState | undefined = toRunState(opts.resume, await trustedLegacyApprovals(db, refs.tenantId, refs.executionId, opts.resume));
  const stash: RunStash = {};
  const model = cloudModelPort({
    env, db, proxy: host.proxy, routing: host.routing, checkCancelled: () => cancel.check(),
    run: { tenantId: refs.tenantId, projectId: refs.projectId, taskId: refs.taskId, executionId: refs.executionId, meterExecutionId: host.meterExecutionId, ...(refs.cloudAgentRef ? { cloudAgentRef: refs.cloudAgentRef } : {}) },
    runRole: host.runRole, pickedModel: host.pick.model, genParams: host.genParams,
    ...(opts.execParams ? { execParams: opts.execParams } : {}),
    cost: host.cost, declaredLimits: host.declaredLimits,
    footprint: () => ({ files: host.writtenPaths.size, repositories: host.repoCtx ? 1 : 0 }),
    fallbackSurface: host.fallbackSurface,
    startStep: resume?.step ?? 0,
  });
  const ports: RunPorts = {
    model,
    capabilities: containProvider(host.provider, {
      db, tenantId: refs.tenantId, executionId: refs.executionId, cloudAgentRef: refs.cloudAgentRef,
      declared: host.declaredLimits, writtenPaths: host.writtenPaths, repositories: host.repoCtx ? 1 : 0,
    }),
    store: {
      load: () => resume,
      save: () => undefined, // the outcome carries the state; the tail hands it to the cursor
      commitMemory: (consolidated) => { stash.consolidated = consolidated; },
      // A platform eviction is not the run's failure: the Durable Object re-arms it from its cursor.
      isResumable: (err) => isInfrastructureEviction(errorMessageOf(err)),
    },
    events: { ...timelineSink(db, refs, () => model.servedModel() ?? host.pick.model), ...(opts.workflow ? { workflow: opts.workflow } : {}) },
    human: durableHuman(env, db, refs),
    steering: pendingSteering(db, refs, model.currentStep),
    // The pack starts empty (the prep inlined the rest); the project's BFKP knowledge fills its recall through the ONE port.
    context: { pack: () => NO_PACK, ...withRecall(cloudRecallSource(env, db, refs.tenantId, refs.projectId)), turnSections: () => [opts.dynamicSystem ?? '', host.cost.budgetNote(host.declaredLimits, host.writtenPaths.size, host.repoCtx ? 1 : 0)].filter(Boolean) },
    extensions: platformTools({
      env, db, tenantId: refs.tenantId, projectId: refs.projectId, meterExecutionId: host.meterExecutionId, executionId: refs.executionId,
      ...(refs.cloudAgentRef ? { cloudAgentRef: refs.cloudAgentRef } : {}), ...(opts.originatingChatId != null ? { originatingChatId: opts.originatingChatId } : {}),
      writeScoped: host.writeScoped,
    }),
  };

  try {
    const task = host.task ?? taskOf(host, rc);
    const policy = policyOf(host);
    const scope = workflowScope({ task, policy });
    if (!resume) {
      for (const { operation, start, end } of setup) {
        recordWorkflowSpan(ports.events, { ...scope, operation }, 'surface', start, 'completed', () => end);
      }
      recordWorkflowSpan(ports.events, scope, 'surface', setupAt);
    }
    const outcome = await openRun({
      task,
      policy,
      ports,
      ...(resume ? { resume } : {}),
      ...(opts.maxSteps !== undefined ? { maxSteps: opts.maxSteps } : {}),
      signal: cancel.controller.signal,
      surface: cloudSurfacePorts({
        env, db, run: refs, runRole: host.runRole, repoCtx: host.repoCtx, delegated: !!opts.delegation, writtenHashes: host.writtenHashes, writtenPaths: host.writtenPaths,
        ...(!opts.decorateProvider ? { codeHealthBaseRef: () => host.codeHealthBaseRef } : {}),
        ...(host.verify ? { sandbox: host.verify.sandbox } : {}),
        taskTitle: host.taskRow.title,
        ladder: host.ladder, features: host.features, resolvedModel: model.servedModel,
        ...(opts.execParams ? { execParams: opts.execParams } : {}),
        ...(opts.shipPolicy ? { ship: opts.shipPolicy } : {}),
        ...(task.assignedWork ? { assignedWork: task.assignedWork } : {}),
      }),
      // The task's words and the board's model picks.
      route: {
        request: host.userContent,
        modelStrict: host.pick.strict,
        ...(host.reviewPin ? { phaseModels: { review: host.reviewPin } } : {}),
      },
    });
    return await settleCloudRun(host, outcome, stash, model, { events: ports.events, scope: { ...scope, step: outcome.state.step } });
  } catch (error) {
    // A thrown port is terminal for this invocation: hand the leases back now, otherwise peers stay
    // blocked until the TTL although this run can no longer use them. The original failure is preserved.
    await releaseLeases(host);
    throw error;
  } finally {
    // Stop the cancel watcher so its timer can't outlive the run, and abort any fetch still in flight.
    cancel.stop();
    cancel.controller.abort();
  }
}
