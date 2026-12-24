/**
 * variantEval.ts — fine-tune-vs-base A/B evaluation over the run-outcome ledger.
 *
 * The cookbook's implicit gate: never ship a fine-tune you haven't shown beats
 * its base on held-out work. Our held-out set is real production runs — every one
 * already scored 0..1 in `run_model_outcomes` and tagged with the model that ran
 * it (`resolved_model`). So "did the adapter/fine-tune beat base?" is a two-sample
 * comparison of outcome scores between two model variants for the same action type.
 *
 * The statistics and the go/no-go rule ({@link passesPromotionGate}) live in ONE place,
 * `modelArtifacts/promotionGate.ts`, which also applies them to `model_evals` for the Own
 * Model registry; this module is the run-outcome reader over them (`GET /api/eval/variant-compare`).
 */

import { and, eq, gte, isNotNull } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { runModelOutcomes } from '../../infrastructure/database/schema';
import { teachesRouting } from '../shared/codingEvidence';
import { runTelemetryDatabase } from '../shared/runTelemetryDatabase';
import { getOrSetCached, getCacheVersion, outcomesVersionKey } from '../../infrastructure/cache/readThroughCache';
import type { Env } from '../../env';
import { DAY_MS } from '../../domain/shared/time';
import { compareVariants, passesPromotionGate, type PromotionDecision, type VariantComparison } from '../modelArtifacts/promotionGate';

export {
  compareVariants,
  passesPromotionGate,
  type CompareOptions,
  type PromotionDecision,
  type PromotionGateOptions,
  type VariantComparison,
  type VariantSummary,
  type VariantVerdict,
} from '../modelArtifacts/promotionGate';

// ── Cached DB service ────────────────────────────────────────────────────────

async function scoresForModel(
  db: Db,
  tenantId: number,
  model: string,
  actionType: string | undefined,
  since: Date,
): Promise<number[]> {
  const conds = [
    eq(runModelOutcomes.tenantId, tenantId),
    eq(runModelOutcomes.resolvedModel, model),
    gte(runModelOutcomes.createdAt, since),
    isNotNull(runModelOutcomes.score),
    // A telemetry-only report (a Creation Canvas run) is not a sample of this model's coding.
    teachesRouting,
  ];
  if (actionType) conds.push(eq(runModelOutcomes.actionType, actionType));
  const rows = await runTelemetryDatabase(db).select({ score: runModelOutcomes.score }).from(runModelOutcomes).where(and(...conds));
  return rows.map((r) => r.score as number);
}

export interface EvaluateVariantParams {
  tenantId: number;
  baseModel: string;
  candidateModel: string;
  actionType?: string;
  windowDays?: number;
  minSamples?: number;
}

/**
 * Read both variants' outcome scores over a window and return the comparison +
 * promotion decision. Cached, folded on the tenant's outcomes version token.
 */
export async function evaluateVariant(
  env: Env,
  db: Db,
  params: EvaluateVariantParams,
  now: Date = new Date(),
): Promise<{ comparison: VariantComparison; decision: PromotionDecision }> {
  const windowDays = params.windowDays ?? 60;
  const ver = await getCacheVersion(env, outcomesVersionKey(params.tenantId));
  const key = `variant-eval:${params.tenantId}:${params.baseModel}:${params.candidateModel}:${params.actionType ?? '*'}:${windowDays}:${ver}`;
  return getOrSetCached(env, key, async () => {
    const since = new Date(now.getTime() - windowDays * DAY_MS);
    const [base, candidate] = await Promise.all([
      scoresForModel(db, params.tenantId, params.baseModel, params.actionType, since),
      scoresForModel(db, params.tenantId, params.candidateModel, params.actionType, since),
    ]);
    const comparison = compareVariants(params.baseModel, base, params.candidateModel, candidate, { minSamples: params.minSamples });
    const decision = passesPromotionGate(comparison, { minSamples: params.minSamples });
    return { comparison, decision };
  });
}
