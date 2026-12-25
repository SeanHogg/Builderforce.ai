/**
 * telemetry/computeSpan — how an on-device request's {@link ComputeUse} rides the turn's `kernel.model_request` span, and the
 * ONE summary every report reads it back with (the run diagnostics and the pipeline-bench cell report).
 *
 * The span carries numbers only (`WorkflowMetric.counters`): each MEASURED field under its `compute*` key, the device as
 * `computeOnGpu` (1 = GPU, 0 = CPU: a device, not a missing value), and nothing at all for a request with no compute use, so an
 * unmeasured request records no zeros. The adapter name is text and never rides a span. At most ten counters per span.
 *
 * {@link summarizeComputeUse} makes ONE pass over the spans and gives each field its p50 over the requests that measured it, or
 * `unmeasured` when none did (a replay cell, a gateway model): never 0. PURE.
 */
import { nearestRank } from '@builderforce/code/measure';
import { COMPUTE_NUMERIC_FIELDS, type ComputeNumericField, type ComputeUse } from '../computeUse.js';
import { isModelSpan } from './workflowRegistry.js';
import type { WorkflowMetric } from './workflowMetrics.js';

/** The span counter each numeric field rides under. */
export const COMPUTE_COUNTER_KEYS = {
  gpuBusyShare: 'computeGpuBusyShare',
  gpuBusyMs: 'computeGpuBusyMs',
  layersOffloaded: 'computeLayersOffloaded',
  layersTotal: 'computeLayersTotal',
  peakVramBytes: 'computePeakVramBytes',
  peakRamBytes: 'computePeakRamBytes',
  prefillTokensPerSec: 'computePrefillTokensPerSec',
  decodeTokensPerSec: 'computeDecodeTokensPerSec',
} as const satisfies Record<ComputeNumericField, string>;
/** The span counter the serving device rides under: 1 = GPU, 0 = CPU. */
export const COMPUTE_ON_GPU_COUNTER = 'computeOnGpu';

/** The span counters of one request's compute use; `undefined` when it measured nothing (the span then carries none). */
export function computeCounters(compute: ComputeUse | undefined): Record<string, number> | undefined {
  if (!compute) return undefined;
  const counters: Record<string, number> = {};
  let measured = false;
  if (compute.device !== null) {
    counters[COMPUTE_ON_GPU_COUNTER] = compute.device === 'gpu' ? 1 : 0;
    measured = true;
  }
  for (const field of COMPUTE_NUMERIC_FIELDS) {
    const value = compute[field];
    if (value === null) continue;
    counters[COMPUTE_COUNTER_KEYS[field]] = value;
    measured = true;
  }
  return measured ? counters : undefined;
}

/** One field's p50 over the requests that measured it, or `unmeasured` when none did. */
export type ComputeFieldSummary = { p50: number; samples: number } | 'unmeasured';

export interface ComputeUseSummary {
  /** Requests served on each device, or `unmeasured` when no request reported its device. */
  device: { gpu: number; cpu: number } | 'unmeasured';
  fields: Record<ComputeNumericField, ComputeFieldSummary>;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * The compute use of every CLOSED model-request span among `metrics` (one pass), each field's p50 over the spans that carry it.
 * A span with no compute counters (a gateway model, a replay) contributes nothing, so a cell of such spans is all `unmeasured`.
 */
export function summarizeComputeUse(metrics: Iterable<WorkflowMetric>): ComputeUseSummary {
  const samples = Object.fromEntries(COMPUTE_NUMERIC_FIELDS.map((f) => [f, [] as number[]])) as Record<ComputeNumericField, number[]>;
  let gpu = 0;
  let cpu = 0;
  for (const metric of metrics) {
    const counters = metric.counters;
    if (!counters || metric.status === 'running' || !isModelSpan(metric.operation)) continue;
    const onGpu = counters[COMPUTE_ON_GPU_COUNTER];
    if (onGpu === 1) gpu += 1;
    else if (onGpu === 0) cpu += 1;
    for (const field of COMPUTE_NUMERIC_FIELDS) {
      const value = counters[COMPUTE_COUNTER_KEYS[field]];
      if (finite(value)) samples[field].push(value);
    }
  }
  const fields = {} as Record<ComputeNumericField, ComputeFieldSummary>;
  for (const field of COMPUTE_NUMERIC_FIELDS) {
    const values = samples[field];
    fields[field] = values.length ? { p50: nearestRank(values.sort((a, b) => a - b), 50), samples: values.length } : 'unmeasured';
  }
  return { device: gpu + cpu > 0 ? { gpu, cpu } : 'unmeasured', fields };
}

/** Whether any request of a summary measured anything. */
export function computeMeasured(summary: ComputeUseSummary): boolean {
  return summary.device !== 'unmeasured' || COMPUTE_NUMERIC_FIELDS.some((f) => summary.fields[f] !== 'unmeasured');
}

/** One field as a report renders it: its p50, or `unmeasured` (never `0` for a field nothing measured). */
export function formatComputeField(field: ComputeFieldSummary): string {
  return field === 'unmeasured' ? 'unmeasured' : String(Math.round(field.p50 * 1000) / 1000);
}

/** The device line of a report: requests per device, or `unmeasured`. */
export function formatComputeDevice(device: ComputeUseSummary['device']): string {
  return device === 'unmeasured' ? 'unmeasured' : `gpu ${device.gpu} / cpu ${device.cpu}`;
}
