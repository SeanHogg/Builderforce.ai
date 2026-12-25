/**
 * A tenant's routing rows (`tenantRoutingRows.ts`): its registered models that opt into a role
 * (`params.roles`) and whose artifact passes the promotion gate (the SAME gate a publish runs — a
 * scored, promotable held-out eval on the artifact's own dataset), read through the canonical
 * cache, versioned by BOTH the tenant-model and the artifact version tokens, so an edit, a
 * publish or a new artifact is seen on the next run.
 *
 * Ports only: the candidate read, the eval read and the span sink are injected. The database
 * composition lives at the edge (`infrastructure/modelArtifacts/tenantRoutingBinding.ts`).
 */
import type { Env } from '../../env';
import { getCacheVersion, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { tenantModelsVersionKey } from '../llm/tenantModelService';
import { artifactsVersionKey } from './artifactReads';
import { promotedArtifactIds, type BatchPromotionEvals } from './artifactPromotion';
import { tenantModelRoles, tenantRoutingRow, type TenantRoutingInput, type TenantRoutingRow } from './tenantRoutingRows';
import { reportCaughtError, reportedFallback } from '../observability/caughtErrorReporter';
import { deferPastResponse } from '../shared/requestScope';
import { beginOwnModelRoute } from './ownModelRouteSpan';
import type { OwnModelSpanSink } from './ownModelSpanSink';
import type { TenantRouteDecision } from './tenantRouteDecision';

/** One registered model with its artifact, as the loader reads it (the gate supplies `promoted`). */
export interface TenantRoutingCandidate extends Omit<TenantRoutingInput, 'promoted'> {
  datasetId: string | null;
}

/** The most role-opted models one tenant's routing judges: the last updated win, and a cut is reported. */
export const TENANT_ROUTING_LIMIT = 200;

/** The read of a tenant's ROLE-OPTED models that name an artifact, the last updated first (the port the edge implements). */
export interface TenantRoutingCandidateReader {
  candidatesFor(tenantId: number, limit: number): Promise<TenantRoutingCandidate[]>;
}

export interface TenantRoutingPorts {
  /** The read-through cache's bindings. */
  cache: Env;
  candidates: TenantRoutingCandidateReader;
  evals: BatchPromotionEvals;
}

/**
 * The candidates that pass the gate, as rows. ONE batched eval read for every role-opted
 * candidate (`promotedArtifactIds`, the verdict the artifact listing shows) — never one per row.
 */
export async function promotedRoutingRows(
  tenantId: number,
  candidates: readonly TenantRoutingCandidate[],
  evals: BatchPromotionEvals,
): Promise<TenantRoutingRow[]> {
  // A model that opts into no role never routes: it takes no part in the eval read.
  const routable = candidates.filter((c) => tenantModelRoles(c.params).length > 0 && !!c.datasetId);
  if (routable.length === 0) return [];
  const promoted = await promotedArtifactIds(evals, tenantId, routable.map((c) => ({ id: c.artifact.id, datasetId: c.datasetId })));
  const rows: TenantRoutingRow[] = [];
  for (const candidate of routable) {
    if (!promoted.has(candidate.artifact.id)) continue;
    const row = tenantRoutingRow({ ...candidate, promoted: true });
    if (row) rows.push(row);
  }
  return rows;
}

/** At most {@link TENANT_ROUTING_LIMIT} candidates. One more is asked for, so a model that stops routing is reported, never silent. */
async function boundedCandidates(candidates: TenantRoutingCandidateReader, tenantId: number): Promise<TenantRoutingCandidate[]> {
  const found = await candidates.candidatesFor(tenantId, TENANT_ROUTING_LIMIT + 1);
  if (found.length <= TENANT_ROUTING_LIMIT) return found;
  reportCaughtError(new Error(`tenant ${tenantId} has more than ${TENANT_ROUTING_LIMIT} role-opted models; the ones updated longest ago do not route`), {
    source: 'modelArtifacts/tenantRoutingCatalog.ts',
    operation: 'routingLimit',
    context: { tenantId, found: found.length, kept: TENANT_ROUTING_LIMIT },
    level: 'warning',
  });
  return found.slice(0, TENANT_ROUTING_LIMIT);
}

export async function loadTenantRoutingRows(ports: TenantRoutingPorts, tenantId: number): Promise<TenantRoutingRow[]> {
  const [models, artifacts] = await Promise.all([
    getCacheVersion(ports.cache, tenantModelsVersionKey(tenantId)),
    getCacheVersion(ports.cache, artifactsVersionKey(tenantId)),
  ]);
  return getOrSetCached(
    ports.cache,
    `tenant_routing_rows:${tenantId}:m${models}:a${artifacts}`,
    async () => promotedRoutingRows(tenantId, await boundedCandidates(ports.candidates, tenantId), ports.evals),
    // A new eval moves no version token; a short TTL bounds how long a fresh pass waits to route.
    { kvTtlSeconds: 120 },
  );
}

/**
 * The rows a run's model decision reads. A failed read is REPORTED and the run routes without
 * tenant models (today's selection) — a routing input must never stop a run.
 */
export function tenantRoutingRowsForRun(ports: TenantRoutingPorts, tenantId: number): Promise<TenantRoutingRow[]> {
  return loadTenantRoutingRows(ports, tenantId).catch(
    reportedFallback([] as TenantRoutingRow[], { source: 'modelArtifacts/tenantRoutingCatalog.ts', operation: 'tenantRoutingRowsForRun', context: { tenantId } }),
  );
}

/** The `own_model.route` recorder for one run's decision, over the injected span sink (`ownModelRouteSpan.ts`). */
export function beginRunRoute(sink: OwnModelSpanSink, tenantId: number): (decision: TenantRouteDecision | undefined) => void {
  return beginOwnModelRoute({ sink, tenantId, defer: (task) => deferPastResponse(task) });
}
