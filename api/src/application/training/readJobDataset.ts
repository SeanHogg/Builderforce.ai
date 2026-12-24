/**
 * readJobDataset — the dataset a training job trains on, for the executor that runs it
 * (`GET /api/ide/training/:id/dataset`, the notebook's job token).
 *
 * With `split`, ONE side of the deterministic split is returned (`readDatasetSplit`, the same
 * seed and ratio every host uses), so a notebook never reimplements `splitOf` and never trains
 * on a held-out row. Without it, the whole JSONL as stored.
 */
import { toCorpusJsonl, toDatasetJsonl, type Split } from '@builderforce/model-artifact';
import { readDatasetSplit, type DatasetSplitDeps } from '../dataset/datasetSplit';
import type { TrainingJobRepository } from './trainingJobPorts';

export interface ReadJobDatasetDeps {
  jobs: Pick<TrainingJobRepository, 'findForTenant'>;
  datasets: DatasetSplitDeps;
}

export type ReadJobDatasetResult =
  | { ok: true; jsonl: string; datasetId: string }
  | { ok: false; code: 'job_not_found' | 'no_dataset' | 'dataset_not_found' | 'dataset_not_ready' };

export async function readJobDataset(deps: ReadJobDatasetDeps, tenantId: number, jobId: string, split?: Split): Promise<ReadJobDatasetResult> {
  const job = await deps.jobs.findForTenant(tenantId, jobId);
  if (!job) return { ok: false, code: 'job_not_found' };
  if (!job.datasetId) return { ok: false, code: 'no_dataset' };
  if (split) {
    const read = await readDatasetSplit(deps.datasets, tenantId, job.datasetId, split);
    if (!read.ok) return { ok: false, code: read.code === 'dataset_not_found' ? 'dataset_not_found' : 'dataset_not_ready' };
    const jsonl = read.shape === 'corpus' ? toCorpusJsonl(read.corpus) : toDatasetJsonl(read.rows);
    return { ok: true, jsonl, datasetId: job.datasetId };
  }
  const dataset = await deps.datasets.datasets.findForTenant(tenantId, job.datasetId);
  if (!dataset) return { ok: false, code: 'dataset_not_found' };
  if (dataset.status !== 'ready' || !dataset.r2Key) return { ok: false, code: 'dataset_not_ready' };
  const jsonl = await deps.datasets.blobs.getText(dataset.r2Key);
  return jsonl === null ? { ok: false, code: 'dataset_not_ready' } : { ok: true, jsonl, datasetId: job.datasetId };
}
