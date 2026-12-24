/**
 * THE "is this artifact promoted?" verdict (docs/specs/own-model.md §4, Register), shared by
 * every reader so the rule lives once: the routing loader (`tenantRoutingCatalog.ts`) and the
 * artifact listing (`artifactReads.listArtifacts`).
 *
 * The verdict is the promotion gate (`decidePromotion`) on the artifact's OWN source dataset
 * with no incumbent: a scored, promotable held-out eval on that dataset. No source dataset:
 * never promoted. Every reader asks for a whole page at once — ONE eval query, never one per row.
 */
import { decidePromotion } from './promotionGate';
import { evalPairKey, type EvalPair, type ModelEvalRepository } from './modelEvalRepository';

export type BatchPromotionEvals = Pick<ModelEvalRepository, 'latestForMany'>;

interface PromotionSubject {
  id: string;
  datasetId: string | null;
}

/** The ids of `artifacts` that are promoted: ONE `latestForMany` read, the promotion gate per artifact. */
export async function promotedArtifactIds(
  evals: BatchPromotionEvals,
  tenantId: number,
  artifacts: readonly PromotionSubject[],
): Promise<Set<string>> {
  const pairs: EvalPair[] = artifacts.flatMap((a) => (a.datasetId ? [{ artifactId: a.id, datasetId: a.datasetId }] : []));
  const promoted = new Set<string>();
  if (pairs.length === 0) return promoted;
  const latest = await evals.latestForMany(tenantId, pairs);
  for (const pair of pairs) {
    const verdict = decidePromotion(latest.get(evalPairKey(pair)) ?? null, 'none', { candidateArtifactId: pair.artifactId, incumbentArtifactId: null });
    if (verdict.promote) promoted.add(pair.artifactId);
  }
  return promoted;
}
