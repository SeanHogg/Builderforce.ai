/**
 * createTrainingJob — the ONE way a training job is queued (docs/specs/own-model.md §4, Train).
 * `POST /api/ide/training` only parses and calls this.
 *
 *   1. the method × target format pair must have an ENABLED executor (`pickExecutor`); a
 *      requested executor must itself run that pair and be enabled — a typed refusal names why
 *      (bfi-local is in the registry but disabled until `bfi train` exists);
 *   2. the base must fit the executor: a registered base artifact must be the tenant's, an
 *      in-browser run starts from an Evermind base, and a notebook run needs a Hugging Face repo
 *      (the base artifact's own, or the request's `baseModel`);
 *   3. THE GOVERNANCE GATE runs before the job row exists rather than before the run starts: a
 *      queued job is already a decision somebody has to reverse, and a refusal recorded as a
 *      failed run reads as an outage instead of a policy answer;
 *   4. the job records method, executor, base and its requested output format (`output_format`), and copies the dataset's journey trace id
 *      (§4a) — so the train, artifact and eval spans of this job join the dataset's trace.
 */
import {
  TRAIN_EXECUTORS,
  isArtifactFormat,
  pickExecutor,
  type ArtifactFormat,
  type TrainExecutor,
  type TrainExecutorId,
  type TrainMethod,
} from '@builderforce/model-artifact';
import type { ArtifactRepository } from '../modelArtifacts/artifactRepository';
import type { DatasetRepository } from '../dataset/datasetPorts';
import type { TrainingGateVerdict } from '../finetune/trainingDatasetGate';
import { newOwnModelTraceId } from '../modelArtifacts/ownModelSpanSink';
import type { TrainingJobRepository } from './trainingJobPorts';
import { defaultFormatFor, formatHfBase, isHfRepo } from './trainingJobTarget';

export interface CreateTrainingJobDeps {
  jobs: Pick<TrainingJobRepository, 'insert' | 'appendLog'>;
  artifacts: Pick<ArtifactRepository, 'findById'>;
  datasets: Pick<DatasetRepository, 'findForTenant'>;
  /** The dataset-use governance gate (`evaluateTrainingDataset`). */
  gate: (datasetId: string) => Promise<TrainingGateVerdict>;
  newId?: () => string;
  newTraceId?: () => string;
  /** The executor registry; a parameter only so the refusal paths are testable. */
  executors?: readonly TrainExecutor[];
}

export interface CreateTrainingJobInput {
  tenantId: number;
  projectId: number;
  datasetId?: string | null;
  baseModel: string;
  baseRevision?: string | null;
  method?: TrainMethod;
  executor?: TrainExecutorId;
  /** The format the job writes; default: the executor's format for the method, else Evermind. */
  format?: ArtifactFormat;
  baseArtifactId?: string | null;
  loraRank?: number;
  epochs?: number;
  batchSize?: number;
  learningRate?: number;
}

export type CreateTrainingJobRefusal =
  | 'unknown-format'
  | 'method-cannot-produce-format'
  | 'no-executor'
  | 'executor-disabled'
  | 'executor-unsupported'
  | 'base_not_found'
  | 'base_format_mismatch'
  | 'base_hf_repo_required';

export type CreateTrainingJobResult =
  | { ok: true; jobId: string; executor: TrainExecutorId; format: ArtifactFormat; traceId: string }
  | { ok: false; code: CreateTrainingJobRefusal; reason: string }
  | { ok: false; code: 'dataset_not_found'; reason: string }
  | { ok: false; code: 'dataset_use_not_permitted'; reason: string; verdict: TrainingGateVerdict };

const REFUSAL_TEXT: Record<CreateTrainingJobRefusal, string> = {
  'unknown-format': 'that is not a known model format',
  'method-cannot-produce-format': 'this training method cannot produce that model format',
  'no-executor': 'no executor can train this method into that format',
  'executor-disabled': 'the executor for this method and format is not available on this release',
  'executor-unsupported': 'the requested executor does not run this method and format',
  base_not_found: 'the base artifact was not found',
  base_format_mismatch: 'the base artifact cannot be trained by this executor',
  base_hf_repo_required: 'a notebook job needs a Hugging Face base repository (owner/name)',
};

const refuse = (code: CreateTrainingJobRefusal): CreateTrainingJobResult => ({ ok: false, code, reason: REFUSAL_TEXT[code] });

/** The executor that runs the pair: the requested one when it can, else the registry's pick. */
function resolveExecutor(
  format: ArtifactFormat,
  method: TrainMethod,
  requested: TrainExecutorId | undefined,
  executors: readonly TrainExecutor[],
): { ok: true; executor: TrainExecutor } | { ok: false; code: CreateTrainingJobRefusal } {
  const pick = pickExecutor(format, method, executors);
  if (!pick.ok) return { ok: false, code: pick.reason };
  if (!requested || requested === pick.executor.id) return { ok: true, executor: pick.executor };
  const entry = executors.find((e) => e.id === requested);
  if (!entry || !entry.supports.some((p) => p.format === format && p.method === method)) return { ok: false, code: 'executor-unsupported' };
  if (!entry.enabled) return { ok: false, code: 'executor-disabled' };
  return { ok: true, executor: entry };
}

export async function createTrainingJob(deps: CreateTrainingJobDeps, input: CreateTrainingJobInput): Promise<CreateTrainingJobResult> {
  const executors = deps.executors ?? TRAIN_EXECUTORS;
  const method: TrainMethod = input.method ?? 'lora';
  const format: ArtifactFormat = input.format ?? (input.executor ? defaultFormatFor(input.executor, method) : null) ?? 'evermind';
  // A typed caller cannot name an unknown format; an untyped one (a script, a stale client) can.
  if (!isArtifactFormat(format)) return refuse('unknown-format');

  const resolved = resolveExecutor(format, method, input.executor, executors);
  if (!resolved.ok) return refuse(resolved.code);
  const executor = resolved.executor.id;

  // The base: a tenant-owned artifact, an Evermind model id, or (notebook) a pinned HF repo.
  let baseModel = input.baseModel.trim();
  const baseArtifact = input.baseArtifactId ? await deps.artifacts.findById(input.tenantId, input.baseArtifactId) : null;
  if (input.baseArtifactId && !baseArtifact) return refuse('base_not_found');
  if (executor === 'notebook') {
    const repo = baseArtifact?.baseHfRepo ?? baseModel;
    if (!isHfRepo(repo)) return refuse('base_hf_repo_required');
    baseModel = formatHfBase(repo, input.baseRevision?.trim() || baseArtifact?.baseRevision || null);
  } else if (baseArtifact && baseArtifact.format !== format) {
    return refuse('base_format_mismatch');
  }

  let traceId: string | null = null;
  if (input.datasetId) {
    // Tenant-scoped first: another tenant's dataset id reads as absent, never as gated.
    const dataset = await deps.datasets.findForTenant(input.tenantId, input.datasetId);
    if (!dataset) return { ok: false, code: 'dataset_not_found', reason: 'Dataset not found' };
    const verdict = await deps.gate(input.datasetId);
    if (verdict.notFound) return { ok: false, code: 'dataset_not_found', reason: 'Dataset not found' };
    if (!verdict.allowed) return { ok: false, code: 'dataset_use_not_permitted', reason: verdict.reason ?? 'dataset use not permitted', verdict };
    traceId = dataset.traceId;
  }
  traceId = traceId || (deps.newTraceId ?? newOwnModelTraceId)();

  const id = (deps.newId ?? (() => crypto.randomUUID()))();
  await deps.jobs.insert({
    id,
    projectId: input.projectId,
    datasetId: input.datasetId ?? null,
    baseModel,
    loraRank: input.loraRank ?? 8,
    epochs: input.epochs ?? 3,
    batchSize: input.batchSize ?? 4,
    learningRate: input.learningRate ?? 0.0002,
    method,
    executor,
    baseArtifactId: baseArtifact?.id ?? null,
    // Recorded (1424) so the upload and the notebook read the format this job was asked for,
    // not whatever the registry default is when the artifact arrives.
    outputFormat: format,
    traceId,
  });
  await deps.jobs.appendLog(id, `Training job created (${method} on ${executor}, writes ${format})`);
  return { ok: true, jobId: id, executor, format, traceId };
}
