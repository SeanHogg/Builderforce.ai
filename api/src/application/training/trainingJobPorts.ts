/**
 * The training-job seams (docs/specs/own-model.md §4, Train): the `ide_training_jobs` record
 * the use cases in this folder read and write, and the repository port they depend on
 * (`infrastructure/training/trainingJobDbRepository.ts`). Types only — no behaviour lives here.
 */
import type { ArtifactFormat, TrainExecutorId, TrainMethod } from '@builderforce/model-artifact';

export type TrainingJobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export const TRAINING_JOB_STATUSES: readonly TrainingJobStatus[] = ['pending', 'running', 'completed', 'failed', 'cancelled'];

/** A job in one of these states is over: no further span is emitted and its job token is dead. */
export const TERMINAL_TRAINING_STATUSES: readonly TrainingJobStatus[] = ['completed', 'failed', 'cancelled'];

export function isTerminalTrainingStatus(status: string): boolean {
  return (TERMINAL_TRAINING_STATUSES as readonly string[]).includes(status);
}

/** One `ide_training_jobs` row, as the use cases see it. */
export interface TrainingJobRecord {
  id: string;
  projectId: number;
  datasetId: string | null;
  /** The base the job starts from: an Evermind model id, or for the notebook `<hf repo>[@<revision>]`. */
  baseModel: string;
  loraRank: number;
  epochs: number;
  batchSize: number;
  learningRate: number;
  status: string;
  method: TrainMethod;
  executor: TrainExecutorId;
  baseArtifactId: string | null;
  /**
   * The PRIMARY output format the job was created to write (1424). `null` on a job created before
   * the column existed: readers fall back to the registry default (`jobOutputFormat`).
   */
  outputFormat: ArtifactFormat | null;
  outputArtifactId: string | null;
  /** The Own Model journey trace (§4a), copied from the dataset. */
  traceId: string | null;
  errorMessage: string | null;
}

export type NewTrainingJobRecord = Omit<TrainingJobRecord, 'status' | 'outputArtifactId' | 'errorMessage'>;

export interface TrainingJobPatch {
  status?: string;
  currentEpoch?: number;
  currentLoss?: number;
  errorMessage?: string;
  outputArtifactId?: string;
  /**
   * DEPRECATED legacy column (1422): one adapter OBJECT key, written only by pre-artifact paths.
   * A stored artifact never writes it (an artifact is a prefix); read it only for old rows.
   */
  r2ArtifactKey?: string;
}

export interface TrainingJobRepository {
  insert(record: NewTrainingJobRecord): Promise<void>;
  /** Tenant-scoped through the job's project: another tenant's id reads as absent. */
  findForTenant(tenantId: number, id: string): Promise<TrainingJobRecord | null>;
  update(id: string, patch: TrainingJobPatch): Promise<void>;
  appendLog(jobId: string, message: string): Promise<void>;
}
