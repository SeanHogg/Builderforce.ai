/**
 * cloudRunHost — everything the cloud resolves ONCE for a run before the one agent starts
 * (PRD 35 WS3): the ticket's repo, the tenant's plan routing and connected accounts, the
 * run's model pick, its identity and delegated credentials, its declared limits, the
 * capability provider and the cost session. The result is the {@link CloudRunHost} the
 * adapter turns into ports. Nothing here runs a turn or decides what a turn means.
 *
 * Moved out of `cloudAgentEngine.ts` (the engine's setup half): the model-pick seed
 * (learned routing, Evermind, BYO precedence) stays HOST work — what is available to this
 * tenant is a fact about the surface — while the hand-off that follows the pick is the
 * agent's (`policy/model`).
 */
import { catalogTokenEstimator } from '../llm/requestFit';
import { and, eq } from 'drizzle-orm';
import type { ModelFallbackSurface } from '@builderforce/agent-stall';
import type { ToolSchema, CapabilityProvider } from '@builderforce/agent-tools';
import type { DifficultyFeatures } from '@builderforce/difficulty-router';
import type { TierLadder } from '@builderforce/run-policy';
import type { ActionType } from '@builderforce/learned-routing';
import { executionLimits, executions } from '../../infrastructure/database/schema';
import { getLatestBlueprint } from '../blueprint/blueprintDetection';
import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { resolveTicketRepoContext, type TicketRepoContext } from '../repos/commitFileAsPendingChange';
import { resolveRepoRefSha } from '../repos/commitFileToRepo';
import { ensureAgentRunIdentity, delegateCredential } from '../agentIdentity/agentRunIdentity';
import { codingFallbackSurface } from '../llm/codingFallbackSurface';
import { pricesForCall } from '../llm/catalogView';
import { routeRecorderFor, routingRowsForRun } from '../../infrastructure/modelArtifacts/tenantRoutingBinding';
import { byoVendorIdsFromCredentials, resolveTenantLlmCredentials } from '../llm/tenantProviderKeyService';
import { strictWhenConnected } from '../llm/fundingOrder';
import { byoRoutingOptions } from '../llm/tenantProxy';
import { resolveEvermindCodingPin } from '../llm/evermindCodingPin';
import {
  CODING_BACKSTOP_MODELS, llmProxyForPlan, pickCloudModel, type LlmProxyService,
} from '../llm/LlmProxyService';
import { resolveRunModel } from './strictPinInputs';
import { assertCloudServable } from '../llm/tenantModelResolution';
import { buildLiveOrchestration } from './cloudLiveOrchestration';
import { runProxyOf } from './transportProxy';
import { resolveAgentPersonaBrief } from '../agent/agentPersonaBrief';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { AGENT_DEFAULT_MODEL_SENTINEL } from './cloudAgent/agent';
import {
  emitModelSelection, hasVendorKeys, refuseCloudRunWithoutByo, requestedModelForRole, requestedReviewModel, resolveCloudRouting,
  resolveLearnedRoutingInputs, cloudRunRoleForModelPin, runSubmitterLimitsExempt, type CloudRouting,
} from './cloudAgent/routing';
import { cloudRunCreditRouting, refreshRunCreditRouting } from './cloudAgent/runCreditRouting';
import { NO_PACK, taskOf } from './cloudTask';
import { openingAnswer, type RunTask, ownerRunSystemPrompt, turnRole } from '@builderforce/agent-run';
import { composeRunProvider } from './cloudAgent/runProvider';
import { loadRunAdmission } from './cloudAgent/runAdmission';
import { resolveRunWritePaths, runScopeInputs, scopeRunProvider } from './cloudAgent/runWritePaths';
import { platformToolSchemasFor } from './cloudAdapterTools';
import { seedWrittenHashes, type WrittenFileHashes } from './cloudAgent/writtenFileHashes';
import { heartbeatExecution } from './cloudAgent/runContext';
import { durableRunCaps } from './cloudAgent/runSurfaceCaps';
import { cloudAgentToolsFor } from './cloudAgentTools';
import { startCancelWatcher, type CooperativeCancel } from './cloudLoopControl';
import { recordCloudToolEvent } from './cloudToolEvents';
import { buildCloudProvider } from './cloudProvider';
import { meterExecutionIdOf, ownerCatalogOf } from './cloudRunDelegation';
import { openCostLoopSession, type CostLoopSession } from './costLoop/costLoopSession';
import { cloudRoutingExploration } from './costLoop/runLevers';
import { cloudTierLadder } from './costLoop/cloudTierLadder';
import type { RunSandbox } from './sandbox/runSandbox';
import type { VerifyShell } from '@builderforce/agent-run';
import type { CloudEngineContext } from './cloudAgentEngine';
import type { CloudLoopOpts, CloudLoopResult } from './cloudRunOpts';
import type { CloudLoopState } from './cloudRunState';
import { executionSource } from './executionSource';
import type { CloudRunRefs } from './cloudAdapterPorts';

/** Capture the source tree at first repository access. Best-effort on the provider read, but
 * never fabricates a ref: absence remains explicit in rehearsal reports. */
async function stampExecutionSourceRef(db: Db, tenantId: number, executionId: number, repoCtx: TicketRepoContext): Promise<string | null> {
  const sourceSha = await resolveRepoRefSha(repoCtx, repoCtx.branch) ?? await resolveRepoRefSha(repoCtx, repoCtx.base);
  if (!sourceSha) return null;
  const [run] = await db.select({ payload: executions.payload }).from(executions).where(and(eq(executions.id, executionId), eq(executions.tenantId, tenantId))).limit(1);
  let payload: Record<string, unknown> = {};
  try { payload = run?.payload ? JSON.parse(run.payload) as Record<string, unknown> : {}; } catch { payload = {}; }
  if (payload.sourceSha === sourceSha) return sourceSha;
  await db.update(executions).set({ payload: JSON.stringify({ ...payload, sourceSha }) }).where(and(eq(executions.id, executionId), eq(executions.tenantId, tenantId)));
  return sourceSha;
}

/** What the adapter needs to run the cloud through the one agent. */
export interface CloudRunHost {
  env: Env;
  db: Db;
  refs: CloudRunRefs;
  task?: RunTask;
  taskRow: { id: number; title: string; description: string | null };
  /** Where this run's tokens bill — a child's are its parent's. */
  meterExecutionId: number;
  systemPrompt: string;
  userContent: string;
  opts: CloudLoopOpts;
  repoCtx: TicketRepoContext | null;
  readonly codeHealthBaseRef?: string | null | undefined;
  repoMiss: string;
  routing: CloudRouting;
  /** The live set of paths the run has written (the provider and the finish gates share it). */
  writtenPaths: Set<string>;
  /** HOST-G015: the run holds only the write-scope allowlist (its provider is already cut; its platform tools are cut by the adapter). */
  writeScoped?: boolean;
  /** The content hash of each written file as the run left it; persisted so run-end facts stay anchored across ticks. */
  writtenHashes: WrittenFileHashes;
  provider: CapabilityProvider;
  /** The sandbox and its shell, when the run has one. */
  verify?: { sandbox: RunSandbox; shell: VerifyShell };
  cost: CostLoopSession;
  declaredLimits: { maxFiles: number | null; maxRepositories: number | null; maxSpendMillicents: number | null } | undefined;
  proxy: LlmProxyService;
  /** The run-start pick: a hard pin when `strict`, else the plan's soft seed. */
  pick: { model: string; strict: boolean };
  runRole: string;
  /** The model that reviews the run's change (its verify phase) — `requestedReviewModel`. */
  reviewPin: string | undefined;
  fallbackSurface: ModelFallbackSurface | null;
  ladder: TierLadder;
  features: (turnIndex: number, messages?: readonly unknown[]) => DifficultyFeatures;
  genParams: { temperature?: number; topP?: number; maxTokens?: number };
  cancel: CooperativeCancel;
}

type HostSetupOperation = 'host_policy_gates' | 'host_identity_bind' | 'host_model_setup' | 'host_tool_catalog' | 'host_grounding';
type OpenedCloudRun = { host: CloudRunHost } | { stopped: CloudLoopResult };

/**
 * Resolve everything the run needs. A run the platform halted, or one whose workspace
 * connected accounts none of which resolved, stops here with the named reason — never
 * composes a chain that would spend from the operator pool.
 */
export async function openCloudRunHost(
  rc: CloudEngineContext,
  input: { model: string | undefined; systemPrompt: string; userContent: string },
  opts: CloudLoopOpts,
  completed?: (operation: HostSetupOperation) => void,
): Promise<OpenedCloudRun> {
  const { env, db, executionId, tenantId, taskRow, cloudAgentRef, agentLabel, projectId } = rc;
  if (env.AGENT_EXECUTION_ENABLED?.trim().toLowerCase() === 'false') {
    return { stopped: { ok: false, output: 'Agent execution is halted by the platform operator.', cancelled: true, finished: true } };
  }
  const resume: CloudLoopState | undefined = opts.resume;
  // Tenant "LLM" (migration 0211): a `tenant_model:<slug>` ref expands to its configured base model + system
  // directives so THIS run honours the tenant's model config on every surface. Its sampling params fill what
  // the caller did not set, exactly as the gateway route does.
  // Expanded by the strict-pin decision's input seam (`strictPinInputs`), so the on-prem dispatch decides over the same model.
  // Independent lookups. Issuing credentials still waits for the resolved write scope.
  // The execution and its ticket are read once here; every later step that needs one of their columns takes this row.
  const admitted = loadRunAdmission(db, tenantId, executionId);
  const [runModel, writePaths, admission] = await Promise.all([
    resolveRunModel(env, db, tenantId, input.model),
    resolveRunWritePaths(admitted),
    admitted,
  ]);
  if (!admission.ticket || admission.ticket.id !== taskRow.id) throw new Error('Run admission did not match its ticket');
  // Resolve the ticket repo ONCE per run. On the durable surface the first tick resolves it and every
  // later tick reuses the persisted context — so the finalize tick can always open the PR for files
  // earlier ticks committed, and the git credential is not re-decrypted on every alarm tick.
  let repoCtx: TicketRepoContext | null;
  let repoMiss: string;
  if (resume && 'repoCtx' in resume) {
    repoCtx = resume.repoCtx ?? null;
    repoMiss = resume.repoMiss ?? '';
  } else {
    const repoResolved = await resolveTicketRepoContext(db, integrationCredentialSecret(env), tenantId, taskRow.id, admission.ticket);
    repoCtx = repoResolved.ok ? repoResolved.ctx : null;
    repoMiss = repoResolved.ok ? '' : repoResolved.reason;
  }
  const writtenPaths = new Set<string>(resume?.run?.writtenPaths ?? resume?.writtenPaths ?? []);
  const writtenHashes = seedWrittenHashes(resume?.writtenHashes);
  // Rehearsals use frozen reads. Never reinterpret a legacy post-write checkpoint as a fresh tree.
  const previousRef = resume?.codeHealthBaseRef !== undefined ? resume.codeHealthBaseRef
    : writtenPaths.size || !repoCtx || opts.decorateProvider ? null : undefined;
  const source = executionSource(previousRef, () => stampExecutionSourceRef(db, tenantId, executionId, repoCtx!));

  const { tenantModel } = runModel;
  // A cloud run cannot execute a device-only artifact (gguf, onnx, an adapter): refuse it typed, never run the plan default.
  assertCloudServable(tenantModel);
  let effectiveModel = runModel.model;
  // The tenant model's sampling, read by the same seam a host delivery stamps it from (`strictPinnedPayload`).
  const genParams: { temperature?: number; topP?: number; maxTokens?: number } = {
    ...(runModel.sampling ?? {}),
    ...(opts.genParams ?? {}),
  };
  // A write-scoped run (its payload's `writePaths`, or its ticket's `tasks.write_paths`,
  // whoever dispatched it) gets no sandbox — a shell writes wherever it likes — and holds
  // only the allowlisted capabilities (`runWritePaths.SCOPED_RUN_CAPABILITIES`).
  const scope = runScopeInputs(writePaths, opts.sandbox);
  const sandbox = scope.sandbox;
  const surfaceCaps = scope.capabilities(durableRunCaps(env, tenantId, opts.delegation, repoCtx, !!sandbox));
  const meterExecutionId = meterExecutionIdOf(executionId, opts.delegation);
  completed?.('host_policy_gates');
  const runIdentity = await ensureAgentRunIdentity(db, {
    run: admission, tenantId, executionId, agentRef: cloudAgentRef, issuedBy: `execution:${executionId}`, capabilities: [...surfaceCaps],
  });
  const releasedModel = runIdentity.definition?.baseModel;
  if (typeof releasedModel === 'string' && releasedModel.trim() && releasedModel !== AGENT_DEFAULT_MODEL_SENTINEL) effectiveModel = releasedModel.trim();
  const repositoryDelegationId = repoCtx
    ? await delegateCredential(db, {
      tenantId, principalId: runIdentity.principalId, credentialKind: 'repository', credentialRef: repoCtx.repoId,
      scopes: ['repository:read', 'repository:write'],
    })
    : undefined;
  const [declaredLimits] = await db.select({
    maxFiles: executionLimits.maxFiles, maxRepositories: executionLimits.maxRepositories, maxSpendMillicents: executionLimits.maxSpendMillicents,
  }).from(executionLimits).where(and(eq(executionLimits.tenantId, tenantId), eq(executionLimits.executionId, executionId))).limit(1);
  completed?.('host_identity_bind');
  // The core tools the registry derives from the provider's capabilities, plus the curated platform tools.
  const cloudTools: ToolSchema[] = [...cloudAgentToolsFor(surfaceCaps), ...platformToolSchemasFor(opts.originatingChatId, scope.scoped)];
  // An owner run whose tools, after its policy gates, can change code reads the engineering standards (its repository's own
  // `.builderforce/standards.md` text when it commits one, read at prep); a child's block was decided by role in
  // `prepareChildStart` (`ownerCatalogOf` hands it none). The prepared prompt carries no standards (`prepareCloudRun`).
  const systemPrompt = ownerRunSystemPrompt(input.systemPrompt, tenantModel?.directives, ownerCatalogOf(cloudTools, opts), rc.standardsOverride);

  // Project Evermind consumer: the ONE Evermind coding-pin decision (`evermindCodingPin.ts`), shared with the on-prem dispatch.
  // Reuse admitted routing across ticks, with its credit route re-read (a run that drains its credits closes its overflow).
  // Resolve credentials afresh for rotation and check BYO before creating the proxy.
  const [evermind, routing, loopCreds] = await Promise.all([
    resolveEvermindCodingPin(env, db, tenantId, effectiveModel),
    resume?.routing
      ? refreshRunCreditRouting(env, tenantId, resume.routing, () => runSubmitterLimitsExempt(env, tenantId, executionId, admission))
      // Admission records the submitter's TRUE exemption (one read per run; resumed ticks carry it).
      : runSubmitterLimitsExempt(env, tenantId, executionId, admission).then((limitsExempt) => resolveCloudRouting(env, tenantId, undefined, { limitsExempt })),
    resolveTenantLlmCredentials(env, tenantId),
  ]);

  // Fail-closed BYO (GAP-B4): a workspace that CONNECTED providers declared "run on my account".
  const byoBlocked = await refuseCloudRunWithoutByo(db, { tenantId, cloudAgentRef, executionId }, loopCreds);
  if (byoBlocked) return { stopped: { ok: false, output: byoBlocked.message, cancelled: false, finished: true } };
  const { anthropicOAuthToken, openaiCodexAuth, xaiOAuthToken, vendorKeys: tenantVendorKeys } = loopCreds;
  // The plan proxy, unless the caller supplies the model itself (the pipeline bench only: `CloudLoopOpts.modelTransport`).
  // The credit policy closes the operator-funded paid coders for a run that cannot fund them (Free, or no credits).
  // ONE input: the proxy, the soft seed, the tier ladder and the fallback surface all read this.
  const credit = cloudRunCreditRouting(routing);
  const proxy = runProxyOf(opts.modelTransport, () => llmProxyForPlan(env, routing.effectivePlan, routing.premiumOverride, {
    backstopModels: CODING_BACKSTOP_MODELS, codingOnly: true, ...credit,
    ...(anthropicOAuthToken ? { anthropicOAuthToken } : {}), ...(openaiCodexAuth ? { openaiCodexAuth } : {}), ...(xaiOAuthToken ? { xaiOAuthToken } : {}),
    ...(hasVendorKeys(tenantVendorKeys) ? { tenantVendorKeys } : {}), ...byoRoutingOptions(loopCreds),
    ...strictWhenConnected(loopCreds.configuredProviders.length > 0),
  }));

  const refs: CloudRunRefs = { tenantId, projectId, taskId: taskRow.id, executionId, ...(cloudAgentRef ? { cloudAgentRef } : {}), agentLabel };
  const task = taskOf({ refs, taskRow, opts, systemPrompt, userContent: input.userContent }, rc);
  const roleForPin = cloudRunRoleForModelPin({ spawnRole: opts.delegation?.spec?.role, deliveryRole: opts.requiredSignoff?.roleKey });
  const requested = requestedModelForRole(env, roleForPin, effectiveModel);
  const runRole = turnRole(opts.delegation?.spec?.role);
  // All four reads depend on admission, none depends on the selected model.
  const [learned, prices, cost, tenantModels] = await Promise.all([
    resume || openingAnswer(task, NO_PACK)
      ? { actionType: 'other' as ActionType, actionStats: undefined }
      : resolveLearnedRoutingInputs(env, db, { tenantId, projectId, taskRow: { ...taskRow, actionType: admission.taskActionType } }),
    pricesForCall(env, runRole, opts.arcStage),
    openCostLoopSession({
      env, db, tenantId, executionId, taskId: taskRow.id, meterExecutionId, plan: routing.effectivePlan, role: runRole, run: admission,
      ...(resume ? { resume } : {}),
      record: (toolName, category, detail, result) => recordCloudToolEvent(db, { tenantId, cloudAgentRef, executionId, toolName, category, detail, result }),
    }),
    // The tenant's promoted, role-opted own models: rows the soft seed ranks like any other.
    routingRowsForRun(env, db, tenantId),
  ]);
  const opening = [{ role: 'system', content: systemPrompt }, { role: 'user', content: input.userContent }];
  const byoVendors = byoVendorIdsFromCredentials(loopCreds);
  const estimate = catalogTokenEstimator(cloudTools);
  const promptTokens = estimate(opening);
  // Times the decision for the `own_model.route` span, written only when a tenant model was a candidate.
  const finishRoute = routeRecorderFor(db, tenantId);
  // `pickCloudModel` = THE strict-pin decision (`decideStrictPin`, shared with the on-prem dispatch), else the soft seed.
  const pick = pickCloudModel(requested, routing.effectivePlan, routing.premiumOverride, {
      tenantModels,
      ...(evermind.evermindCoding ? { evermindCoding: evermind.evermindCoding } : {}),
      ...(evermind.pinned ? { evermindPinned: evermind.pinned } : {}),
      actionType: learned.actionType,
      actionStats: learned.actionStats,
      bias: opts.routingBias,
      role: runRole,
      arcStage: opts.arcStage,
      prices, explore: cloudRoutingExploration(env, tenantId),
      estimatedTokens: promptTokens,
      byoVendors,
      byoVendorPriority: loopCreds.vendorPriority,
      byoAlertedVendors: loopCreds.alertedVendors ?? [],
      isSuperadmin: routing.isSuperadmin,
      registeredModels: loopCreds.registeredModels,
      preferredRegisteredModel: loopCreds.preferredOpenRouterModel,
      byoSelectedModels: loopCreds.byoSelectedModels,
      premiumEntitled: routing.premiumEntitled,
      autoOnly: credit.autoOnly,
    });
  // Once per run, like the timeline's selection row: a resumed tick re-reads the same decision.
  if (!resume) finishRoute(pick.tenantRoute);
  const ladder = cloudTierLadder(byoVendors, routing.effectivePlan, routing.premiumOverride, loopCreds.configuredProviders.length > 0, credit);
  // Make the model choice legible on the timeline — once, at run start. Best-effort.
  if (!resume) {
    await emitModelSelection(db, { tenantId, cloudAgentRef, executionId, requested, pick, plan: routing.effectivePlan, premium: routing.premiumOverride, actionType: learned.actionType });
  }

  // Hard cancel: a background watcher aborts the in-flight gateway fetch the instant it sees CANCELLED.
  completed?.('host_model_setup');
  const cancel = startCancelWatcher(rc.isCancelled);
  const blueprint = await getLatestBlueprint(env, projectId).catch((error) => {
    reportCaughtError(error, { source: 'application/runtime/cloudRunHost.ts', operation: 'getLatestBlueprint', context: { logMessage: '[cloud-run] failed to load blueprint', projectId } });
    return null;
  });
  completed?.('host_grounding');
  const built = buildCloudProvider({
    env, db, tenantId, projectId, executionId, taskRow, agentLabel, cloudAgentRef, repoCtx, repoMiss, writtenPaths, writtenHashes,
    capabilities: surfaceCaps,
    captureSource: source.capture,
    principalId: runIdentity.principalId,
    ...(repositoryDelegationId ? { repositoryDelegationId } : {}),
    ...(opts.frozenReadRef ? { frozenReadRef: opts.frozenReadRef } : {}),
    blueprint,
  });
  // IDE workspace (repo-less project) → sandbox (shell + clone) → rehearsal decoration (`decorateProvider`; a live run passes none).
  const composed = await composeRunProvider({
    env, db, built, repoCtx,
    run: { tenantId, taskId: taskRow.id, executionId, agentLabel, ...(cloudAgentRef ? { cloudAgentRef } : {}), writtenPaths, writtenHashes },
    ...(sandbox ? { sandbox } : {}),
    signal: cancel.controller.signal,
    heartbeat: () => heartbeatExecution(db, executionId),
    ...(opts.decorateProvider ? { decorate: opts.decorateProvider } : {}),
  });
  // A write-scoped run holds ONLY the allowlist: file reads and a `repoWrite` that refuses
  // every write outside its prefixes.
  const scoped = scopeRunProvider(composed.provider, writePaths);
  // Delegation. A child is its OWN durable run — a run with no place in a tree (a rehearsal)
  // gets no spawner, and neither does a write-scoped run (delegating is not on its allowlist).
  const provider: CapabilityProvider = {
    ...scoped,
    ...(opts.delegation && scope.mayDelegate ? {
      orchestration: buildLiveOrchestration({
        env, db, runtime: opts.delegation.runtime, parent: opts.delegation.parent,
        // Delegating AS one of the workspace's agents — the ONE persona compiler.
        personaBrief: (agent) => resolveAgentPersonaBrief(env, tenantId, agent),
        heartbeat: () => heartbeatExecution(db, executionId),
      }),
    } : {}),
  };

  completed?.('host_tool_catalog');
  return {
    host: {
      env, db, refs, task, taskRow, meterExecutionId,
      systemPrompt, userContent: input.userContent, opts,
      repoCtx, get codeHealthBaseRef() { return source.value; }, repoMiss, routing, writtenPaths, writtenHashes, provider, writeScoped: scope.scoped,
      ...(composed.verify ? { verify: composed.verify } : {}),
      cost, declaredLimits, proxy,
      pick: { model: pick.model, strict: pick.strict === true },
      runRole,
      reviewPin: requestedReviewModel(env),
      fallbackSurface: codingFallbackSurface(byoVendors, routing.effectivePlan, routing.premiumOverride, credit),
      ladder,
      features: (turnIndex, messages) => ({ actionType: learned.actionType, role: runRole, promptTokens: messages && messages.length > 0 ? estimate(messages) : promptTokens, toolCount: cloudTools.length, turnIndex }),
      genParams, cancel,
    },
  };
}

