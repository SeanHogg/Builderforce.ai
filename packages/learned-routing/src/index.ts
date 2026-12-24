/**
 * `@builderforce/learned-routing` — Learned Model Routing (PRD 13), the half that
 * is NOT a Worker.
 *
 * Everything here is pure and dependency-free so the cloud router (Worker) and the
 * on-prem / IDE host (Node) can seed from the same learned ranking, label work with
 * the same action taxonomy, spell the same scope token, and write back through the
 * same payload contract — without either side importing the other's runtime.
 *
 * What lives here (and therefore lives in exactly ONE place):
 *   • `actionTypes`        — the closed action-type vocabulary + the kill switch
 *   • `modelQualityScore`  — outcome/rating blend + the rate-limit availability test
 *   • `rankModels`         — `rankModelsForAction`, the pure re-ranker
 *   • `exploration`        — Thompson draws + the capped cold-model slot (D3)
 *   • `recencyDecay`       — the ONE routing half-life and decayed running means (D3)
 *   • `roleModels`         — role → catalog model id from config (documented default)
 *   • `routingScope`       — `project:<id> | tenant:<id> | global` and its token
 *   • `runOutcomeContract` — the `POST /llm/v1/run-outcome` body + its parser
 *   • `rateLimitFailure`   — `isRateLimitFailure` / `isTenantBudgetFailure`: the ONE reading of "the
 *                            provider throttled this run" (vs a tenant spending its own allowance), and the
 *                            explicit `TENANT_BUDGET_CODES` list behind it
 *
 * What does NOT live here: anything that touches KV, a DB, an env binding or the
 * network. The routing-table blob, its reconcile and its cache stay in the api.
 * `parseRoleModelConfig` reads an env *bag* the caller already holds — no I/O.
 */

export {
  ACTION_TYPES,
  DEFAULT_ACTION_TYPE,
  actionTypeLabel,
  learnedRoutingEnabled,
  normalizeActionType,
  type ActionType,
} from './actionTypes.js';

export {
  RATE_LIMIT_DEMOTE_THRESHOLD,
  RATE_LIMIT_MIN_RUNS,
  blendedQualityScore,
  isChronicallyRateLimited,
  qualityEvidence,
  ratingScore,
  type ModelQualitySignals,
} from './modelQualityScore.js';

export { costForTieBreak, hasCostMean, rankWithCostTieBreak, type CostStat, type RankKeys } from './costEvidence.js';

export {
  DEFAULT_MIN_SAMPLES,
  rankModelsForAction,
  scopeHasSignal,
  type ActionModelRankStat,
  type RankModelsOptions,
} from './rankModels.js';

export {
  ROUTING_RANDOM_PORT, routingRandom,
  DEFAULT_COLD_EXPLORATION_SHARE,
  posteriorEvidence,
  sampleQuality,
  shouldExploreCold,
  type DecayedEvidence,
  type RandomSource,
  type RoutingExploration,
} from './exploration.js';

export {
  DECAYED_WINDOW_DAYS,
  ROUTING_HALF_LIFE_DAYS,
  decaySince,
  decayWeight,
  foldDecayedMean,
  type DecayedMean,
} from './recencyDecay.js';
export { decayWeightSql } from './recencyDecaySql.js';

export {
  ROLE_MODELS_ENV,
  ROLE_MODEL_DEFAULT_ENV,
  parseRoleModelConfig,
  resolveModelForRole,
  resolveReviewModel,
  type RoleModelConfig,
} from './roleModels.js';

export {
  OWN_TENANT_SCOPE_TOKEN,
  parseScopeToken,
  scopeToken,
  type RoutingScope,
} from './routingScope.js';

export {
  MODEL_ANALYTICS_PATH,
  RUN_OUTCOME_PATH,
  carriesRoutingSignal,
  foldsIntoRouting,
  parseRunOutcomeRequest,
  type NormalizedRunOutcome,
  type OutcomeSource,
  type RunOutcomeRequest,
  type TerminalStatus,
} from './runOutcomeContract.js';
export {
  ALL_ENTRY_POINTS,
  CLIENT_ENTRY_POINTS,
  MODEL_PREFLIGHT_MAX,
  parseRunOutcomeTelemetry,
  wireCost,
  type ClientEntryPoint,
  type EntryPoint,
  type RunOutcomeTelemetry,
  type RunVerifyResult,
} from './runOutcomeTelemetry.js';
export {
  MAX_EFFICIENCY_ENTRIES,
  MAX_RUN_OUTCOME_BODY_BYTES,
  MAX_TRACE_SPANS,
  compactSpanOf,
  compactSpansOf,
  isRecord,
  parseRunOutcomeEfficiency,
  parseRunOutcomeEvidence,
  parseRunOutcomeTrace,
  type CompactSpan,
  type RunOutcomeEfficiency,
  type RunOutcomeEfficiencyFinding,
  type RunOutcomeEfficiencyGap,
  type RunOutcomeEvidence,
  type RunOutcomeParams,
  type RunOutcomeTrace,
} from './runOutcomeTrace.js';
export { TENANT_BUDGET_CODES, isRateLimitFailure, isTenantBudgetFailure } from './rateLimitFailure.js';
