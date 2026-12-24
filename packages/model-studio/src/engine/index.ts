/**
 * `@builderforce/model-studio/engine` — the browser training engine (PRD 22 §3.2, PRD 31 §W9
 * phase 7): the worker protocol, the rung registry, the Studio's target projections, the
 * panel-side trainer client and the artifact packaging the web's training-service adapter
 * reuses. The worker itself is created by the host (`./worker-factory` on the web).
 */
export {
  BROWSER_TRAINING_LIMIT_MILLIONS,
  canTrainInBrowser,
  transferablesOf,
  type BrowserLoRAArtifact,
  type BrowserMergedArtifact,
  type BrowserTrainedArtifact,
  type EngineTrainingRequest,
  type LoRAConfig,
  type TokenizerSpec,
  type TrainingDataMode,
  type TrainingDevice,
  type TrainingParams,
  type TrainingProgress,
  type TrainingStep,
  type TrainingWorkerRequest,
  type TrainingWorkerResponse,
  type TrainRunMetrics,
} from './protocol';
export {
  BROWSER_RUNGS,
  DEFAULT_BROWSER_METHOD,
  browserRung,
  isBrowserTrainMethod,
  trainingTextsFromJsonl,
  type BrowserRung,
  type BrowserTrainMethod,
  type TrainingTexts,
} from './browserRungs';
export {
  TRAINABLE_METHODS,
  checkTarget,
  executorChoices,
  resolveExecutor,
  resolveFormat,
  type ExecutorChoice,
  type ExecutorContext,
  type ExecutorUnavailable,
  type TargetRefusal,
  type TrainableMethodEntry,
} from './trainTargets';
export { deviceLabel, jobMetrics, type JobMetrics } from './trainMetrics';
export {
  createBrowserLoRATrainer,
  type BrowserLoRATrainerClient,
  type BrowserLoRATrainerOptions,
  type BrowserLoRATraining,
} from './browserLoRATrainer';
export {
  LORA_TARGET_MODULE,
  assertPairedBase,
  exportLoRASafetensors,
  packageBrowserLoRAArtifact,
  packageBrowserMergedArtifact,
  type ArtifactInputs,
  type MergedArtifactInputs,
} from './loraArtifact';
