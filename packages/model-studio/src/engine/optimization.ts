import { optimizationVerdict } from '@builderforce/model-artifact';
import type { TrainingConfig, TrainingJob } from '../types';
import { checkTarget } from './trainTargets';

export const statusKeys = { failed: 'failure', cancelled: 'cancelled', completed: 'completed', pending: 'pending', running: 'running' } as const;
export const phases = ['base', 'data', 'plan', 'run', 'compare', 'decision'] as const;
export type Phase = typeof phases[number];

export const metrics = [
  { key: 'rougeL', higher: true },
  { key: 'loadMs', higher: false },
  { key: 'peakBytes', higher: false },
  { key: 'latencyMs', higher: false },
  { key: 'tokensPerSec', higher: true },
] as const;
type Measurements = Record<typeof metrics[number]['key'], number>;

export interface OptimizationReport {
  version: 1;
  jobId: string;
  datasetId: string;
  baseRepo: string;
  baseRevision: string;
  device: string;
  memoryKind: 'rss' | 'cuda';
  trainRows: number;
  evalRows: number;
  baseline: Measurements;
  candidate: Measurements;
  evidence?: { retrieval: Measurements; knowledgeDigest: string; evalDigest: string; artifactId: string; artifactDigest: string };
}

export const reportLimit = 8192;
export const target = { method: 'lora', format: 'lora-adapter', executor: 'notebook' } as const;
export const notebookAvailable = checkTarget(target.method, target.format, target.executor).ok;

export function pinnedBase(repo: string, revision: string): boolean {
  return /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i.test(repo) && !repo.includes('..')
    && !repo.includes('--') && !/[.-](\/|$)/.test(repo) && /^[a-f0-9]{40}$/.test(revision);
}

export function validSettings({ loraRank, epochs, learningRate, batchSize }: TrainingConfig) {
  const within = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
  return within(loraRank, 64) && within(epochs, 20) && within(batchSize, 32)
    && learningRate >= 0.000001 && learningRate <= 0.01;
}

export function compatibleRun(job: TrainingJob, projectId: string | number): boolean {
  const [repo, revision, ...extra] = job.base_model.split('@');
  return String(job.project_id) === String(projectId) && job.method === target.method
    && (!job.output_format || job.output_format === target.format)
    && job.executor === target.executor && !!job.dataset_id && extra.length === 0 && pinnedBase(repo ?? '', revision ?? '');
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function measurements(value: unknown): value is Measurements {
  return record(value) && metrics.every(({ key }) => {
    const n = value[key];
    return typeof n === 'number' && Number.isFinite(n) && n <= Number.MAX_SAFE_INTEGER
      && (key === 'rougeL' ? n >= 0 && n <= 1 : n > 0)
      && (key !== 'peakBytes' || Number.isSafeInteger(n));
  });
}

function positiveCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function matchesBase(value: Record<string, unknown>, job: TrainingJob): value is Record<string, unknown> & Pick<OptimizationReport, 'baseRepo' | 'baseRevision' | 'datasetId'> {
  return value.version === 1 && value.jobId === job.id && typeof value.datasetId === 'string' && value.datasetId === job.dataset_id
    && typeof value.baseRepo === 'string' && typeof value.baseRevision === 'string'
    && pinnedBase(value.baseRepo, value.baseRevision) && job.base_model === value.baseRepo + '@' + value.baseRevision;
}

function pick(m: Measurements): Measurements {
  const { rougeL, loadMs, peakBytes, latencyMs, tokensPerSec } = m;
  return { rougeL, loadMs, peakBytes, latencyMs, tokensPerSec };
}

function digest(s: unknown): s is string {
  return typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
}

/** Both trace data and imported files are untrusted. No executable content or promotion action. */
export function readReport(text: string, job: TrainingJob): OptimizationReport | null {
  if (text.length > reportLimit || job.status !== 'completed' || !compatibleRun(job, job.project_id)) return null;
  let value: unknown;
  try { value = JSON.parse(text); } catch { return null; }
  if (!record(value) || !matchesBase(value, job)
    || typeof value.device !== 'string' || !value.device.trim() || value.device.length > 256
    || (value.memoryKind !== 'rss' && value.memoryKind !== 'cuda')
    || !positiveCount(value.trainRows) || !positiveCount(value.evalRows)
    || !measurements(value.baseline) || !measurements(value.candidate)) return null;
  let evidence: OptimizationReport['evidence'];
  if (['retrieval', 'knowledgeDigest', 'evalDigest', 'artifactId', 'artifactDigest'].some(k => Object.hasOwn(value, k))) {
    const { retrieval, knowledgeDigest, evalDigest, artifactId, artifactDigest } = value;
    if (!measurements(retrieval) || !digest(knowledgeDigest) || !digest(evalDigest)
      || !digest(artifactDigest) || typeof artifactId !== 'string' || !artifactId || artifactId !== job.output_artifact_id) return null;
    evidence = { retrieval: pick(retrieval), knowledgeDigest, evalDigest, artifactId, artifactDigest };
  }
  return {
    version: 1, jobId: job.id, datasetId: value.datasetId, device: value.device, memoryKind: value.memoryKind,
    baseRepo: value.baseRepo, baseRevision: value.baseRevision, trainRows: value.trainRows, evalRows: value.evalRows,
    baseline: pick(value.baseline), candidate: pick(value.candidate), ...(evidence && { evidence }),
  };
}

/** A directional screen for further review. One observation cannot establish a speedup. */
export function assessment({ baseline, candidate, evidence, evalRows }: OptimizationReport) {
  if (evidence) return optimizationVerdict({ baseline, candidate, retrieval: evidence.retrieval, evalRows });
  if (candidate.rougeL < baseline.rougeL) return 'qualityDrop';
  if (metrics.some(({ key, higher }) => higher ? candidate[key] < baseline[key] : candidate[key] > baseline[key])) return 'tradeoff';
  return metrics.some(({ key }) => baseline[key] !== candidate[key]) ? 'review' : 'unchanged';
}
