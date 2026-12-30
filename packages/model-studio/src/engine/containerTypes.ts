import type { DatasetRow } from '@builderforce/model-artifact';
import type { TrainRunMetrics } from './protocol';

/** Limits for the local CPU exercise. Check at the bridge and again inside the process. */
export const containerLimits = { train: 200, eval: 50, epochs: 8, rowChars: 1024, baseBytes: 8388608 } as const;

export interface ContainerTrainingRequest {
  train: DatasetRow[];
  eval: DatasetRow[];
  epochs?: number;
}

export interface ContainerMeasurements {
  loadMs: number;
  latencyMs: number;
  tokensPerSec: number;
  rougeL: number;
  /** Only a measured high-water mark, never a weight count or estimated working set. */
  peakBytes?: number;
}

export interface ContainerReport {
  version: 1;
  baseKind: 'seeded' | 'imported';
  device: 'cpu';
  seed: number | null;
  adapterSeed: number;
  rank: number;
  alpha: number;
  learningRate: number;
  trainRows: number;
  evalRows: number;
  baseline: ContainerMeasurements;
  retrieval: ContainerMeasurements;
  candidate: ContainerMeasurements;
  training: TrainRunMetrics;
  /** Highest whole-agent sample during this run. Includes other workers. Diagnostics only. */
  sampledPeakAgentBytes?: number;
  trainableParams: number;
  baseParams: number;
}

export interface ContainerResult {
  report: ContainerReport;
  /** Both packages contain their tokenizer. The adapter is standalone safetensors. */
  base: ArrayBuffer;
  model: ArrayBuffer;
  adapter: ArrayBuffer;
}

/** Only use for files inside the disposable worker. A subview must not expose adjacent VFS bytes. */
export function trainingFileBuffer(data: unknown): ArrayBuffer {
  if (!(data instanceof Uint8Array) || !data.byteLength) throw Error('Missing training file');
  return data.byteOffset === 0 && data.byteLength === data.buffer.byteLength && data.buffer instanceof ArrayBuffer
    ? data.buffer : Uint8Array.from(data).buffer;
}

export function containerQuestion(row: DatasetRow): string {
  return [row.instruction.trim(), row.input?.trim()].filter(Boolean).join('\n\n');
}

export function validateContainerRequest(request: ContainerTrainingRequest, base?: ArrayBuffer): void {
  const epochs = request?.epochs ?? 2;
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > containerLimits.epochs) throw Error('Invalid epoch count');
  if (base !== undefined && (!(base instanceof ArrayBuffer) || !base.byteLength || base.byteLength > containerLimits.baseBytes)) {
    throw Error('Invalid base package size');
  }
  const seen = new Set<string>();
  const groups = new Set<string>();
  for (const side of ['train', 'eval'] as const) {
    const rows = request?.[side];
    if (!Array.isArray(rows) || !rows.length || rows.length > containerLimits[side]) throw Error('Invalid split size');
    for (const row of rows) {
      if (typeof row?.instruction !== 'string' || !row.instruction.trim() ||
          (row.input !== undefined && typeof row.input !== 'string') ||
          typeof row.output !== 'string' || !row.output.trim() ||
          row.instruction.length + (row.input?.length ?? 0) + row.output.length > containerLimits.rowChars) {
        throw Error('Invalid training or evaluation example');
      }
      if (row.group !== undefined) {
        if (typeof row.group !== 'string' || row.group.length > containerLimits.rowChars ||
            (side === 'eval' && groups.has(row.group))) throw Error('Invalid or overlapping dataset group');
        if (side === 'train') groups.add(row.group);
      }
      const key = containerQuestion(row).normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ');
      if (seen.has(key)) throw Error('Duplicate or overlapping prompts');
      seen.add(key);
    }
  }
}
