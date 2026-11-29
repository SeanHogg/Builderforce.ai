/**
 * The execution layer's public surface — what the root entry re-exports
 * (`onDeviceExports.ts`): the KV prefix cache and its decorator over a `PageEngine`, the
 * adaptive CPU/GPU controller, and the suggestion-only online learner with its tuning.
 */
export { withPrefixCache, withPrefixCaches } from './kvcache/backendCache';
export type { PrefixCacheOptions } from './kvcache/backendCache';
export { createPrefixStore, DEFAULT_PREFIX_STORE_BYTES } from './kvcache/prefixStore';
export type { PrefixStore, PrefixLookup } from './kvcache/prefixStore';
export { createKvCacheRuntime } from './kvcache/runtime';
export {
  encodeCompatibilityKey,
  parseCompatibilityKey,
  compatibilityEquals,
  exactPrefixLength,
} from './kvcache/compatibility';
export { planQuantization, defaultQualityScorer, DEFAULT_QUALITY_TOLERANCE } from './kvcache/quant';
export type {
  AdvancedCapabilities,
  CompatibilityKey,
  CompatibilityParts,
  KvCacheRuntime,
  KvCacheRuntimeOptions,
  KvCacheStats,
  KvGenerateRequest,
  KvGenerateResult,
  KvQuantization,
  KvState,
  KvStatePort,
  OptimizationFlag,
  QualityScorer,
  QuantPlan,
} from './kvcache/types';
export { createAdaptiveController, probeHardware } from './adaptive/controller';
export type { AdaptiveController, ControllerModel, ControllerRequest, ExecutionMeasurement } from './adaptive/controller';
export { planExecution } from './adaptive/planner';
export { createControllerTuning, configPatchFromDeltas, deviceStrategyOf, DEVICE_STRATEGIES } from './adaptive/tuning';
export type { ControllerTuning, ControllerTuningOptions } from './adaptive/tuning';
export type {
  ControllerConfig,
  ExecutionDecision,
  ExecutionGraph,
  ExecutionOutcome,
  ExecutionPlan,
  ExecutionStrategy,
  ExecutorLike,
  HardwareProfile,
  LayerNode,
  WorkloadProfile,
} from './adaptive/types';
export { createLearner, fingerprintWorkload, observationFromExecution } from './learning';
export { emptyStat, observeStat, ucb1, variance } from './learning';
export type {
  RunningStat,
  ConfigDeltaField,
  HistoryEntry,
  Learner,
  LearnerConfig,
  LearningStats,
  ObserveResult,
  OutcomeObservation,
  Recommendation,
  SafeStrategy,
  WorkloadFingerprintInput,
} from './learning';
