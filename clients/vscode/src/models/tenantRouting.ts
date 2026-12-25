/**
 * The routing facts of the tenant's local rows (own-model spec section 4, "Route"): for each
 * row the editor can run, the roles the tenant opted its model into (`GET /api/llm/models`,
 * a registered model's `roles` — else `params.roles`) and whether its artifact passed the
 * promotion gate (`GET /api/models/artifacts`, the item's `promoted`). Whether a row may be
 * routed for a role is NOT decided here: that is the ONE shared predicate,
 * `isRoutableTenantModel` (`@builderforce/model-artifact`), the cloud calls too.
 *
 * Pure and `vscode`-free.
 */
import { localArchitectureRefusal, type LocalCatalogModel } from "@seanhogg/builderforce-local-inference";

/** One local row's routing facts. */
export interface TenantRoutingEntry {
  /** The local ref (`local/bfi/tenant-<artifactId>`). */
  ref: string;
  artifactId: string;
  /** The roles every registered model over this artifact opted into (union, listing order). */
  roles: readonly string[];
  promoted: boolean;
  /** The artifact journey trace the route span joins. */
  traceId?: string;
}

/** The part of an artifact view the routing facts read. */
export interface TenantArtifactRoutingView {
  id?: unknown;
  promoted?: unknown;
}

/** The part of a registered model the routing facts read. */
export interface TenantModelRoutingView {
  artifactId?: unknown;
  roles?: unknown;
  params?: { roles?: unknown } | null;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s.length > 0) : []);

/** Each row's routing facts; a row whose artifact is not in the listing, or whose family the
 *  local engine cannot load, has none (so no stage routes to it or offers its download). */
export function tenantRoutingOf(
  rows: readonly LocalCatalogModel[],
  artifacts: readonly TenantArtifactRoutingView[],
  models: readonly TenantModelRoutingView[],
): TenantRoutingEntry[] {
  const promoted = new Map<string, boolean>();
  for (const a of artifacts) if (typeof a.id === "string") promoted.set(a.id, a.promoted === true);
  const roles = new Map<string, string[]>();
  for (const m of models) {
    if (typeof m.artifactId !== "string") continue;
    const own = strings(m.roles ?? m.params?.roles);
    roles.set(m.artifactId, [...new Set([...(roles.get(m.artifactId) ?? []), ...own])]);
  }
  return rows.flatMap((row) => {
    if (row.source.kind !== "tenant" || localArchitectureRefusal(row)) return [];
    const artifactId = row.source.artifactId;
    if (!promoted.has(artifactId)) return [];
    return [{
      ref: row.ref,
      artifactId,
      roles: roles.get(artifactId) ?? [],
      promoted: promoted.get(artifactId) === true,
      ...(row.source.traceId ? { traceId: row.source.traceId } : {}),
    }];
  });
}
