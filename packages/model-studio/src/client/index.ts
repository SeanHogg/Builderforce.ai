/**
 * The typed Model Studio client: ONE object over an injected transport, composed from the
 * per-resource APIs. Every Studio component reads and writes through this (via `useStudioHost()`),
 * never through a host singleton.
 */
import { createArtifactsApi } from './artifactsApi';
import { createDatasetsApi } from './datasetsApi';
import { createProjectsApi } from './projectsApi';
import { createStudioModelsApi } from './studioModelsApi';
import { createTrainingApi } from './trainingApi';
import type { StudioClientDeps } from './transport';

export function createModelStudioClient(deps: StudioClientDeps) {
  return {
    ...createDatasetsApi(deps.transport),
    ...createTrainingApi(deps.transport),
    ...createStudioModelsApi(deps),
    ...createArtifactsApi(deps.transport),
    ...createProjectsApi(deps.transport),
  };
}

export type ModelStudioClient = ReturnType<typeof createModelStudioClient>;

export type { StudioClientDeps, StudioRequestInit, StudioTransport } from './transport';
/** The refusal the client's Developer writes throw (`refusingRole`), for a caller that imports only the client. */
export { isRoleRequiredError } from '../studioError';
export {
  KNOWN_DATASET_SOURCES,
  rowsBuildRequest,
  type BuildDatasetRequest,
  type BuiltDataset,
  type DatasetSourceInfo,
  type ImportDatasetRequest,
} from './datasetsApi';
export type { CreateTrainingJobInput, JobArtifactUpload, NotebookOutput, TrainingJobUpdate } from './trainingApi';
export {
  EVERMIND_EXPORT_FORMATS,
  type EvermindExportFormat,
  type ExportFormatOption,
  type PublishedBenchmarkResult,
  type PublishedEvermindModel,
  type PublishedEvermindResult,
  type PublishEvermindInput,
} from './studioModelsApi';
export { saveVerifiedArtifact, type ArtifactEvaluation, type ClientEvalPost, type ClientEvalRecorded, type ClientEvalTiming, type ModelArtifactView, type RegisterArtifactResult, type TelemetrySpanRow } from './artifactsApi';
