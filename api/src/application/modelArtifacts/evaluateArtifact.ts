/**
 * evaluateArtifact — score a stored artifact on its dataset's HELD-OUT split
 * (docs/specs/own-model.md §4, Eval; closes OWN-G003).
 *
 *   1. the artifact must exist for the tenant, and the dataset's eval split must have rows
 *      (`readDatasetSplit` — only the `eval` side, from the seed the dataset was built with);
 *   2. the engine is chosen by format from the serve-adapter data: a cloud engine loads the
 *      artifact in the Worker; any other format answers `needs-client-eval` with the engines a
 *      client may use AND the split's seed and evalRatio (so the client re-derives the same
 *      held-out rows), and a client (VSIX/web bfi, onnx-web, a notebook) posts its result to
 *      `recordClientEval`;
 *   3. the engine LOADS the artifact — if it cannot, the eval refuses (nothing is scored from
 *      a model that was never loaded) — then answers every held-out row;
 *   4. deterministic metrics first: exact match and ROUGE-L per row, perplexity when the
 *      engine exposes it; the optional judge only when the caller asked and one is bound,
 *      recorded as `judge`. When nothing scored, `scored:false` — never a neutral 0.5;
 *   5. one `model_evals` row (`source: 'server'`, artifact digest, transcript digest, trace) and
 *      ONE `own_model.eval` span with the latency, throughput and metric values — on EVERY failure
 *      too, the early refusals included (no artifact, no dataset, no held-out rows, no engine).
 */
import { artifactDigest, startStage, type EngineId, type EvalSummary, type MetricValue } from '@builderforce/model-artifact';
import { sha256Bytes, sha256Hex } from '../../domain/shared/hash';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { readDatasetSplit, type DatasetSplitDeps } from '../dataset/datasetSplit';
import type { ArtifactRepository } from './artifactRepository';
import { clientEvalEnginesFor, cloudEvalEngineFor, type CloudEvalEngine, type LoadedEvalModel } from './evalServeAdapters';
import { percentile, round4 } from './evalMetrics';
import { scoreCorpusRows, scoreInstructionRows, type EvalJudge } from './heldOutScoring';
import type { ModelEvalRepository } from './modelEvalRepository';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from './ownModelSpanSink';

export { rowPrompt, type EvalJudge, type JudgedRow } from './heldOutScoring';

export interface EvaluateArtifactDeps {
  artifacts: Pick<ArtifactRepository, 'findById'>;
  datasets: DatasetSplitDeps;
  evals: Pick<ModelEvalRepository, 'insert'>;
  /** The in-Worker engines, by id (`evermind-cloud` → `evermindCloudEvalEngine`). */
  engines: Partial<Record<EngineId, CloudEvalEngine>>;
  judge?: EvalJudge;
  spans?: OwnModelSpanSink;
  clock?: () => number;
  /** Rows scored per run (the Worker's CPU budget); default {@link MAX_EVAL_ROWS}. */
  maxRows?: number;
}

export interface EvaluateArtifactInput {
  tenantId: number;
  artifactId: string;
  datasetId: string;
  /** Also ask the judge (only when one is bound). */
  judge?: boolean;
}

export const MAX_EVAL_ROWS = 50;

export type EvaluateArtifactResult =
  | { ok: true; status: 'scored' | 'not-scored'; evalId: string; summary: EvalSummary; traceId: string; latencyP50Ms: number; latencyP95Ms: number; loadMs: number }
  | { ok: true; status: 'needs-client-eval'; engine: EngineId; engines: EngineId[]; evalRows: number; artifactDigest: string; traceId: string
      /** The split the held-out rows were computed with, so the client re-derives the SAME rows. */
      seed: string; evalRatio: number }
  | { ok: false; code: 'artifact_not_found' | 'dataset_not_found' | 'dataset_not_ready' | 'dataset_empty' | 'no_engine' | 'load_failed' | 'eval_failed'; reason: string; traceId: string };

type EvaluateFailureCode = Extract<EvaluateArtifactResult, { ok: false }>['code'];

export async function evaluateArtifact(deps: EvaluateArtifactDeps, input: EvaluateArtifactInput): Promise<EvaluateArtifactResult> {
  const clock = deps.clock ?? wallClock;
  const artifact = await deps.artifacts.findById(input.tenantId, input.artifactId);
  const traceId = artifact?.traceId || newOwnModelTraceId();
  // The stage is timed from here, and EVERY refusal below finishes its span (with the error).
  const timer = startStage('eval', traceId, clock);
  const metrics: Record<string, MetricValue> = { engine: '', rows: 0, scored: false, loadMs: 0, latencyP50Ms: 0, latencyP95Ms: 0, tokensPerSec: 0 };
  const failed = async (code: EvaluateFailureCode, reason: string): Promise<EvaluateArtifactResult> => {
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics, `${code}: ${reason}`));
    return { ok: false, code, reason, traceId };
  };
  if (!artifact) return failed('artifact_not_found', `artifact ${input.artifactId} not found`);

  const split = await readDatasetSplit(deps.datasets, input.tenantId, input.datasetId, 'eval');
  if (!split.ok) {
    const code = split.code === 'dataset_file_missing' ? 'dataset_not_ready' : split.code;
    return failed(code, `dataset ${input.datasetId}: ${split.code.replace(/_/g, ' ')}`);
  }
  // A CPT dataset holds corpus text: its held-out side is scored by perplexity (heldOutScoring.ts).
  const corpusEval = split.shape === 'corpus';
  const heldOutRows = corpusEval ? split.corpus.length : split.rows.length;
  if (heldOutRows === 0) return failed('dataset_empty', 'the dataset has no held-out (eval) rows');
  const digest = await artifactDigest(artifact.manifest, sha256Bytes);

  const engineId = cloudEvalEngineFor(artifact.format);
  if (!engineId) {
    const engines = clientEvalEnginesFor(artifact.format);
    if (engines.length === 0) return failed('no_engine', `no engine can run a ${artifact.format} artifact`);
    // Not a failure: a client runs this eval and posts it (`recordClientEval`), which records the span.
    // The split's seed and ratio go along, so a dataset built with a custom split is re-derived by
    // the client exactly as the server read it (datasetSplitParams: the manifest's, else the defaults).
    return { ok: true, status: 'needs-client-eval', engine: engines[0]!, engines, evalRows: heldOutRows, artifactDigest: digest, traceId, seed: split.seed, evalRatio: split.evalRatio };
  }
  metrics.engine = engineId;
  const engine = deps.engines[engineId];
  if (!engine) return failed('no_engine', `the ${engineId} engine is not available here`);

  const t = clock();
  let model: LoadedEvalModel;
  try {
    model = await engine.load(artifact);
  } catch (err) {
    metrics.loadMs = clock() - t;
    reportCaughtError(err, { source: 'modelArtifacts.evaluateArtifact', operation: 'load', context: { artifactId: artifact.id, engine: engineId }, level: 'warning' });
    return failed('load_failed', `the artifact could not be loaded: ${err instanceof Error ? err.message : String(err)}`);
  }
  metrics.loadMs = clock() - t;

  const limit = Math.max(1, deps.maxRows ?? MAX_EVAL_ROWS);
  const score = corpusEval
    ? await scoreCorpusRows(model, split.corpus.slice(0, limit), clock, { artifactId: artifact.id })
    : await scoreInstructionRows(model, split.rows.slice(0, limit), clock, {
        artifactId: artifact.id,
        ...(input.judge && deps.judge ? { judge: deps.judge } : {}),
      });
  const summaryMetrics = score.metrics;
  const { completionTokens, generationMs, transcript } = score;

  const scored = Object.keys(summaryMetrics).length > 0;
  const summary: EvalSummary = { suite: 'held-out', rows: score.rows, metrics: summaryMetrics, scored, engine: engineId, artifactDigest: digest };
  const latencyP50Ms = percentile(score.latencies, 50);
  const latencyP95Ms = percentile(score.latencies, 95);
  Object.assign(metrics, {
    rows: summary.rows,
    scored,
    latencyP50Ms,
    latencyP95Ms,
    tokensPerSec: generationMs > 0 ? round4((completionTokens / generationMs) * 1000) : 0,
    ...summaryMetrics,
  });

  try {
    const record = await deps.evals.insert({
      tenantId: input.tenantId,
      artifactId: artifact.id,
      datasetId: split.dataset.id,
      suite: 'held-out',
      engine: engineId,
      // The Worker loaded and scored these bytes itself.
      source: 'server',
      scored,
      rows: summary.rows,
      metrics: { ...summaryMetrics, rowScores: score.rowScores },
      artifactDigest: digest,
      transcriptDigest: await sha256Hex(JSON.stringify(transcript)),
      traceId,
    });
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics));
    return { ok: true, status: scored ? 'scored' : 'not-scored', evalId: record.id, summary, traceId, latencyP50Ms, latencyP95Ms, loadMs: Number(metrics.loadMs) };
  } catch (err) {
    reportCaughtError(err, { source: 'modelArtifacts.evaluateArtifact', operation: 'persist', context: { artifactId: artifact.id } });
    return failed('eval_failed', 'the eval could not be recorded');
  }
}
