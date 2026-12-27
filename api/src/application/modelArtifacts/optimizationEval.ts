/** Verify the bindings the server can check. The measurements remain client claims. */
import { optimizationVerdict, type DatasetRow, type OptimizationVerdict } from '@builderforce/model-artifact';
import { z } from 'zod';
import { sha256Hex } from '../../domain/shared/hash';
import { readDatasetSplit, type DatasetSplitDeps } from '../dataset/datasetSplit';
import type { ArtifactRecord } from './artifactRepository';
import { MAX_EVAL_ROWS } from './evaluateArtifact';
import type { RecordClientEvalInput } from './recordClientEval';

const count = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const positive = z.number().finite().positive();
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const measurements = z.object({
  rougeL: z.number().min(0).max(1), loadMs: positive, latencyMs: positive,
  tokensPerSec: positive, peakBytes: count,
}).strict();
const report = z.object({
  version: z.literal(1), jobId: z.string().min(1), datasetId: z.string().min(1),
  baseRepo: z.string().min(1), baseRevision: z.string().regex(/^[0-9a-f]{40}$/),
  artifactId: z.string().min(1), artifactDigest: digest, knowledgeDigest: digest, evalDigest: digest,
  trainRows: count, evalRows: count, device: z.string().trim().min(1).max(256), memoryKind: z.enum(['rss', 'cuda']),
  baseline: measurements, retrieval: measurements, candidate: measurements,
}).strict();

/** The same UTF-8 JSON as records_digest in the notebook, with the three keys in lexical order. */
export function optimizationRowsDigest(rows: readonly DatasetRow[]): Promise<string> {
  return sha256Hex(JSON.stringify(rows.map(({ input = '', instruction, output }) => ({ input, instruction, output }))));
}

export async function checkedOptimization(
  datasets: DatasetSplitDeps, artifact: ArtifactRecord, input: RecordClientEvalInput,
): Promise<OptimizationVerdict | null> {
  const parsed = report.safeParse(input.optimization);
  if (!parsed.success) return null;
  const r = parsed.data;
  const { summary, datasetId, rowScores } = input;
  if (artifact.format !== 'lora-adapter' || summary.engine !== 'torch-notebook' || !summary.scored ||
      r.jobId !== artifact.sourceJobId || r.datasetId !== datasetId || datasetId !== artifact.sourceDatasetId ||
      r.artifactId !== artifact.id || r.artifactDigest !== summary.artifactDigest ||
      r.baseRepo !== artifact.baseHfRepo || r.baseRevision !== artifact.baseRevision ||
      r.evalRows !== summary.rows || r.candidate.rougeL !== summary.metrics?.rougeL ||
      rowScores?.length !== summary.rows || rowScores.some(n => !Number.isFinite(n) || n < 0 || n > 1)) return null;
  // Python rounds the mean of four-place row scores to four places (ties to even).
  const mean = rowScores.reduce((sum, n) => sum + n, 0) / rowScores.length;
  if (Math.abs(mean - r.candidate.rougeL) > 0.0000500001) return null;
  const held = await readDatasetSplit(datasets, input.tenantId, datasetId, 'eval');
  if (!held.ok || r.evalRows !== Math.min(MAX_EVAL_ROWS, held.rows.length) ||
      r.evalDigest !== await optimizationRowsDigest(held.rows.slice(0, MAX_EVAL_ROWS))) return null;
  const train = await readDatasetSplit(datasets, input.tenantId, datasetId, 'train');
  if (!train.ok || train.rows.length !== r.trainRows || r.knowledgeDigest !== await optimizationRowsDigest(train.rows)) return null;
  return optimizationVerdict(r);
}
