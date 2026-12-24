/**
 * publishEvaluatedArtifact — a Studio publish (docs/specs/own-model.md §4, Eval + Register): the
 * uploaded files become a callable tenant model only after they were stored, LOADED and scored
 * on the dataset's held-out split, and cleared the caller's quality gate.
 *
 *   1. the dataset must be the tenant's — checked before anything is stored;
 *   2. `storeArtifact` (the ONE artifact path) on the dataset's trace, with the dataset as provenance;
 *   3. `evaluateArtifact` on the dataset's eval split — anything but `scored` is refused;
 *   4. the publication gate: perplexity at most `maxPerplexity`, ROUGE-L at least `minRougeL`;
 *   5. `evaluatePromotion` (a new name has no incumbent) feeds `registerArtifact`'s
 *      `promotionPassed`, so the register span records the verdict.
 *
 * An artifact refused at 3 or 4 is discarded (row + files), so a failed publish leaves nothing.
 */
import type { ArtifactFormat } from '@builderforce/model-artifact';
import type { DatasetSplitDeps } from '../dataset/datasetSplit';
import type { TenantModelView } from '../llm/tenantModelService';
import { evaluateArtifact, type EvaluateArtifactDeps, type EvaluateArtifactResult } from './evaluateArtifact';
import type { ModelEvalRepository } from './modelEvalRepository';
import { evaluatePromotion, type PromotionDecision } from './promotionGate';
import { registerArtifact, type RegisterArtifactDeps } from './registerArtifact';
import { discardArtifact, storeArtifact, type StoreArtifactDeps } from './storeArtifact';
import type { ArtifactUploadFile } from './validateArtifactFiles';

export interface PublicationGate {
  maxPerplexity: number;
  minRougeL: number;
}

/** The caller's gate, each bound defaulting to "no bound" when absent or not a finite number. */
export function readPublicationGate(value: unknown): PublicationGate {
  const gate = value && typeof value === 'object' ? value as { maxPerplexity?: unknown; minRougeL?: unknown } : {};
  return {
    maxPerplexity: typeof gate.maxPerplexity === 'number' && Number.isFinite(gate.maxPerplexity) ? gate.maxPerplexity : Number.POSITIVE_INFINITY,
    minRougeL: typeof gate.minRougeL === 'number' && Number.isFinite(gate.minRougeL) ? gate.minRougeL : 0,
  };
}

export interface PublishEvaluatedArtifactDeps {
  store: StoreArtifactDeps;
  evaluate: EvaluateArtifactDeps & { datasets: DatasetSplitDeps };
  evals: Pick<ModelEvalRepository, 'latestFor'>;
  register: RegisterArtifactDeps;
}

export interface PublishEvaluatedArtifactInput {
  tenantId: number;
  createdBy: string | null;
  name: string;
  format: ArtifactFormat;
  files: readonly ArtifactUploadFile[];
  architecture?: string | null;
  datasetId: string;
  gate: PublicationGate;
}

type ScoredEvaluation = Extract<EvaluateArtifactResult, { status: 'scored' | 'not-scored' }>;

export type PublishEvaluatedArtifactResult =
  | { ok: true; model: TenantModelView; evaluation: ScoredEvaluation; promotion: PromotionDecision; r2Prefix: string }
  | { ok: false; code: 'dataset_not_found' | 'invalid_artifact' | 'storage_failed' | 'register_failed'; reason: string }
  | { ok: false; code: 'not_scored'; reason: string; evaluation: EvaluateArtifactResult }
  | { ok: false; code: 'below_gate'; reason: string; evaluation: ScoredEvaluation };

export async function publishEvaluatedArtifact(deps: PublishEvaluatedArtifactDeps, input: PublishEvaluatedArtifactInput): Promise<PublishEvaluatedArtifactResult> {
  const { tenantId, datasetId, gate } = input;
  const dataset = await deps.evaluate.datasets.datasets.findForTenant(tenantId, datasetId);
  if (!dataset) return { ok: false, code: 'dataset_not_found', reason: 'Dataset not found' };

  const stored = await storeArtifact(deps.store, {
    tenantId, format: input.format, files: input.files, createdBy: input.createdBy, architecture: input.architecture ?? null,
    // The journey continues on the dataset's trace (§4a).
    provenance: { datasetId: dataset.id }, traceId: dataset.traceId,
  });
  if (!stored.ok) {
    return stored.code === 'storage_failed'
      ? { ok: false, code: 'storage_failed', reason: stored.reason }
      : { ok: false, code: 'invalid_artifact', reason: stored.reason };
  }
  const { artifact } = stored;

  const evaluation = await evaluateArtifact(deps.evaluate, { tenantId, artifactId: artifact.id, datasetId: dataset.id });
  if (!evaluation.ok || evaluation.status !== 'scored') {
    await discardArtifact(deps.store, artifact);
    const reason = !evaluation.ok ? evaluation.reason : 'no held-out row could be scored';
    return { ok: false, code: 'not_scored', reason: `held-out evaluation failed: ${reason}`, evaluation };
  }
  const { metrics } = evaluation.summary;
  if ((metrics.perplexity ?? 0) > gate.maxPerplexity || (metrics.rougeL ?? 0) < gate.minRougeL) {
    await discardArtifact(deps.store, artifact);
    return { ok: false, code: 'below_gate', reason: 'Model did not pass the publication quality gate', evaluation };
  }

  const promotion = await evaluatePromotion(deps, { tenantId, candidateArtifactId: artifact.id, incumbentArtifactId: null, datasetId: dataset.id });
  const registered = await registerArtifact(deps.register, {
    tenantId,
    artifactId: artifact.id,
    createdBy: input.createdBy,
    name: input.name,
    visibility: 'tenant',
    promotionPassed: promotion.promote,
  });
  if (!registered.ok) return { ok: false, code: 'register_failed', reason: registered.reason };
  return { ok: true, model: registered.model, evaluation, promotion, r2Prefix: artifact.r2Prefix };
}
