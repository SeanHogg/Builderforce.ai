/**
 * recordTrainingUpdate — a training run reports progress and its end (`PUT /api/ide/training/:id`,
 * from the browser trainer or a notebook's job token) — and the end of a run is the
 * `own_model.train` span (docs/specs/own-model.md §4a).
 *
 * When the status moves INTO a terminal state (completed / failed / cancelled) and the caller
 * sent the metrics it measured, ONE span is emitted on the job's journey trace:
 *
 *   - the job owns `method`, `executor`, `format` and `base` (the caller cannot restate them);
 *   - the caller owns what only it measured: device, steps, epochs, tokens, tokensPerSec,
 *     wallMs, peakMemoryBytes, finalLoss — keys it did not measure are absent and the span
 *     lists them in `missingMetrics`; unknown keys are dropped;
 *   - `cancelled` is the status's truth; a failure carries the run's error.
 *
 * A caller that posted its own train span to `/api/telemetry/spans` (the notebook) sends no
 * `metrics`, so the run is never recorded twice. A repeated terminal PUT emits nothing.
 */
import { ownModelStage, startStage, type MetricValue } from '@builderforce/model-artifact';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from '../modelArtifacts/ownModelSpanSink';
import { isTerminalTrainingStatus, type TrainingJobPatch, type TrainingJobRecord, type TrainingJobRepository } from './trainingJobPorts';
import { jobOutputFormat } from './trainingJobTarget';

export interface RecordTrainingUpdateDeps {
  jobs: Pick<TrainingJobRepository, 'findForTenant' | 'update'>;
  spans?: OwnModelSpanSink;
  clock?: () => number;
}

export interface RecordTrainingUpdateInput {
  tenantId: number;
  jobId: string;
  patch: Pick<TrainingJobPatch, 'status' | 'currentEpoch' | 'currentLoss' | 'errorMessage'>;
  /** What the run measured; present on the terminal update of a run that measured itself. */
  metrics?: Record<string, MetricValue> | null;
}

export type RecordTrainingUpdateResult =
  | { ok: true; spanEmitted: boolean }
  | { ok: false; code: 'job_not_found' };

/** The train-span keys only the job knows; a caller's value for them is ignored. */
const JOB_OWNED_KEYS = new Set(['method', 'executor', 'format', 'base', 'cancelled']);

/** The span attributes: the job's own keys, then the caller's measured ones (registry keys only). */
export function trainSpanMetrics(job: TrainingJobRecord, status: string, measured: Record<string, MetricValue>): Record<string, MetricValue> {
  const out: Record<string, MetricValue> = {
    method: job.method,
    executor: job.executor,
    format: jobOutputFormat(job),
    base: job.baseArtifactId ?? job.baseModel,
    cancelled: status === 'cancelled',
  };
  for (const key of ownModelStage('train').requiredMetrics) {
    if (JOB_OWNED_KEYS.has(key)) continue;
    const value = measured[key];
    if ((typeof value === 'number' && Number.isFinite(value)) || typeof value === 'string' || typeof value === 'boolean') out[key] = value;
  }
  return out;
}

export async function recordTrainingUpdate(deps: RecordTrainingUpdateDeps, input: RecordTrainingUpdateInput): Promise<RecordTrainingUpdateResult> {
  const job = await deps.jobs.findForTenant(input.tenantId, input.jobId);
  if (!job) return { ok: false, code: 'job_not_found' };
  await deps.jobs.update(job.id, input.patch);

  const status = input.patch.status;
  const endsNow = !!status && isTerminalTrainingStatus(status) && !isTerminalTrainingStatus(job.status);
  if (!endsNow || !input.metrics) return { ok: true, spanEmitted: false };

  // The run's measured wall time is the span's duration: the timer starts that long before now.
  const clock = deps.clock ?? wallClock;
  const finishedAt = clock();
  const wallMs = typeof input.metrics.wallMs === 'number' && input.metrics.wallMs > 0 ? input.metrics.wallMs : 0;
  let reads = 0;
  const runClock = () => (reads++ === 0 ? finishedAt - wallMs : finishedAt);
  const timer = startStage('train', job.traceId || newOwnModelTraceId(), runClock);
  const error = status === 'failed' ? (input.patch.errorMessage?.trim() || job.errorMessage || 'training failed') : undefined;
  await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(trainSpanMetrics(job, status!, input.metrics), error, { taskId: job.id }));
  return { ok: true, spanEmitted: true };
}
