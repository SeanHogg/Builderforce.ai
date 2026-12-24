/**
 * The tenant's own promoted, role-opted models in the GATEWAY completion seed
 * (docs/specs/own-model.md §4 Route, §4a) — the same rows, the same view and the same
 * `own_model.route` span the cloud-run pick uses (`pickCloudModel.softSeed`), so a chat turn
 * and a cloud run agree on when a tenant model is a candidate.
 *
 *   - Rows: `tenantRoutingRowsForRun` (KV-cached, versioned by the tenant-model and artifact
 *     tokens), filtered by THE eligibility predicate (`tenantRowsForRole` →
 *     `isRoutableTenantModel`) to the call's role, cloud residency.
 *   - Gate: read ONLY for a non-strict call that names a role. A strict pin never ranks, and a
 *     role-less call routes no tenant model, so neither pays the read.
 *   - Placement (mirrors `softSeed`): when the tenant has connected accounts, the rows join the
 *     connected-account ranking (`orderByoSeeds` → `rankConnectedForRole`); otherwise they
 *     join the plan pool (`orderPoolForWorkload`). Both rank through the SAME view
 *     (`withTenantRoutingRows`). An honoured caller pin stays ahead of them (the seed head).
 *   - BYO boundary: an evermind tenant model is the tenant's OWN model (their data, their
 *     weights, their opt-in via `params.roles`), so it is treated as owner-served by the BYO
 *     execution boundary (`buildCandidateChain`) — it survives the filter that drops operator
 *     models. It is NOT marked tenant-funded: billing reads `isOwnerServedModel`, unchanged.
 *   - Span: the decision over the composed seed (`tenantRouteOf`, shared with the cloud pick)
 *     is written by the existing `own_model.route` writer (`beginRunRoute`).
 */
import type { CatalogView } from '@builderforce/model-catalog';
import { tenantRowsForRole, withTenantRoutingRows, type TenantRoutingRow } from '../modelArtifacts/tenantRoutingRows';
import { tenantRouteOf, type TenantRouteDecision } from '../modelArtifacts/tenantRouteDecision';

/** Where a proxy reads a tenant's routing rows and writes the route span (`infrastructure/modelArtifacts/tenantRoutingBinding.tenantSeedRouting`). */
export interface TenantSeedRouting {
  rows(): Promise<readonly TenantRoutingRow[]>;
  /** Start timing a decision; call the result with it (undefined ⇒ no span). */
  beginRoute(): (decision: TenantRouteDecision | undefined) => void;
}

export interface TenantSeedCall {
  role: string | undefined;
  /** A strict pin: the seed never ranks, so no tenant row is read. */
  strict: boolean;
  /** The tenant has connected accounts (BYO providers or OpenRouter connections). */
  hasConnectedAccounts: boolean;
}

export interface TenantSeed {
  /** The base view with the tenant rows answering for their own ids. */
  view: CatalogView;
  /** Tenant model ids that join the plan pool (nothing connected). */
  poolCandidates: readonly string[];
  /** Tenant model ids that join the connected-account ranking. */
  byoCandidates: readonly string[];
  /** The tenant's own model ids: owner-served at the BYO execution boundary. */
  ownModels: ReadonlySet<string>;
  /** Record the decision over the composed seed (no span when no tenant row was a candidate). */
  finish(seed: readonly string[]): void;
}

const NO_MODELS: ReadonlySet<string> = new Set<string>();

function noTenantSeed(base: CatalogView): TenantSeed {
  return { view: base, poolCandidates: [], byoCandidates: [], ownModels: NO_MODELS, finish: () => {} };
}

/** The tenant rows this call may rank, placed as `softSeed` places them. */
export async function composeTenantSeed(
  source: TenantSeedRouting | null | undefined,
  call: TenantSeedCall,
  base: CatalogView,
): Promise<TenantSeed> {
  if (!source || call.strict || !call.role) return noTenantSeed(base);
  const rows = tenantRowsForRole(await source.rows(), call.role, 'cloud');
  if (rows.length === 0) return noTenantSeed(base);
  const finishRoute = source.beginRoute();
  const models = rows.map((row) => row.model);
  return {
    view: withTenantRoutingRows(base, rows),
    poolCandidates: call.hasConnectedAccounts ? [] : models,
    byoCandidates: call.hasConnectedAccounts ? models : [],
    ownModels: new Set(models),
    finish: (seed) => finishRoute(tenantRouteOf(call.role, seed, rows)),
  };
}
