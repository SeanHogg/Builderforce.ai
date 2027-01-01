/**
 * The `model_evals` seam (docs/specs/own-model.md §3): one row per eval run of an artifact on
 * a dataset by an engine — the `EvalSummary` columns. Implemented in
 * `infrastructure/modelArtifacts/modelEvalDbRepository.ts`. Types, plus the batched read's key.
 */
import type { EngineId, EvalMetrics, EvalSource, EvaluationRecord, OptimizationVerdict } from '@builderforce/model-artifact';

/**
 * The stored metrics: the summary metrics plus the per-row ROUGE-L scores the promotion gate
 * compares two artifacts on (a two-sample test needs the samples, not only their mean).
 */
export type StoredEvalMetrics = EvalMetrics & { rowScores?: number[]; optimizationVerdict?: OptimizationVerdict };

export interface ModelEvalRecord {
  id: string;
  tenantId: number;
  artifactId: string;
  datasetId: string | null;
  suite: 'held-out';
  engine: EngineId;
  /**
   * Who ran it: `server` (the Worker loaded and scored the bytes) or `client` (a VSIX, web
   * `bfi` or notebook claim). Null only on a row older than migration 1426's backfill.
   */
  source: EvalSource | null;
  scored: boolean;
  rows: number;
  metrics: StoredEvalMetrics;
  artifactDigest: string;
  transcriptDigest: string | null;
  traceId: string | null;
  /**
   * The full `EvaluationRecord` the client posted with this eval (1438), validated and
   * digest-bound at insert; null on a server eval, a summary-only client eval, or a row
   * from before the column.
   */
  record: EvaluationRecord | null;
  createdAt: Date;
}

/**
 * An eval as a page of verdicts reads it: a SUMMARY — without the per-row samples and without the
 * full `EvaluationRecord`, neither of which a list ever needs (and a record can be kilobytes a row).
 * Its own type, so it cannot stand in for an arm of the two-sample comparison (`decidePromotion`),
 * which would then judge no rows. The single-eval read ({@link ModelEvalRepository.latestFor})
 * keeps both.
 */
export type EvalVerdictRecord = Omit<ModelEvalRecord, 'metrics' | 'record'> & { metrics: Omit<StoredEvalMetrics, 'rowScores'> };

export type NewModelEvalRecord = Omit<ModelEvalRecord, 'id' | 'createdAt' | 'source' | 'record'> & { source: EvalSource; record?: EvaluationRecord | null };

/** One (artifact, dataset) pair a batched read asks about. */
export interface EvalPair {
  artifactId: string;
  datasetId: string;
}

/** The key `latestForMany` answers under. */
export function evalPairKey(pair: EvalPair): string {
  return `${pair.artifactId}\u0000${pair.datasetId}`;
}

export interface ModelEvalRepository {
  insert(record: NewModelEvalRecord): Promise<ModelEvalRecord>;
  /**
   * The newest PROMOTABLE eval of `artifactId` on `datasetId`; tenant-scoped. Promotable:
   * a server eval, or a client eval of a format no server engine can evaluate
   * (`evalIsPromotable` in promotionGate.ts states the rule; the query applies it).
   */
  latestFor(tenantId: number, artifactId: string, datasetId: string): Promise<ModelEvalRecord | null>;
  /**
   * {@link latestFor} for many pairs in ONE query, keyed by {@link evalPairKey}; absent = none.
   * `metrics.rowScores` and `record` are left out: a page of verdicts never reads the samples (a
   * client eval may carry 10 000 of them) nor the full record. A two-sample comparison — or any
   * read that needs the record — goes through {@link latestFor}.
   */
  latestForMany(tenantId: number, pairs: readonly EvalPair[]): Promise<Map<string, EvalVerdictRecord>>;
}
