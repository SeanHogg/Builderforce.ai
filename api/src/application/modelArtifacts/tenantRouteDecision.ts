/**
 * The decision over a model choice that had tenant models among its candidates — what the
 * `own_model.route` span records (`ownModelRouteSpan.ts`). ONE builder, called by both
 * decision points: the cloud-run pick (`llm/pickCloudModel.ts`) and the gateway completion
 * seed (`llm/tenantSeedRows.ts`). Pure.
 */
import type { TenantRoutingRow } from './tenantRoutingRows';

export interface TenantRouteDecision {
  role: string;
  /** Every candidate the seed ranked, tenant rows included, in ranked order. */
  candidates: string[];
  chosen: string;
  /** `tenant_model_ranked_first` when a tenant row leads, else `outranked`. */
  reason: 'tenant_model_ranked_first' | 'outranked';
  /** The tenant row that led, or the best-ranked one. */
  row: TenantRoutingRow;
}

/** The route decision over `ranked`, when any tenant row was among its candidates. */
export function tenantRouteOf(
  role: string | undefined,
  ranked: readonly string[],
  rows: readonly TenantRoutingRow[],
): TenantRouteDecision | undefined {
  if (!role || rows.length === 0 || ranked.length === 0) return undefined;
  const byModel = new Map(rows.map((row) => [row.model, row]));
  const best = ranked.find((model) => byModel.has(model));
  if (!best) return undefined;
  const chosen = ranked[0]!;
  return {
    role,
    candidates: [...ranked],
    chosen,
    reason: chosen === best ? 'tenant_model_ranked_first' : 'outranked',
    row: byModel.get(best)!,
  };
}
