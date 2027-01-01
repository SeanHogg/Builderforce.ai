/**
 * The HTTP side of an Own Model eval, shared by `POST /api/models/artifacts/:id/evaluate`
 * (modelArtifactEvalRoutes) and `POST /api/ide/training/:id/evaluate` (ideRoutes): the status a
 * refusal answers with, and the body a result is served as.
 */
import type { EvaluateArtifactResult } from '../../application/modelArtifacts/evaluateArtifact';

type Failure = Extract<EvaluateArtifactResult, { ok: false }>;

export function evaluateFailureStatus(code: Failure['code']): 404 | 409 | 422 | 500 | 503 {
  switch (code) {
    case 'artifact_not_found':
    case 'dataset_not_found':
      return 404;
    case 'dataset_not_ready':
    case 'dataset_empty':
      return 409;
    case 'load_failed':
      return 422;
    case 'no_engine':
      return 503;
    default:
      return 500;
  }
}

/**
 * A result as the wire shows it. `score` is the headline (ROUGE-L, else exact match) and is
 * `null` whenever nothing scored — there is no neutral number to fall back to.
 */
export function evaluationBody(result: Extract<EvaluateArtifactResult, { ok: true }>, extra: Record<string, unknown> = {}) {
  if (result.status === 'needs-client-eval') {
    return {
      ...extra,
      status: result.status,
      scored: false,
      score: null,
      engine: result.engine,
      engines: result.engines,
      evalRows: result.evalRows,
      artifactDigest: result.artifactDigest,
      // The dataset's actual predetermined split, so the client holds out the same rows.
      seed: result.seed,
      evalRatio: result.evalRatio,
      traceId: result.traceId,
      details: `A ${result.engine} client scores this artifact and posts the result.`,
      created_at: new Date().toISOString(),
    };
  }
  const { summary } = result;
  return {
    ...extra,
    status: result.status,
    evalId: result.evalId,
    scored: summary.scored,
    score: summary.scored ? (summary.metrics.rougeL ?? summary.metrics.exact ?? null) : null,
    metrics: summary.metrics,
    rows: summary.rows,
    engine: summary.engine,
    artifactDigest: summary.artifactDigest,
    loadMs: result.loadMs,
    latencyP50Ms: result.latencyP50Ms,
    latencyP95Ms: result.latencyP95Ms,
    traceId: result.traceId,
    details: summary.scored
      ? `Scored ${summary.rows} held-out rows on ${summary.engine}.`
      : `No held-out row could be scored on ${summary.engine}.`,
    created_at: new Date().toISOString(),
  };
}
