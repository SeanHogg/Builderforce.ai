/**
 * The execution layer's public surface — what the root entry re-exports
 * (`onDeviceExports.ts`): the KV-cache planning runtime (prefix-KV reuse itself is the bfi
 * engine's, in Rust), the adaptive CPU/GPU controller, and the suggestion-only online learner with its tuning.
 */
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
