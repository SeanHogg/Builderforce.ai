/**
 * `@builderforce/model-studio` — the ONE Model Studio (docs/specs/own-model.md §5, UP-G006),
 * mounted by the web workspace and the VS Code webview (and so Synapse) under one
 * `<ModelStudioHostProvider host={...}>`.
 */
export { TENANT_MANIFEST_SIDECAR, type ArtifactManifest } from '@builderforce/model-artifact';
export {
  ModelStudioHostProvider,
  useStudioHost,
  useStudioT,
  studioErrorText,
  type HostDatasetSource,
  type ModelStudioHost,
  type SaveFolder,
  type SaveTarget,
  type SaveTargetOpening,
  type StudioFiles,
  type StudioFormat,
  type StudioSlots,
  type StudioTask,
  type StudioTranslate,
  type StudioTranslationValues,
} from './host/ModelStudioHost';
export type { StudioUiKit } from './host/uiKit';
export type {
  MambaMemoryEngine,
  MambaModelConfig,
  MambaModelTrainer,
  OnDeviceBenchmark,
  StudioEngines,
  StudioLocalEvalOutcome,
  StudioLocalEvalRefusal,
  StudioLocalEvalRequest,
  StudioLocalEvaluator,
  TrainingWorkerFactory,
} from './host/engines';
export type { ClientEvalPost, ClientEvalRecorded, ClientEvalTiming } from './client/artifactsApi';
export { createModelStudioClient, type ModelStudioClient } from './client';
export { MODEL_STUDIO_NAMESPACES } from './namespaces';
export { StudioError, STUDIO_ERROR_CODES, isStudioErrorCode, isRoleRequiredError, type StudioErrorCode } from './studioError';
export { ModelStudio, MODEL_STUDIO_TABS, isModelStudioTab, type ModelStudioTab } from './ModelStudio';
export { AITrainingPanel, type AITrainingPanelProps } from './components/training/AITrainingPanel';
export { FinetuneStudioPanel, type FinetuneStudioPanelProps } from './components/finetune/FinetuneStudioPanel';
export { BenchmarkPanel } from './components/finetune/BenchmarkPanel';
export { ModelExportPanel } from './components/finetune/ModelExportPanel';
export { BuildDatasetPanel } from './components/dataset/BuildDatasetPanel';
export { MyModelsList } from './components/models/MyModelsList';
export { PipelineTimeline } from './components/timeline/PipelineTimeline';
export { containerLimits, validateContainerRequest, type ContainerTrainingRequest, type ContainerResult, type ContainerReport, type ContainerMeasurements } from './engine/containerTypes';
export { ContainerPanel } from './components/optimization/ContainerPanel';
