/**
 * `@builderforce/model-artifact` — the one vocabulary every Own Model stage shares
 * (docs/specs/own-model.md §2). Pure, no I/O; its one import is `@builderforce/code/hash`.
 */
export {
  ARTIFACT_FORMATS,
  ARTIFACT_FORMAT_IDS,
  CLIENT_EVAL_FORMATS,
  ENGINE_IDS,
  SERVER_EVAL_ENGINES,
  acceptsClientEval,
  artifactFormat,
  isArtifactFormat,
  reachableEngines,
  type ArtifactFormat,
  type ArtifactFormatEntry,
  type ArtifactSidecar,
  type EngineId,
  type ValidatorId,
} from './formats.js';
export {
  EXPERT_GGUF_ARCHITECTURES,
  LOADABLE_GGUF_ARCHITECTURES,
  LEGACY_GGUF_ARCHITECTURES,
  MODEL_ARCHITECTURE_UNSUPPORTED,
  isLoadableArchitecture,
  localEngineRefusal,
  type EngineArtifact,
} from './loadableArchitectures.js';
export {
  readGgufArchitecture,
  validateArtifactFile,
  validateMagic,
  validatorForPath,
  type ValidationContext,
  type ValidationResult,
} from './validators.js';
export { adapterConfigPeftType, readLoraSafetensors, type LoraSafetensorsContext, type LoraSafetensorsResult } from './lora.js';
export {
  validateArtifactFiles,
  validateArtifactFilesLazily,
  type ArtifactFileInput,
  type ArtifactFileRef,
  type ArtifactFilesResult,
  type ArtifactFilesSummary,
} from './artifactFiles.js';
export {
  ARTIFACT_DIGEST_PART_BYTES,
  ARTIFACT_HEADER_BYTES,
  compositePartDigest,
  fileDigestAlg,
  isSha256Hex,
  verifyArtifactFile,
  type Sha256,
} from './digest.js';
export { artifactDigest, artifactDigestInput } from './artifactDigest.js';
export {
  ARTIFACT_DIGEST_ALG_HEADER,
  ARTIFACT_SHA256_HEADER,
  ArtifactDigestError,
  createArtifactDigestVerifier,
  digestAlgSummary,
  expectedArtifactDigest,
  expectedDownloadDigest,
  expectedHubFileDigest,
  HF_LINKED_ETAG_HEADER,
  lfsSha256OfEtag,
  verifyArtifactStream,
  verifyingTransform,
  type DownloadDigestAlg,
  type DownloadDigestSource,
  type HubLfsDigest,
  type ArtifactDigestErrorCode,
  type ArtifactDigestVerifier,
  type DigestHeaders,
  type ExpectedArtifactDigest,
  type HashFactory,
  type IncrementalHash,
} from './digestStream.js';
export type {
  ArtifactBase,
  ArtifactDigestAlg,
  ArtifactFile,
  ArtifactManifest,
  ArtifactProvenance,
  EvalMetrics,
  EvalSource,
  EvalSummary,
} from './manifest.js';
export { downloadTraceOf, isTraceId, manifestWithTrace } from './manifest.js';
export { TENANT_MANIFEST_SIDECAR, hasLoneSurrogate, isSafeArtifactPath } from './artifactPath.js';
export { collidingPaths } from './artifactFileSet.js';
export { adapterBaseRef, artifactLoadIdentity, primaryArtifactFile } from './artifactLoadIdentity.js';
export { cancelBodyThenThrow, cleanUpThenThrow, reportCleanupFailure, type CancellableBody } from './cleanupThenThrow.js';
export { artifactBaseOf, type ArtifactBaseFields } from './artifactBase.js';
export {
  TRAIN_EXECUTORS,
  TRAIN_METHODS,
  pickExecutor,
  type ExecutorPick,
  type TrainExecutor,
  type TrainExecutorId,
  type TrainMethod,
  type TrainMethodEntry,
} from './training.js';
export {
  datasetRowContentKey,
  fnv1a32,
  parseCorpusJsonl,
  parseDatasetJsonl,
  splitOf,
  toCorpusJsonl,
  toDatasetJsonl,
  type CorpusRow,
  type DatasetRow,
  type JsonlParse,
  type Split,
} from './dataset.js';
export {
  EVALUATION_ARM_IDS,
  EVALUATION_DECISIONS,
  EVALUATION_MIN_ARM_ROWS,
  EVALUATION_MIN_ROUGEL_MARGIN,
  EVALUATION_RECORD_MAX_BYTES,
  EVALUATION_RECORD_VERSION,
  evaluationRecordProblems,
  isEvaluationRecord,
  recomputeEvaluationDecision,
  type EvaluationArmId,
  type EvaluationArmMetrics,
  type EvaluationDatasetIdentity,
  type EvaluationDecision,
  type EvaluationDecisionLimits,
  type EvaluationGeneration,
  type EvaluationHardware,
  type EvaluationRecord,
} from './evaluationRecord.js';
export {
  EVERMIND_VENDOR_PREFIX,
  OWN_MODEL_REF_PREFIXES,
  PROJECT_EVERMIND_PREFIX,
  TENANT_MODEL_PREFIX,
  formatModelRef,
  formatTenantModelRef,
  isOwnModelRef,
  isProjectEvermindRef,
  isTenantModelRef,
  parseModelRef,
  type ModelRef,
} from './modelRef.js';
export { isRoutableTenantModel, type RoutableTenantModel } from './routing.js';
export {
  MISSING_METRICS_ATTRIBUTE,
  OWN_MODEL_STAGES,
  mintTraceId,
  randomTraceId,
  withDownloadSpan,
  type DownloadSpanSink,
  ownModelStage,
  startStage,
  type DownloadSpanMetrics,
  type MetricValue,
  type OwnModelSpan,
  type OwnModelSpanExtras,
  type OwnModelStage,
  type OwnModelStageEntry,
  type StageTimer,
} from './telemetry.js';
export { beatsBothControls, optimizationVerdict, type OptimizationComparison, type OptimizationMeasurements, type OptimizationVerdict } from './optimization.js';
export { evalTokens, exactMatch, lcsLength, rougeL, percentile, meanOf, round4 } from './evalMetrics.js';
