/**
 * recordClientEval — accept an eval a CLIENT ran (docs/specs/own-model.md §4, Eval): the VSIX
 * or web `bfi` for GGUF and adapters, `onnx-web`, or a notebook. The client loaded the artifact
 * and scored the dataset's held-out split; the server checks what it can before recording it:
 *
 *   - the artifact is the tenant's, and the posted `artifactDigest` is the one the server
 *     computes from the manifest. That names which bytes the client CLAIMS it scored; it does
 *     not prove the client loaded them, so the row is stored `source: 'client'` and the
 *     promotion gate counts it only for formats no server engine can evaluate;
 *   - the engine can run or evaluate the artifact's format (`reachableEngines` plus the
 *     registry's `evalOn`, so the notebook PyTorch, `torch-notebook`, may score its weights);
 *   - `rows` is no more than the dataset's eval split (the manifest's `evalRows`; a manifest from
 *     before that field is counted from the split), so a train row cannot pad the score;
 *   - `scored` agrees with the metrics: a scored eval carries at least one metric, an unscored
 *     one carries none (no neutral fallback number rides along);
 *   - an optional `record` — the client's full `EvaluationRecord` — passes the shared contract
 *     validator (`evaluationRecordProblems`: strict shape, bounded payload, and a decision that
 *     must equal what the per-arm metrics recompute to) and binds to THIS eval: artifact id and
 *     digest, base/adapter identities by digest, the dataset's manifest (digest, seed, ratio),
 *     and the summary's engine, rows and scores. It is stored verbatim on the eval row; the
 *     single-eval read returns it, a page of verdicts reads summaries only; the artifact's
 *     manifest is never touched.
 *
 * Records ONE `model_evals` row and ONE `own_model.eval` span on the artifact's trace; every
 * refusal (artifact or dataset not found included) emits that span with its error.
 */
import { artifactDigest, evaluationRecordProblems, startStage, type EngineId, type EvalMetrics, type EvalSummary, type EvaluationRecord, type MetricValue } from '@builderforce/model-artifact';
import { sha256Bytes } from '../../domain/shared/hash';
import { bumpCacheVersionSafe, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { artifactsVersionKey } from './artifactReads';
import { readEvalRowCount, type DatasetSplitDeps } from '../dataset/datasetSplit';
import { datasetManifestKey, datasetSplitParams, parseDatasetManifest } from '../dataset/datasetLayout';
import type { ArtifactRepository } from './artifactRepository';
import { engineAllowedFor } from './evalServeAdapters';
import { checkedOptimization } from './optimizationEval';
import { round4 } from './evalMetrics';
import type { ModelEvalRepository } from './modelEvalRepository';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from './ownModelSpanSink';

export interface RecordClientEvalDeps {
  artifacts: Pick<ArtifactRepository, 'findById'>;
  datasets: DatasetSplitDeps;
  evals: Pick<ModelEvalRepository, 'insert'>;
  spans?: OwnModelSpanSink;
  cache?: CacheEnv;
  clock?: () => number;
}

/** What the client measured while it ran (the span's performance keys). */
export interface ClientEvalTiming {
  loadMs?: number;
  latencyP50Ms?: number;
  latencyP95Ms?: number;
  tokensPerSec?: number;
}

export interface RecordClientEvalInput {
  tenantId: number;
  artifactId: string;
  datasetId: string;
  summary: Omit<EvalSummary, 'engine'> & { engine: string };
  transcriptDigest: string;
  /** Per-row ROUGE-L, for the promotion gate; optional. */
  rowScores?: number[];
  timing?: ClientEvalTiming;
  optimization?: unknown;
  /** The client's full `EvaluationRecord`; validated against the shared contract before insert. */
  record?: unknown;
}

export type RecordClientEvalResult =
  | { ok: true; evalId: string; traceId: string }
  | { ok: false; code: 'artifact_not_found' | 'dataset_not_found' | 'invalid_eval'; reason: string };

const METRIC_KEYS: ReadonlyArray<keyof EvalMetrics> = ['exact', 'rougeL', 'perplexity', 'judge'];

function cleanMetrics(metrics: EvalMetrics): EvalMetrics | string {
  const out: EvalMetrics = {};
  for (const key of METRIC_KEYS) {
    const value = metrics[key];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return `metric ${key} is not a non-negative number`;
    if (key !== 'perplexity' && value > 1) return `metric ${key} must be between 0 and 1`;
    out[key] = round4(value);
  }
  return out;
}

type RecordClientEvalFailure = Extract<RecordClientEvalResult, { ok: false }>['code'];

export async function recordClientEval(deps: RecordClientEvalDeps, input: RecordClientEvalInput): Promise<RecordClientEvalResult> {
  const artifact = await deps.artifacts.findById(input.tenantId, input.artifactId);
  const traceId = artifact?.traceId || newOwnModelTraceId();
  const timer = startStage('eval', traceId, deps.clock ?? wallClock);
  const { summary } = input;
  const metrics: Record<string, MetricValue> = {
    engine: summary.engine,
    rows: summary.rows,
    scored: summary.scored,
    loadMs: input.timing?.loadMs ?? 0,
    latencyP50Ms: input.timing?.latencyP50Ms ?? 0,
    latencyP95Ms: input.timing?.latencyP95Ms ?? 0,
    tokensPerSec: input.timing?.tokensPerSec ?? 0,
  };
  // EVERY refusal finishes the span with its code — the lookups' too.
  const fail = async (code: RecordClientEvalFailure, reason: string): Promise<RecordClientEvalResult> => {
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics, `${code}: ${reason}`));
    return { ok: false, code, reason };
  };
  const refuse = (reason: string) => fail('invalid_eval', reason);

  if (!artifact) return fail('artifact_not_found', `artifact ${input.artifactId} not found`);
  if (!engineAllowedFor(artifact.format, summary.engine)) return refuse(`engine ${summary.engine} cannot run a ${artifact.format} artifact`);
  const digest = await artifactDigest(artifact.manifest, sha256Bytes);
  if (summary.artifactDigest !== digest) return refuse('artifactDigest does not match the stored artifact');
  if (!input.transcriptDigest.trim()) return refuse('transcriptDigest is required');

  // The full record: well-formed per the shared contract (the decision INCLUDED — it must equal
  // what the arms recompute to), and the account of THIS eval: this artifact, its base and
  // adapter by digest, this dataset by manifest (digest, seed, ratio), and the summary's own
  // engine, rows and scores. A record of other bytes cannot ride on this eval.
  let record: EvaluationRecord | null = null;
  if (input.record !== undefined) {
    const problems = evaluationRecordProblems(input.record);
    if (problems.length > 0) return refuse(`record: ${problems.join('; ')}`);
    record = input.record as EvaluationRecord;
    if (record.artifactId !== artifact.id) return refuse('record.artifactId does not match the artifact');
    if (record.artifactDigest !== digest) return refuse('record.artifactDigest does not match the stored artifact');
    if (record.dataset.id !== input.datasetId) return refuse('record.dataset.id does not match the dataset');

    // The summary the record rides on is the record's own headline: same engine, same rows, same scores.
    if (record.engine !== summary.engine) return refuse('record.engine does not match the summary engine');
    if (record.dataset.rows !== summary.rows) return refuse('record.dataset.rows does not match the summary rows');
    for (const key of ['exact', 'rougeL'] as const) {
      const claimed = summary.metrics?.[key];
      if (claimed === undefined) continue;
      const measured = record.arms.candidate?.[key];
      if (measured === undefined || Math.abs(measured - claimed) > 1e-3) {
        return refuse(`record.arms.candidate.${key} does not match the summary`);
      }
    }

    // The dataset the split was taken from: digest, seed and ratio are its manifest's.
    const dataset = await deps.datasets.datasets.findForTenant(input.tenantId, input.datasetId);
    if (!dataset) return fail('dataset_not_found', `dataset ${input.datasetId}: dataset not found`);
    const manifest = parseDatasetManifest(dataset.r2Key ? await deps.datasets.blobs.getText(datasetManifestKey(dataset.r2Key)) : null);
    if (!manifest || typeof manifest.digest !== 'string') return refuse('the dataset has no manifest to bind the record to');
    const { seed, evalRatio } = datasetSplitParams(dataset.id, manifest);
    if (record.dataset.seed !== seed || Math.abs(record.dataset.evalRatio - evalRatio) > 1e-9) {
      return refuse('record.dataset split does not match the dataset manifest');
    }
    if (record.dataset.digest !== manifest.digest) return refuse('record.dataset.digest does not match the dataset manifest');

    // The adapter a record names IS this artifact; the base is this artifact's own base (an
    // adapter's `adapterOf`, else its `baseArtifactId`), verified by digest.
    if (record.adapterArtifactId !== undefined
      && (!artifact.adapterOf || record.adapterArtifactId !== artifact.id || record.adapterDigest !== digest)) {
      return refuse('record adapter identity does not match the artifact');
    }
    if (record.baseArtifactId !== undefined) {
      const expectedBaseId = artifact.adapterOf ?? artifact.baseArtifactId;
      if (record.baseArtifactId !== expectedBaseId) return refuse('record.baseArtifactId does not match the artifact base');
      const base = expectedBaseId ? await deps.artifacts.findById(input.tenantId, expectedBaseId) : null;
      if (!base) return refuse('record.baseArtifactId is not an artifact of this tenant');
      if (record.baseDigest !== (await artifactDigest(base.manifest, sha256Bytes))) {
        return refuse('record.baseDigest does not match the base artifact');
      }
    }
  }

  if (!Number.isInteger(summary.rows) || summary.rows < 0) return refuse('rows must be a non-negative integer');
  if (input.optimization === undefined) {
    if (artifact.manifest.provenance?.optimization) return refuse('this adapter requires an optimization comparison');
    const held = await readEvalRowCount(deps.datasets, input.tenantId, input.datasetId);
    if (!held.ok) return fail('dataset_not_found', `dataset ${input.datasetId}: ${held.code.replace(/_/g, ' ')}`);
    if (summary.rows > held.evalRows) return refuse(`rows (${summary.rows}) exceeds the eval split (${held.evalRows})`);
  }

  const clean = cleanMetrics(summary.metrics ?? {});
  if (typeof clean === 'string') return refuse(clean);
  const hasMetric = Object.keys(clean).length > 0;
  if (summary.scored && (!hasMetric || summary.rows === 0)) return refuse('a scored eval needs at least one metric over at least one row');
  if (!summary.scored && hasMetric) return refuse('an unscored eval carries no metrics');
  const rowScores = (input.rowScores ?? []).filter((v) => Number.isFinite(v) && v >= 0 && v <= 1).slice(0, summary.rows).map(round4);

  const verdict = input.optimization === undefined ? undefined : await checkedOptimization(deps.datasets, artifact, input);
  if (verdict === null) return refuse('optimization does not match the artifact, dataset split or evaluation');
  const saved = await deps.evals.insert({
    tenantId: input.tenantId,
    artifactId: artifact.id,
    datasetId: input.datasetId,
    suite: 'held-out',
    // Checked by engineAllowedFor above.
    engine: summary.engine as EngineId,
    // A client's claim: the promotion gate counts it only for formats no server engine can run.
    source: 'client',
    scored: summary.scored,
    rows: summary.rows,
    metrics: { ...clean, ...(rowScores.length > 0 ? { rowScores } : {}), ...(verdict ? { optimizationVerdict: verdict } : {}) },
    artifactDigest: digest,
    transcriptDigest: input.transcriptDigest.trim(),
    traceId,
    // Only a posted record names the 1438 column; a summary-only insert stays column-agnostic.
    ...(record ? { record } : {}),
  });
  if (verdict && deps.cache) {
    await bumpCacheVersionSafe(deps.cache, artifactsVersionKey(input.tenantId), 'recordClientEval', {
      tenantId: input.tenantId, artifactId: artifact.id,
    });
  }
  Object.assign(metrics, clean);
  await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics));
  return { ok: true, evalId: saved.id, traceId };
}
