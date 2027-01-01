/**
 * The promotion gate (docs/specs/own-model.md §4, Register): never ship a model you have not
 * shown beats the one it replaces on held-out work.
 *
 * The statistics are pure — Welch's two-sample t-test (unequal variance) and the go/no-go rule
 * (moved here from `eval/variantEval.ts`, which still uses them over run outcomes for
 * `GET /api/eval/variant-compare`). {@link evaluatePromotion} applies them to `model_evals`:
 * the candidate artifact's per-row held-out scores against the incumbent artifact's on the SAME
 * dataset, so both arms answered the same eval split. Only PROMOTABLE evals take part
 * ({@link evalIsPromotable}): a client's claim never decides a format the server can score.
 * An eval carrying a full `EvaluationRecord` is held to it: a record whose arms recompute to
 * `does-not-beat-controls` vetoes the candidate outright, a first registration included.
 */
import { SERVER_EVAL_ENGINES, acceptsClientEval, recomputeEvaluationDecision, type ArtifactFormat, type EvalSource, type EvaluationDecision } from '@builderforce/model-artifact';
import { mean, stdev } from '../eval/driftMonitor';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { ModelEvalRecord, ModelEvalRepository, StoredEvalMetrics } from './modelEvalRepository';

export interface VariantSummary {
  model: string;
  n: number;
  meanScore: number;
  stdev: number;
}

export type VariantVerdict = 'better' | 'worse' | 'inconclusive';

export interface VariantComparison {
  base: VariantSummary;
  candidate: VariantSummary;
  /** candidate.mean − base.mean. */
  delta: number;
  /** delta / |base.mean| (0 when base mean is 0). */
  relImprovement: number;
  /** Welch's t statistic (unequal-variance two-sample). */
  tStat: number;
  /** Approximate two-sided p-value (normal approximation). */
  pValue: number;
  /** |t| ≥ 1.96 AND both samples ≥ minSamples. */
  significant: boolean;
  verdict: VariantVerdict;
}

export interface CompareOptions {
  /** Minimum n in EACH arm for `significant` to be true. Default 30. */
  minSamples?: number;
}

/** Standard-normal CDF via the Abramowitz–Stegun erf approximation. */
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-(z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/**
 * Compare two variants' score samples. `base` = the incumbent's scores, `candidate` = the
 * challenger's. Both are 0..1 scores.
 */
export function compareVariants(
  baseModel: string,
  base: number[],
  candidateModel: string,
  candidate: number[],
  opts: CompareOptions = {},
): VariantComparison {
  const minSamples = opts.minSamples ?? 30;
  const nB = base.length;
  const nC = candidate.length;
  const meanB = nB > 0 ? mean(base) : 0;
  const meanC = nC > 0 ? mean(candidate) : 0;
  const sB = nB > 1 ? stdev(base, meanB) : 0;
  const sC = nC > 1 ? stdev(candidate, meanC) : 0;
  const delta = meanC - meanB;
  const relImprovement = meanB !== 0 ? delta / Math.abs(meanB) : 0;

  const se = Math.sqrt((sB * sB) / Math.max(1, nB) + (sC * sC) / Math.max(1, nC));
  const tStat = se > 0 ? delta / se : 0;
  const pValue = se > 0 ? 2 * (1 - normalCdf(Math.abs(tStat))) : 1;
  const significant = Math.abs(tStat) >= 1.96 && nB >= minSamples && nC >= minSamples;

  let verdict: VariantVerdict = 'inconclusive';
  if (significant) verdict = delta > 0 ? 'better' : 'worse';

  return {
    base: { model: baseModel, n: nB, meanScore: meanB, stdev: sB },
    candidate: { model: candidateModel, n: nC, meanScore: meanC, stdev: sC },
    delta,
    relImprovement,
    tStat,
    pValue,
    significant,
    verdict,
  };
}

export interface PromotionGateOptions {
  /** Candidate must beat base by at least this absolute score margin. Default 0.02. */
  minDelta?: number;
  /** Minimum n in each arm. Default 30. */
  minSamples?: number;
}

export interface PromotionDecision {
  promote: boolean;
  reason: string;
}

/**
 * The go/no-go gate. Promote only if the comparison is statistically significant, the
 * candidate wins, and the win clears a minimum practical margin at a minimum sample size.
 */
export function passesPromotionGate(cmp: VariantComparison, opts: PromotionGateOptions = {}): PromotionDecision {
  const minDelta = opts.minDelta ?? 0.02;
  const minSamples = opts.minSamples ?? 30;
  if (cmp.base.n < minSamples || cmp.candidate.n < minSamples) {
    return { promote: false, reason: `insufficient samples (base=${cmp.base.n}, candidate=${cmp.candidate.n}, need ≥${minSamples})` };
  }
  if (!cmp.significant) {
    return { promote: false, reason: `not statistically significant (t=${cmp.tStat.toFixed(2)}, p=${cmp.pValue.toFixed(3)})` };
  }
  if (cmp.verdict !== 'better') {
    return { promote: false, reason: `candidate does not beat base (Δ=${cmp.delta.toFixed(3)})` };
  }
  if (cmp.delta < minDelta) {
    return { promote: false, reason: `win below margin (Δ=${cmp.delta.toFixed(3)} < ${minDelta})` };
  }
  return { promote: true, reason: `candidate wins by Δ=${cmp.delta.toFixed(3)} (p=${cmp.pValue.toFixed(3)}, n=${cmp.candidate.n})` };
}

// ── Over model_evals ─────────────────────────────────────────────────────────

/** A held-out eval split is far smaller than a production window; 10 rows per arm is the floor. */
export const HELD_OUT_MIN_SAMPLES = 10;

export interface EvaluatePromotionInput {
  tenantId: number;
  candidateArtifactId: string;
  /** The artifact the tenant model serves today; null for a first registration. */
  incumbentArtifactId: string | null;
  datasetId: string;
  options?: PromotionGateOptions;
}

/** An eval's source; a pre-1426 row (no `source`) is a server eval only if a server engine ran it. */
export function evalSourceOf(e: Pick<ModelEvalRecord, 'source' | 'engine'>): EvalSource {
  return e.source ?? (SERVER_EVAL_ENGINES.includes(e.engine) ? 'server' : 'client');
}

/**
 * THE promotable-eval rule (the repository applies it in SQL): a server eval always counts; a
 * client eval — a claim the server cannot check — counts only for a format no server engine
 * can evaluate, so a client can never out-vote the server on a format the server scores.
 */
export function evalIsPromotable(e: Pick<ModelEvalRecord, 'source' | 'engine'> & { metrics?: StoredEvalMetrics }, format: ArtifactFormat): boolean {
  return !optimizationVeto(e.metrics) && (evalSourceOf(e) === 'server' || acceptsClientEval(format));
}

/** One arm of the two-sample comparison: its per-row samples are REQUIRED, so a verdict read without them is not one. */
interface GateArm {
  scored: boolean;
  metrics: StoredEvalMetrics & { rowScores: number[] };
  /**
   * What the eval's stored `EvaluationRecord` concludes, RECOMPUTED from its per-arm metrics
   * (`recomputeEvaluationDecision` — a candidate failure blocks a win, a missing retrieval arm
   * cannot count as beaten); never trusted as posted. Absent when the eval carried no record.
   */
  recordDecision?: EvaluationDecision;
}

interface GateIds {
  candidateArtifactId: string;
  incumbentArtifactId: string | null;
}

/** Even a first registration needs to clear a recorded optimization comparison. */
export function optimizationVeto(metrics?: StoredEvalMetrics): boolean {
  return metrics?.optimizationVerdict !== undefined && metrics.optimizationVerdict !== 'review';
}

type FirstArm = Pick<GateArm, 'scored' | 'recordDecision'> & { metrics?: StoredEvalMetrics };

const armOf = (e: ModelEvalRecord | null): GateArm | null =>
  e
    ? {
        scored: e.scored,
        metrics: { ...e.metrics, rowScores: e.metrics.rowScores ?? [] },
        ...(e.record ? { recordDecision: recomputeEvaluationDecision(e.record) } : {}),
      }
    : null;

/** The gate over already-loaded evals: {@link evaluatePromotion}'s decision, pure. The optimization veto applies with or without an incumbent. */
export function decidePromotion(candidate: FirstArm | null, incumbent: 'none', ids: GateIds, options?: PromotionGateOptions): PromotionDecision;
export function decidePromotion(candidate: GateArm | null, incumbent: GateArm | null, ids: GateIds, options?: PromotionGateOptions): PromotionDecision;
export function decidePromotion(
  candidate: FirstArm | GateArm | null,
  incumbent: GateArm | null | 'none',
  ids: GateIds,
  options?: PromotionGateOptions,
): PromotionDecision {
  if (!candidate || !candidate.scored) return { promote: false, reason: 'the candidate has no scored eval on this dataset' };
  // A recorded loss vetoes with or without an incumbent — a first registration included.
  if (candidate.recordDecision === 'does-not-beat-controls') {
    return { promote: false, reason: 'the candidate\'s evaluation record does not beat the controls' };
  }
  if (optimizationVeto(candidate.metrics)) return { promote: false, reason: 'the optimization comparison vetoed this artifact' };
  if (incumbent === 'none') return { promote: true, reason: 'no incumbent to beat: first registration' };
  if (!incumbent || !incumbent.scored) return { promote: false, reason: 'the incumbent has no scored eval on this dataset to compare against' };
  const cmp = compareVariants(
    ids.incumbentArtifactId ?? '',
    incumbent.metrics.rowScores,
    ids.candidateArtifactId,
    candidate.metrics?.rowScores ?? [],
    { minSamples: options?.minSamples ?? HELD_OUT_MIN_SAMPLES },
  );
  return passesPromotionGate(cmp, { minSamples: HELD_OUT_MIN_SAMPLES, ...options });
}

/** True when the gate has no incumbent to compare against. */
export function noIncumbent(input: Pick<EvaluatePromotionInput, 'candidateArtifactId' | 'incumbentArtifactId'>): boolean {
  return !input.incumbentArtifactId || input.incumbentArtifactId === input.candidateArtifactId;
}

export async function evaluatePromotion(
  deps: { evals: Pick<ModelEvalRepository, 'latestFor'> },
  input: EvaluatePromotionInput,
): Promise<PromotionDecision> {
  // `latestFor` returns only promotable evals (`evalIsPromotable`).
  const latest = (artifactId: string) => deps.evals.latestFor(input.tenantId, artifactId, input.datasetId);
  if (noIncumbent(input)) return decidePromotion(armOf(await latest(input.candidateArtifactId)), 'none', input, input.options);
  // Read together; the incumbent's failure matters only once there is a candidate to compare it with.
  const [candidate, incumbent] = await Promise.all([
    latest(input.candidateArtifactId),
    latest(input.incumbentArtifactId!).then((found) => ({ found }), (error: unknown) => ({ error })),
  ]);
  if ('error' in incumbent) {
    if (candidate?.scored) throw incumbent.error;
    reportCaughtError(incumbent.error, { source: 'modelArtifacts.promotionGate', operation: 'latestIncumbent', context: { tenantId: input.tenantId, artifactId: input.incumbentArtifactId }, level: 'warning' });
    return decidePromotion(armOf(candidate), 'none', input, input.options);
  }
  return decidePromotion(armOf(candidate), armOf(incumbent.found), input, input.options);
}
