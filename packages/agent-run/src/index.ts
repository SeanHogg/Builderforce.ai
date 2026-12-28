/**
 * @builderforce/agent-run — THE one agent (PRD 35 §3.2).
 *
 * The policy-bearing core every BuilderForce entry point drives. An adapter supplies
 * PORTS (model, capabilities, store, events, human, steering, context) and nothing
 * else — no loop, no branch on behaviour, no policy. This package owns the run
 * contract (`contract.ts`), the prompt assembly and the twelve policy hooks
 * (`policy/*`), and it is the ONE importer of the kernel (`@builderforce/agent-loop`).
 *
 * Worker-, browser- and Node-safe: no `node:*` imports, no DOM.
 *
 * A workstream lands its behaviour by replacing ONE folder under `policy/` — never by
 * editing this barrel or `runAgent.ts`. See `policy/index.ts` for the composition.
 */

// The run contract — every type an adapter and the agent exchange.
export * from "./contract.js";

// The optional ports a surface with its own tools and deliverables supplies (canvas).
export * from "./surface.js";
export { continuesTruncated, MAX_FINAL_CONTINUATIONS, MAX_INTERRUPTED_RETRIES, nextRetry, TRUNCATED_CONTINUE_DIRECTIVE, TRUNCATED_FINAL_CONTINUE_DIRECTIVE, type RetryFacts, type RunRetry } from "./runRetry.js";

// The ONE scripted task every entry point's conformance case runs (PRD 35 §3.3), and the trace fold it is compared by.
export * from "./conformanceTask.js";
// The order a batch's spawns dispatch in (a review after the writer it reviews): hosts' tests drive the same rule the kernel applies.
export { orderSpawnCalls } from "./kernelToolHooks.js";
export * from "./telemetry/workflowMetrics.js";
// The ONE parser of an on-device request's compute use (`usage.compute`), and how it rides and is summarized from the request span.
export * from "./computeUse.js";
export * from "./telemetry/computeSpan.js";
// The ONE reader of a run's spans, whatever a surface keeps them in (a live sink, a run cell's trace, audit rows): pipeline-bench D6.
export * from "./telemetry/workflowReader.js";
export { tapEvents, type EventTap } from "./tapEvents.js";

// The default `RunPolicy.delegation.readsBeforeNudge`: every adapter that lets the agent nudge says this, not its own number.
export { READS_BEFORE_DELEGATION_NUDGE as DEFAULT_READS_BEFORE_NUDGE } from "@builderforce/agent-tools/run-guards";

// The one agent. `RunAgentInput` is the single entry point.
export { isRunCancelled } from "./runSettle.js";
export { runAgent, type RunAgentInput } from "./runAgent.js";

// THE one entry into the runtime: surfaces hand ports + a RouteInput, never a module set (`check:one-execution`).
export { openRun, type OpenRunInput, type SurfacePorts, type PublishGatePort, type CloseOutMode, type CloseOutPort } from "./openRun.js";
export { defaultPipelineRouting } from "./route/routeRun.js";
export type { AssignedWork, WorkEvidence, RunWorkPort, RunWorkScorecard } from "./workPlan.js";
export { applyWorkEvidence, childWorkPort, evaluateRunWork, MAX_OPEN_WORK_HOLDS, recordWorkSnapshot, workSupportsRoutingSample } from "./workPlan.js";
export { routeRun, type RouteDecision, type RouteInput, type RouteStart } from "./route/routeRun.js";

// The §8.2 outcome row (WS6): the builder, the per-run tally, and the trace fold an
// adapter uses to persist base counts for a run that died before it settled.
export * from "./telemetry/index.js";

// The policy composition — the twelve modules and how they are bound. Exported so a
// test can assert a module is a no-op, and so an adapter that overrides ONE module
// (its own compaction, say) can do it without a second composition.
export {
  composePolicyHooks,
  defaultPolicyModules,
  type PolicyModules,
  type PolicyHooks,
  type PolicyContext,
  type PolicyToolCall,
  type CompactionHook,
  type CompactionResult,
  type StallHook,
  type StallDecision,
  type StallAction,
  type SteeringHook,
  type AskHook,
  type SubagentsHook,
  type FinishHook,
  type GuardsHook,
  type GuardControl,
  type GuardDecision,
  type VerifyHook,
  type VerifyResult,
  type MemoryHook,
  type ContextHook,
  type ToolsHook,
  type ModelHook,
  type ModelDecision,
} from "./policy/index.js";

// The ENGINE ports an adapter binds a module with (`composePolicyHooks({ finish: createFinishHook(ports) })`):
// the module stays the policy's; the adapter only hands it the couplings its surface has.
export { replacementAntiPatternNote } from "./policy/guards/postEdit.js";
export { ciFinishDecision, formatSummary as formatCiSummary, MAX_CI_PENDING_FINISH_BLOCKS, MAX_CI_FAILURE_FINISH_BLOCKS,
  type CiFinishDecision, type CiFinishState, type CommitCiStatus, type CommitCiVerdict } from "./policy/finish/ciGate.js";
export { closeOutDecision, finishConditionMet, type CloseOutEvidence } from "./policy/finish/closeOut.js";
export { createFinishHook, workFinishPorts, type CodeHealthPort, type CodeHealthStopInput, type FinishPorts } from "./policy/finish/index.js";
export { createGuardsHook, FINISH_RECORD_BRIEF, FINISH_RECORD_TURNS, PROGRESS_FORCED_LABEL, type GuardPorts, type ProgressBinding, type ProgressFacts, type ProgressTurnOptions } from "./policy/guards/index.js";
export { createVerifyHook, verifyRunWork, type VerifyPorts } from "./policy/verify/index.js";
export { recordVerifyEvents } from "./policy/verify/recordVerifyEvents.js";
// The verify phase's PURE functions, for the surfaces that run it outside a hook (a cloud run's tail, an @-reply): one
// definition, not a copy per surface. The DB-bound halves (the audit rows, the memory write) stay with the surface.
export { applyVerifyPhase, describeVerifyOutcome, runVerifyPhase, type RunVerifyInput, type RunVerifySurface } from "./policy/verify/runEndMemory.js";
// The ONE run-end sequence (verify -> record the verdict -> remember) both the cloud tail and the @-reply run through.
export { runEndTail, type RunEndTailPorts } from "./policy/verify/runEndTail.js";
export { inRunVerifyOutcome, planInRunVerify, type InRunVerifyOutcome, type InRunVerifySurface } from "./policy/verify/inRunVerify.js";
export { detectRunner, parsePackageScripts, readPackageScripts, runSandboxVerify, VERIFY_BUDGET_MS, type SandboxVerifyResult, type VerifySandbox, type VerifyShell } from "./policy/verify/sandboxVerify.js";
// The finish gates and the model hand-off, for the surfaces whose own modules compose them with their dependencies.
export {
  evaluateFinishGates,
  finishGateSnapshot,
  initialFinishGateState,
  isInconclusiveFinishBlock,
  matchesRequiredReviewSignoff,
  missingReviewVerdictMessage,
  type FinishBlockReason,
  type FinishGateArgs,
  type FinishGatePorts,
  type FinishGateSnapshot,
  type FinishGateVerdict,
  type RequiredReviewSignoff,
} from "./policy/finish/gates.js";
export { assertsUnrunVerification, hasNoCodeDeliverable } from "./policy/finish/finishTools.js";
export { MAX_CODE_HEALTH_ROUNDS } from "./policy/finish/codeHealth.js";
export {
  createModelHook,
  type RecordedModelPreflight,
  cascadeReason,
  initialModelRunState,
  policyRole,
  recordSuccess,
  requestForTurn,
  resumeModelRunState,
  retryOutcome,
  routeAroundFailure,
  stallStep,
  turnRequestFields,
  turnRole,
  downgradeDecision,
  planModelWarning,
  type DowngradeInput,
  type DowngradeKind,
  type ModelRunState,
  type PlanModelWarning,
  type PolicyTurnRequest,
} from "./policy/model/index.js";
export { DEFAULT_SAMPLING_ROLE, ROLE_SAMPLING, samplingFor, samplingPolicy, samplingFields, openAiSamplingFields, samplingOfFields, samplingOfOpenAiFields, isFiniteSamplingValue, type SamplingOverride } from "./policy/model/sampling.js";
export { CODE_CHANGE_TOOLS, canChangeCode } from "./policy/model/reask.js";
export { withModelDirectives } from "./policy/model/directives.js";
export { ownerRunChangesCode, ownerRunSystemPrompt, type OwnerRunCatalog } from "./policy/model/ownerRunPrompt.js";
export { ROLE_CORE_TOOLS, selectCatalog, deferredToolRole, coreToolNames } from "./policy/tools/catalog.js";
export { runToolSearch, promptNamedTools } from "./policy/tools/searchHelpers.js";
export { withVolatileTail } from "./turnContext.js";
export {
  UPDATE_TASK_STATE_SCHEMA,
  UPDATE_TASK_STATE_TOOL,
  TASK_STATE_MAX_TOKENS,
  applyTaskStateUpdate,
  renderTaskState,
  type TaskState,
} from "./policy/tools/taskState.js";
export { openingRows } from "./turnContext.js";
export { RUN_CANCELLED_NOTICE } from "./policy/steering/index.js";
export { compactionSavedTokens, foldLimits, type HistoryCompactionPorts } from "./policy/compaction/history.js";
export { createCompactionHook, type CompactionHookOptions } from "./policy/compaction/index.js";
export { conversationMemorySummaryRequest, projectMemorySummaryRequest } from "./policy/compaction/summary.js";
export {
  DEFAULT_MEMORY_FLUSH_SOFT_TOKENS,
  preCompactionMemoryFlushDue,
  preCompactionMemoryFlushSettings,
  type MemoryFlushSettings,
} from "./policy/compaction/memoryFlush.js";
export {
  DEFAULT_PI_COMPACTION_RESERVE_TOKENS_FLOOR,
  compactionReserve,
  ensureCompactionReserveTokens,
  resolveCompactionReserveTokensFloor,
} from "./policy/compaction/reserve.js";
export { HOLD_INPUT_SAFETY, IMAGE_CHAR_ESTIMATE, runRowHandoff, toRunRow, turnSizeOf, type TurnSizeInput } from "./policy/compaction/rows.js";
// The per-row memo and the per-schema JSON length a surface's own transcript/wire caches share (`brain-embedded` wire rows, the
// gateway's catalog fit), so no surface keeps a second copy of either.
export { rowMemo } from "./rowMemo.js";
export { jsonListChars } from "./jsonListChars.js";
export { firstTurnReplyTokens, replyTokensFor } from "./replySize.js";
export { firstTurnSize, turnHoldSize, type TurnHoldInput } from "./firstTurnSize.js";
export { packForModelHandoff, type HandoffAccessor, type ModelHandoffInput, type ModelHandoffResult } from "./policy/compaction/handoff.js";
// The compaction primitives a surface sizes its own budgets with (the cost-loop session, the gateway summarizer).
export {
  OBSERVATION_MASK_TURNS,
  compactOwnedMessages,
  compactMessages,
  compactionBudget,
  compactionSummaryRequest,
  elideToFit,
  maskOldObservations,
  toolsTokensOf,
  CLOUD_COMPACT_DEFAULTS,
  type CompactOptions,
  type CompactionSummarizer,
} from "./policy/compaction/compact.js";

// The in-process steering queue as a `SteeringSource` port — what a surface that keeps
// its composer queue in memory hands the agent (`queueSteerMessage` posts to it).
export { queueSteerMessage, runSteeringSource } from "./policy/steering/index.js";
export { childWorkRefs } from "./policy/steering/runSteering.js";

// What an adapter needs to run a child (never to decide behaviour): what a child run is
// derived from its owner's — its policy, its capabilities, its result.
export { assertCanSpawnChild, canSpawnChild, CHILD_SPAWN_REFUSAL, childPolicy, childProvider, childResult, dispatchLineageOf, prepareChildStart, spawnChild, validateChildStart } from "./policy/subagents/index.js";
export type { SpawnChildRequest, ChildLineage, ChildStartRequest, SpawnChildPorts } from "./policy/subagents/index.js";
export { sameChildModel } from "./policy/subagents/index.js";
export type { ChildModelSeam } from "./policy/subagents/index.js";

// The tools a surface granting these capabilities is offered, before the tools policy narrows them.
export { offeredSchemas } from "./runTurn.js";

// The ONE governance-gate evaluation (path-scoped `block`, synonyms across `write` /
// `write_file` / `Write`). A surface whose own tool dispatch is not yet the agent's
// (the embedded runner's native loop) asks it here instead of keeping a second copy.
export { evaluatePolicyGateSeam, isPolicyRefusal, isToolWithheld, policyRefusalMessage } from "./policy/tools/gates.js";

// The per-turn tool selection's advertised-set size (a surface that ranks its own way hands `rank` to the selector and keeps this cap).
export { DEFAULT_TOOL_LIMIT, PINNED_OVERFLOW, selectToolsForTurn, type SelectToolsOptions, type SelectToolsResult } from "./policy/tools/selectTools.js";
// The code/verify turn cap (`roleCap.ts`): a surface that decides when its router rides reads the same limit the selection holds.
// The selection a closed surface's turn makes over its own catalog (`platform.ts`): what a surface's tests drive to read its menu.
export { selectPlatformCatalog } from "./policy/tools/platform.js";
export { ROLE_TOOL_LIMIT, ROLE_COMPANION_TOOLS, isCappedToolRole, roleToolLimit, roleToolNames, roleCappedSelection, type CappedToolRole } from "./policy/tools/roleCap.js";

// The window-sized cut of a tool result's text, for the surfaces that cut a message themselves (the on-prem runner's
// persistence guard and pre-send guard). The cost-lever log summarizer is theirs: they pass it as `hooks`.
export {
  HARD_MAX_TOOL_RESULT_CHARS,
  calculateMaxToolResultChars,
  isOversizedToolResult,
  sessionLikelyHasOversizedToolResults,
  toolResultTextLength,
  truncateOversizedToolResultsInMessages,
  truncateToolResultMessage,
  truncateToolResultText,
  type ToolResultMessage,
  type TruncateHooks,
} from "./policy/tools/truncation.js";

// The delegation gate - the ask for sub-agents, whether the run left it undone, and the nudges.
export {
  asksForSubagents,
  attemptedDelegation,
  canSpawnHere,
  earlyDelegationNudge,
  isSpawnTool,
  leftDelegationUndone,
  undelegatedRequestNudge,
  type DelegationRequestInput,
} from "./policy/subagents/delegationRequest.js";

// The step a steer interrupts, and the rows the model reads for it - one copy, shared with the
// Brain's run store (`brain-embedded` re-exports these).
export {
  INTERRUPTED_BY_STEER,
  SKIPPED_BY_STEER,
  WAIT_INTERRUPTED_BY_STEER,
  isInterruptibleCall,
  runToolInterruptibly,
  skipOnSteer,
} from "./policy/steering/index.js";

// The queue's other half - what a surface that DRAINS it itself (the Brain's run store) reads.
// ONE copy: `brain-embedded` re-exports these, it keeps no queue of its own.
export {
  drainRunSteering,
  hasQueuedSteering,
  hasRunInterrupt,
  newSteerKey,
  onRunInterrupt,
  requeueRunSteering,
  resetRunSteering,
  type RunSteerMessage,
} from "./policy/steering/runSteering.js";

// The run's USD cap (`RunPolicy.budgets.usd`): the wording and the arithmetic, one copy. The Brain takes them from here.
export {
  budgetContainedReply,
  budgetWarning,
  localSpendMeter,
  runBudgetCapMillicents,
  usdBudget,
  type BudgetVerdict,
  type UsdBudget,
} from "./policy/budget/usd.js";

// The no-progress breaker's counter: consecutive calls the read cache answered.
export {
  CACHE_SERVED_STREAK,
  CacheServedStreak,
  MAX_NO_PROGRESS_TURNS,
  MIN_STREAK_TURNS,
  type ServedStreakState,
} from "./policy/tools/cacheServedStreak.js";

export { greetingAnswer, openingAnswer } from "./policy/context/openingAnswer.js";

// THE knowledge recall port every host binds into `ContextSource.recall` (OWN-G010).
export {
  AGENT_RECALL_SCOPE_PREFIX,
  RECALL_HIT_LIMIT,
  RECALL_HIT_MAX_CHARS,
  RECALL_TOKEN_BUDGET,
  RecallDeadlineError,
  agentRecallScope,
  indexRecallSource,
  perRunRecall,
  recallLine,
  recallLines,
  reportingRecall,
  type RecallHit,
  type RecallingKnowledgeIndex,
  type RecallRequest,
  type RecallSource,
} from "./policy/context/recallSource.js";
