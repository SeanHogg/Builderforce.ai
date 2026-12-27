import type { Dataset, TrainingJob } from '../types';
import type { OptimizationReport } from '../engine/optimization';

export const dataset: Dataset = {
  id: 'corpus', project_id: 7, status: 'ready', example_count: 12, name: 'Reviewed cases',
  r2_key: 'data', capability_prompt: '', created_at: '', updated_at: '',
};
export const revision = 'e'.repeat(40);
export const baseRepo = 'org/causal-model';
export const job: TrainingJob = {
  id: 'run', dataset_id: dataset.id, project_id: dataset.project_id, trace_id: 'trace',
  method: 'lora', executor: 'notebook', base_model: baseRepo + '@' + revision,
  lora_rank: 8, batch_size: 4, learning_rate: 0.0002, epochs: 3, current_epoch: 3,
  status: 'completed', created_at: '', updated_at: '',
};
export const report: OptimizationReport = {
  version: 1, jobId: job.id, datasetId: dataset.id, baseRepo, baseRevision: revision,
  device: 'cpu', memoryKind: 'rss', trainRows: 10, evalRows: 2,
  baseline: { loadMs: 500, peakBytes: 104857600, latencyMs: 300, tokensPerSec: 11, rougeL: 0.5 },
  candidate: { loadMs: 450, peakBytes: 104857600, latencyMs: 290, tokensPerSec: 12, rougeL: 0.6 },
};
