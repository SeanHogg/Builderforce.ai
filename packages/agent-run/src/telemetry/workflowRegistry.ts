/**
 * telemetry/workflowRegistry — THE workflow registry (section 5 of the pipeline map): every stage and every operation a span
 * can name, each with its declared `per` (how often it may run in one run, run-delta's `OperationScope`). The stage list, the
 * operation → stage map and the efficiency rules' `OperationScopes` are all DERIVED from these two rows; there is no second table.
 *
 * A `per` states the invariant the operation is meant to keep, never the count a measurement happened to see: a span that runs
 * more often than its `per` allows is `efficiency.cardinality-exceeded`, and an operation missing here is
 * `efficiency.undeclared-operation`. IDs are diagnostic protocol fields, not UI copy.
 */
import type { OperationScope, OperationScopes } from '@builderforce/agent-tools/run-delta';

interface StageDef { readonly per: OperationScope }
interface OperationDef { readonly stage: WorkflowStage; readonly per: OperationScope; readonly model?: true }

/** The stages, in pipeline order; each stage's own (operation-less) span runs at most once per its `per`. */
export const WORKFLOW_STAGE_DEFS = {
  // The host's per-run setup, once per host invocation (`brainRunHost.runTurn`).
  surface: { per: 'invocation' },
  // Restore the state and bind policy: once per `prepareAgent`, i.e. once per host invocation (a host that resumes
  // re-enters the run; `openRun` prepares once and continues the live state). The collector counts every tick an invocation.
  start: { per: 'invocation' },
  // The route is decided at admission; a resume never scores a second time.
  route: { per: 'run' },
  work: { per: 'run' },
  opening: { per: 'run' },
  compose: { per: 'invocation' },
  // One kernel loop per tick (every tick is counted an invocation): one per step on a durable store, one for the whole run on a store
  // that keeps nothing. A tick need NOT advance the step: a parked approval and a resumable-error
  // retry end the loop before `step++` (agent-loop), so a per-step scope would report an ordinary retry as an error.
  kernel: { per: 'invocation' },
  dispatch: { per: 'call' },
  spawn: { per: 'call' },
  // The finish checks (the open-work ledger, the gate, and the `signoff_check` / `live_children` operations) run once per finish
  // attempt, at most one a step; the top-level `finish` span is the gate alone.
  ledger: { per: 'step' },
  finish: { per: 'step' },
  // A yielded or paused tick's settle is never collected (`spanCollector`), on any host. The delivered evidence is computed INSIDE
  // the terminal settle (`runSettle`), so the delivered trace holds the operations that settle closed before it (its store_save, the
  // memory write-back) and `grade`, but never the terminal `settle` stage span itself nor the `outcome` span (the row's delivery),
  // which close after it. Every host and the bench read that ONE delivered trace; none rebuilds it from persisted spans.
  settle: { per: 'run' },
  grade: { per: 'run' },
  outcome: { per: 'run' },
} as const satisfies Record<string, StageDef>;
export type WorkflowStage = keyof typeof WORKFLOW_STAGE_DEFS;

export const WORKFLOW_OPERATION_DEFS = {
  // One request per kernel turn. A cascade failover or a coder re-ask inside the same turn is counted (`RunTally.retriedRequests`)
  // into the turn scope (`turnScopeCount`), so an ordinary recovery is not an error; a request nothing counted still is.
  model_request: { stage: 'kernel', per: 'turn', model: true },
  // The ONE forced closing turn of a run that ended without an answer: after the loop, inside its `kernel` span.
  model_synthesis: { stage: 'kernel', per: 'run', model: true },
  // What a kernel turn does before its request (`kernelHooks` `beforeTurn`), each once per turn: the turn's tool selection (the forced
  // ladder, the surface's menu, the tools policy), the compaction hook (with its apply and its event), and the model decision plus the
  // turn's tail. The turn is counted when its preparation begins (`tallyTurnAsked`), so a turn contained before its request still holds them.
  tool_selection: { stage: 'kernel', per: 'turn' },
  turn_compaction: { stage: 'kernel', per: 'turn' },
  turn_decision: { stage: 'kernel', per: 'turn' },
  context_pack: { stage: 'opening', per: 'run' },
  governance_check: { stage: 'dispatch', per: 'call' },
  guard_check: { stage: 'dispatch', per: 'call' },
  platform_preflight: { stage: 'dispatch', per: 'call' },
  approval_wait: { stage: 'dispatch', per: 'call' },
  human_wait: { stage: 'dispatch', per: 'call' },
  // The terminal settle's save (a non-terminal tick's checkpoint save is never collected, like the rest of its settle).
  store_save: { stage: 'settle', per: 'run' },
  // The run-end write-back: terminal settles only.
  memory_consolidate: { stage: 'settle', per: 'run' },
  memory_commit: { stage: 'settle', per: 'run' },
  // The host's own settle runs once per host invocation (a durable host settles each tick it ran). It closes after the run returned,
  // so a delivered trace never holds one (between ticks the collector drops it); a handed-in trace may.
  host_settle: { stage: 'settle', per: 'invocation' },
  // The surface's close-out runs once per finish attempt.
  close_out: { stage: 'finish', per: 'step' },
  // A verified edit reply's whole finish decision (`kernelHooks` `beforeTurn`), at most once a step; the close-out it reaches through
  // the gate is its own `close_out` span, so the decision is never counted as a second close-out.
  verified_reply: { stage: 'finish', per: 'step' },
  // The finish checks that are NOT the gate (`workflowHooks`): the reviewer sign-off verdict (`signoffSettleBlock`) and the delegated
  // children's live work (`liveChildren`). Each runs once per finish attempt, so a clean answered step holds one top-level `finish`.
  signoff_check: { stage: 'finish', per: 'step' },
  live_children: { stage: 'finish', per: 'step' },
  code_health: { stage: 'finish', per: 'step' },
  // The host's per-run setup, before the run opens (`brainRunHost.runTurn`): each step is timed so the path shows where a slow start went.
  host_policy_gates: { stage: 'surface', per: 'invocation' },
  host_directives: { stage: 'surface', per: 'invocation' },
  host_grounding: { stage: 'surface', per: 'invocation' },
  host_identity_bind: { stage: 'surface', per: 'invocation' },
  host_tool_catalog: { stage: 'surface', per: 'invocation' },
  host_model_setup: { stage: 'surface', per: 'invocation' },
  // The gated start's journal + change-set capture (`brainRunHostPorts.gated`).
  host_journal: { stage: 'start', per: 'invocation' },
  host_change_set: { stage: 'start', per: 'invocation' },
  // A run answered WITHOUT the kernel says so: the outcome span's operation names who answered.
  answered_prefetch: { stage: 'outcome', per: 'run' },
  answered_memory: { stage: 'outcome', per: 'run' },
  answered_context_pack: { stage: 'outcome', per: 'run' },
  // A local ACP agent's turn (`engineRun`/`localAgentWebviewRun`): the same stages, one executor, one turn per run.
  acp_resolve: { stage: 'surface', per: 'invocation' },
  acp_turn: { stage: 'work', per: 'run' },
  acp_save_reply: { stage: 'settle', per: 'run' },
  acp_outcome: { stage: 'outcome', per: 'run' },
  // The person's Stop: from the press until the run AND every sub-agent of its tree have settled (`failed` ⇒ something kept going).
  user_stop: { stage: 'finish', per: 'run' },
} as const satisfies Record<string, OperationDef>;
export type WorkflowOperation = keyof typeof WORKFLOW_OPERATION_DEFS;

/** The stages in pipeline order (derived). */
export const WORKFLOW_STAGES = Object.keys(WORKFLOW_STAGE_DEFS) as readonly WorkflowStage[];

/** Each operation's stage (derived). */
export const WORKFLOW_OPERATIONS = Object.fromEntries(
  Object.entries(WORKFLOW_OPERATION_DEFS).map(([operation, def]) => [operation, def.stage]),
) as { readonly [K in WorkflowOperation]: (typeof WORKFLOW_OPERATION_DEFS)[K]['stage'] };

/** Whether a span of this stage/operation is model-request time (registry data). */
export function isModelSpan(operation: string | undefined): boolean {
  if (operation === undefined || !Object.hasOwn(WORKFLOW_OPERATION_DEFS, operation)) return false;
  const def: OperationDef = WORKFLOW_OPERATION_DEFS[operation as WorkflowOperation];
  return def.model === true;
}

/** The scope of a span's key, when the registry declares it. */
export function operationScopeOf(stage: string, operation?: string): OperationScope | undefined {
  if (operation !== undefined) {
    if (!Object.hasOwn(WORKFLOW_OPERATION_DEFS, operation)) return undefined;
    const def: OperationDef = WORKFLOW_OPERATION_DEFS[operation as WorkflowOperation];
    return def.stage === stage ? def.per : undefined;
  }
  return Object.hasOwn(WORKFLOW_STAGE_DEFS, stage) ? WORKFLOW_STAGE_DEFS[stage as WorkflowStage].per : undefined;
}

let derivedScopes: OperationScopes | undefined;
/**
 * The efficiency rules' {@link OperationScopes}, derived from the registry: a stage's own span keyed by `stage`, an operation's by
 * `stage.op` (run-delta's `operationKey`). Built once; the registry is constant.
 */
export function workflowOperationScopes(): OperationScopes {
  if (derivedScopes) return derivedScopes;
  const scopes: Record<string, OperationScope> = {};
  for (const stage of WORKFLOW_STAGES) scopes[stage] = WORKFLOW_STAGE_DEFS[stage].per;
  for (const [operation, def] of Object.entries(WORKFLOW_OPERATION_DEFS)) scopes[`${def.stage}.${operation}`] = def.per;
  derivedScopes = Object.freeze(scopes);
  return derivedScopes;
}
