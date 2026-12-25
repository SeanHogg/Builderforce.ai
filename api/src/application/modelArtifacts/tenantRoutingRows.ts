/**
 * Tenant models as ROUTING rows (docs/specs/own-model.md §4, Route): a registered model whose
 * artifact passed the promotion gate, and which the tenant opted into one or more roles
 * (`params.roles`), becomes a row the router ranks like any other. The projection is data —
 * a model id, its vendor, tier and residency — overlaid on the host's `CatalogView`; the
 * router (`@builderforce/model-router`) gains no branch for it.
 *
 *   evermind artifact  → `evermind/<r2Prefix>`, vendor `evermind`, residency `cloud`
 *   gguf / onnx        → the local catalog ref (`local/bfi/tenant-<id>`), residency `local`
 *   anything else      → no row (it runs nowhere without conversion), nor for a gguf whose
 *                        family the local engine cannot load
 *
 * Pure: rows in, rows / a view / an ordered candidate list out.
 */
import { EVERMIND_VENDOR_PREFIX, isRoutableTenantModel, localEngineRefusal } from '@builderforce/model-artifact';
import type { CatalogView, ModelResidency, ModelTier } from '@builderforce/model-catalog';
import { isModelRole, type ModelRole } from '@builderforce/agent-tools';
import { tenantModelRef } from '@seanhogg/builderforce-local-inference';

export interface TenantRoutingRow {
  /** The id the router ranks and dispatch (or the device) runs. */
  model: string;
  vendor: string;
  tier: ModelTier;
  residency: ModelResidency;
  /** The roles the tenant opted this model into. */
  roles: readonly ModelRole[];
  /** Its artifact passed the promotion gate — the verdict the loader read, not a literal. */
  promoted: boolean;
  slug: string;
  artifactId: string;
  /** The artifact's journey trace: the route span carries it. */
  traceId: string | null;
}

export interface TenantRoutingInput {
  slug: string;
  params: Record<string, unknown>;
  /** The promotion gate's verdict on the artifact (`evaluatePromotion`). */
  promoted: boolean;
  /** `architecture`: a GGUF's family; absent or null = unknown, never refused. */
  artifact: { id: string; format: string; r2Prefix: string; traceId: string | null; architecture?: string | null };
}

/** A tenant model's own models are mid-strength until evals say more: the tier Evermind declares. */
const TENANT_MODEL_TIER: ModelTier = 'STANDARD';

/** The roles a tenant model's params opt it into (unknown names dropped, order kept, no repeats). */
export function tenantModelRoles(params: Record<string, unknown>): ModelRole[] {
  const raw = params['roles'];
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter(isModelRole))];
}

/** Where each format runs, as routing data; nowhere when the local engine cannot load the family (`localEngineRefusal`). */
function placementOf(artifact: TenantRoutingInput['artifact']): Pick<TenantRoutingRow, 'model' | 'vendor' | 'residency'> | null {
  if (artifact.format === 'evermind') {
    return { model: `${EVERMIND_VENDOR_PREFIX}${artifact.r2Prefix}`, vendor: 'evermind', residency: 'cloud' };
  }
  if (localEngineRefusal(artifact)) return null;
  const local = tenantModelRef(artifact.id, artifact.format);
  return local ? { model: local, vendor: 'bfi', residency: 'local' } : null;
}

/** One promoted, role-opted model's row, or null when it opts into no role or runs nowhere. */
export function tenantRoutingRow(input: TenantRoutingInput): TenantRoutingRow | null {
  const roles = tenantModelRoles(input.params);
  if (roles.length === 0) return null;
  const placement = placementOf(input.artifact);
  if (!placement) return null;
  return {
    ...placement,
    tier: TENANT_MODEL_TIER,
    roles,
    promoted: input.promoted,
    slug: input.slug,
    artifactId: input.artifact.id,
    traceId: input.artifact.traceId,
  };
}

/** `base` with the tenant rows answering for their own model ids — every other id is the base's. */
export function withTenantRoutingRows(base: CatalogView, rows: readonly TenantRoutingRow[]): CatalogView {
  if (rows.length === 0) return base;
  const byModel = new Map(rows.map((row) => [row.model, row]));
  return {
    vendorOf: (model) => byModel.get(model)?.vendor ?? base.vendorOf(model),
    tierOf: (model) => byModel.get(model)?.tier ?? base.tierOf(model),
    ...(base.priceOf ? { priceOf: (model: string) => (byModel.has(model) ? undefined : base.priceOf!(model)) } : {}),
    residencyOf: (model) => byModel.get(model)?.residency ?? base.residencyOf?.(model) ?? 'cloud',
    ...(base.ladderRankOf ? { ladderRankOf: base.ladderRankOf } : {}),
  };
}

/**
 * The rows a `role` may pick, restricted to where the deciding host can run them. Eligibility
 * is THE predicate every decision point shares (`isRoutableTenantModel`): opted into the role
 * AND promoted.
 */
export function tenantRowsForRole(
  rows: readonly TenantRoutingRow[],
  role: string | undefined,
  residency: ModelResidency,
): TenantRoutingRow[] {
  if (!role || !isModelRole(role)) return [];
  return rows.filter((row) => row.residency === residency && isRoutableTenantModel(row, role));
}
