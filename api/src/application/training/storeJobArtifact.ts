/**
 * storeJobArtifact — a training job's output enters storage through the ONE artifact path,
 * `storeArtifact` (docs/specs/own-model.md §4, Artifact upload). Both doors come here:
 * `POST /api/ide/training/:id/artifact` (the browser trainer) and `POST /api/models/artifacts`
 * with a notebook's job token, so a job's artifact is never written any other way.
 *
 *   - the format defaults to the job's primary output (the `output_format` it recorded at
 *     creation; the registry's executor × method default for an older row); a notebook's exports
 *     (GGUF / ONNX / the PEFT adapter) are allowed when that output converts or merges into them,
 *     and refused otherwise;
 *   - base and provenance come from the JOB, never from the caller: base = the job's base
 *     artifact or its pinned HF repo, provenance = { jobId, datasetId, datasetDigest } (the
 *     digest from the dataset's manifest), trace = the job's journey trace;
 *   - the primary output becomes the job's `output_artifact_id`, so `/training/:id/evaluate`
 *     scores it.
 */
import type { ArtifactBase, ArtifactFormat, ArtifactProvenance } from '@builderforce/model-artifact';
import type { DatasetSplitDeps } from '../dataset/datasetSplit';
import { datasetManifestKey, parseDatasetManifest } from '../dataset/datasetLayout';
import { storeArtifact, type StoreArtifactDeps, type StoreArtifactResult } from '../modelArtifacts/storeArtifact';
import type { ArtifactUploadFile } from '../modelArtifacts/validateArtifactFiles';
import type { ArtifactRecord } from '../modelArtifacts/artifactRepository';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { TrainingJobRecord, TrainingJobRepository } from './trainingJobPorts';
import { jobOutputFormat, parseHfBase, storableFormats } from './trainingJobTarget';

export interface StoreJobArtifactDeps {
  jobs: Pick<TrainingJobRepository, 'findForTenant' | 'update' | 'appendLog'>;
  store: StoreArtifactDeps;
  /** Where the job's dataset manifest (its digest) is read from. */
  datasets: DatasetSplitDeps;
}

export interface StoreJobArtifactInput {
  tenantId: number;
  jobId: string;
  files: readonly ArtifactUploadFile[];
  /** Default: the job's primary output format. */
  format?: ArtifactFormat | null;
  optimization?: boolean;
  createdBy?: string | null;
  architecture?: string | null;
  license?: string | null;
}

export type StoreJobArtifactResult =
  | { ok: true; artifact: ArtifactRecord; primary: boolean }
  | { ok: false; code: 'job_not_found'; reason: string }
  | { ok: false; code: 'format_not_produced'; reason: string }
  | Extract<StoreArtifactResult, { ok: false }>;

/** The base the job trained from, as the manifest records it. */
export function jobArtifactBase(job: TrainingJobRecord): ArtifactBase | null {
  if (job.baseArtifactId) return { artifactId: job.baseArtifactId, revision: '', fingerprint: '' };
  if (job.executor !== 'notebook') return null;
  const hf = parseHfBase(job.baseModel);
  return hf ? { hfRepo: hf.repo, revision: hf.revision, fingerprint: '' } : null;
}

/** The dataset JSONL digest from its manifest; null when the dataset or manifest is absent. */
async function datasetDigestOf(deps: DatasetSplitDeps, tenantId: number, datasetId: string | null): Promise<string | null> {
  if (!datasetId) return null;
  try {
    const dataset = await deps.datasets.findForTenant(tenantId, datasetId);
    if (!dataset?.r2Key) return null;
    return parseDatasetManifest(await deps.blobs.getText(datasetManifestKey(dataset.r2Key)))?.digest ?? null;
  } catch (err) {
    // Provenance without the digest still names the dataset; report and store on.
    reportCaughtError(err, { source: 'training.storeJobArtifact', operation: 'datasetDigest', context: { datasetId }, level: 'warning' });
    return null;
  }
}

export async function storeJobArtifact(deps: StoreJobArtifactDeps, input: StoreJobArtifactInput): Promise<StoreJobArtifactResult> {
  const resolved = await resolveJobArtifact(deps, {
    tenantId: input.tenantId, jobId: input.jobId, format: input.format ?? null, optimization: input.optimization === true,
  });
  if (!resolved.ok) return resolved;
  const { target } = resolved;

  const result = await storeArtifact(deps.store, {
    tenantId: input.tenantId,
    format: target.format,
    files: input.files,
    createdBy: input.createdBy ?? null,
    architecture: input.architecture ?? null,
    base: target.base,
    license: input.license ?? null,
    provenance: target.provenance,
    traceId: target.traceId,
  });
  if (!result.ok) return result;
  await recordJobArtifact(deps, target, result.artifact);
  return { ok: true, artifact: result.artifact, primary: target.primary };
}

/** What a job's artifact is stored AS — every value from the job, none from the caller. */
export interface JobArtifactTarget {
  jobId: string;
  format: ArtifactFormat;
  /** The job's primary output (it becomes `output_artifact_id`), not an export. */
  primary: boolean;
  base: ArtifactBase | null;
  provenance: ArtifactProvenance;
  traceId: string | null;
}

export type ResolveJobArtifactResult =
  | { ok: true; target: JobArtifactTarget }
  | { ok: false; code: 'job_not_found' | 'format_not_produced'; reason: string };

/**
 * The job-side rules of an artifact upload: the job must be the tenant's, the format one its
 * recorded output reaches, and base / provenance / trace are the job's. Shared by the one-request
 * upload ({@link storeJobArtifact}) and the chunked one (application/modelArtifacts/chunkedUpload),
 * so the job the token names decides everything on both.
 */
export async function resolveJobArtifact(
  deps: Pick<StoreJobArtifactDeps, 'jobs' | 'datasets'>,
  input: { tenantId: number; jobId: string; format: ArtifactFormat | null; optimization?: boolean },
): Promise<ResolveJobArtifactResult> {
  const job = await deps.jobs.findForTenant(input.tenantId, input.jobId);
  if (!job) return { ok: false, code: 'job_not_found', reason: 'Training job not found' };
  const primaryFormat = jobOutputFormat(job);
  const format = input.format ?? primaryFormat;
  if (!storableFormats(job.method, job.outputFormat).includes(format)) {
    return { ok: false, code: 'format_not_produced', reason: `a ${job.method} job does not produce a ${format} artifact` };
  }
  const datasetDigest = await datasetDigestOf(deps.datasets, input.tenantId, job.datasetId);
  return {
    ok: true,
    target: {
      jobId: job.id,
      format,
      primary: format === primaryFormat,
      base: jobArtifactBase(job),
      provenance: {
        jobId: job.id,
        ...(input.optimization && format === 'lora-adapter' ? { optimization: true as const } : {}),
        ...(job.datasetId ? { datasetId: job.datasetId } : {}),
        ...(datasetDigest ? { datasetDigest } : {}),
      },
      traceId: job.traceId,
    },
  };
}

/** After the artifact is stored: the primary output becomes the job's `output_artifact_id`. */
export async function recordJobArtifact(deps: Pick<StoreJobArtifactDeps, 'jobs'>, target: JobArtifactTarget, artifact: ArtifactRecord): Promise<void> {
  if (target.primary) {
    // Only `output_artifact_id`. The legacy `r2_artifact_key` names ONE adapter OBJECT key; an
    // artifact is a PREFIX, so writing it there would change the column's meaning for every old
    // reader. A new job leaves it null; it is read only for rows written before artifacts existed.
    await deps.jobs.update(target.jobId, { outputArtifactId: artifact.id });
  }
  await deps.jobs.appendLog(target.jobId, `${target.primary ? 'Model' : 'Export'} artifact stored: ${target.format} ${artifact.id}`);
}
