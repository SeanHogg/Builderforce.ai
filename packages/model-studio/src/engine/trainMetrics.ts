/**
 * The `own_model.train` metrics a browser run reports on its terminal job update
 * (docs/specs/own-model.md §4a). The server fills method/executor/format/base from the job
 * and lists any required key that is missing — so only what was MEASURED is sent.
 */

import type { MetricValue } from '@builderforce/model-artifact';
import type { TrainingDevice, TrainRunMetrics } from './protocol';

export type JobMetrics = Record<string, MetricValue>;

/** The device label a span carries: the WebGPU adapter description, or `cpu`. */
export function deviceLabel(device: TrainingDevice, detail: string): string {
  return device === 'webgpu' && detail ? detail : 'cpu';
}

/**
 * The PUT body's `metrics`: the worker's measurements, the device the run acquired, and
 * whether it was cancelled. Absent measurements stay absent.
 */
export function jobMetrics(measured: TrainRunMetrics | undefined, device: string | undefined, cancelled: boolean): JobMetrics {
  const out: JobMetrics = { cancelled };
  if (device) out.device = device;
  if (!measured) return out;
  out.steps = measured.steps;
  out.epochs = measured.epochs;
  out.tokens = measured.tokens;
  out.tokensPerSec = measured.tokensPerSec;
  out.wallMs = measured.wallMs;
  if (measured.peakMemoryBytes !== undefined) out.peakMemoryBytes = measured.peakMemoryBytes;
  if (measured.finalLoss !== undefined) out.finalLoss = measured.finalLoss;
  return out;
}
