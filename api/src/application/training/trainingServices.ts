/**
 * Binds the training-job ports to their infrastructure for one request — the ONE place the
 * training routes (`ideTrainingRoutes`), the job-token gate and the notebook-facing artifact
 * upload get them from, so every door is wired identically.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { TrainingJobDbRepository } from '../../infrastructure/training/trainingJobDbRepository';
import { ArtifactDbRepository } from '../../infrastructure/modelArtifacts/artifactDbRepository';
import { IdeDatasetDbRepository } from '../../infrastructure/dataset/ideDatasetDbRepository';
import { OwnModelSpanDbSink } from '../../infrastructure/modelArtifacts/ownModelSpanDbSink';
import { evaluateTrainingDataset } from '../finetune/trainingDatasetGate';
import { modelArtifactServices } from '../modelArtifacts/modelArtifactServices';
import { datasetSplitDeps } from '../dataset/datasetServices';
import type { CreateTrainingJobDeps } from './createTrainingJob';
import type { RecordTrainingUpdateDeps } from './recordTrainingUpdate';
import type { StoreJobArtifactDeps } from './storeJobArtifact';
import type { TrainJobScopePorts } from './trainJobToken';
import type { ReadJobDatasetDeps } from './readJobDataset';
import type { TrainingJobRepository } from './trainingJobPorts';

/** The job repository for one request. */
export function trainingJobs(db: Db): TrainingJobRepository {
  return new TrainingJobDbRepository(db);
}

/** The job's dataset reader for the executor that runs it; null when R2 is not configured. */
export function readJobDatasetDeps(env: Env, db: Db): ReadJobDatasetDeps | null {
  const datasets = datasetSplitDeps(env, db);
  return datasets ? { jobs: new TrainingJobDbRepository(db), datasets } : null;
}

export function createTrainingJobDeps(db: Db): CreateTrainingJobDeps {
  return {
    jobs: new TrainingJobDbRepository(db),
    artifacts: new ArtifactDbRepository(db),
    datasets: new IdeDatasetDbRepository(db),
    gate: (datasetId) => evaluateTrainingDataset(db as never, datasetId),
  };
}

export function recordTrainingUpdateDeps(db: Db): RecordTrainingUpdateDeps {
  return { jobs: new TrainingJobDbRepository(db), spans: new OwnModelSpanDbSink(db) };
}

/** null when R2 is not configured (the routes answer 503). */
export function storeJobArtifactDeps(env: Env, db: Db): StoreJobArtifactDeps | null {
  const services = modelArtifactServices(env, db);
  const datasets = datasetSplitDeps(env, db);
  if (!services || !datasets) return null;
  return { jobs: new TrainingJobDbRepository(db), store: services.store, datasets };
}

/** What the job-token scope check reads (`trainJobTokenAuthorizer`). */
export function trainJobScopePorts(db: Db): TrainJobScopePorts {
  return { jobs: new TrainingJobDbRepository(db), artifacts: new ArtifactDbRepository(db) };
}
