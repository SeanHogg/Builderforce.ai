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

/** The most models one tenant routes (promoted, with a place to run): the last updated win, and a cut is reported. Also the page size. */
export const TENANT_ROUTING_LIMIT = 200;

/** The most pages (so 1 000 role-opted models) one load judges to find them: the bound on its reads, whatever the tenant holds. */
export const TENANT_ROUTING_MAX_PAGES = 5;

/** Where a page ended: the last model's update time, as the database prints it, and the ids already read at that time. */
export interface TenantRoutingCursor {
  updatedAt: string;
  ids: string[];
}

export interface TenantRoutingPage {
  candidates: TenantRoutingCandidate[];
  /** Where the next page starts; null when there is no further model. */
  next: TenantRoutingCursor | null;
}

/** The read of a tenant's ROLE-OPTED models that name an artifact, the last updated first, `limit` at a time (the port the edge implements). */
export interface TenantRoutingCandidateReader {
  candidatesFor(tenantId: number, limit: number, after?: TenantRoutingCursor | null): Promise<TenantRoutingPage>;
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

/**
 * The tenant's first {@link TENANT_ROUTING_LIMIT} rows. The limit counts models that ROUTE, so one that is
 * unpromoted or has no dataset takes no place: candidates are judged a page at a time (the gate decides, not
 * the query) until the limit is met, no model is left, or {@link TENANT_ROUTING_MAX_PAGES} were read.
 * Usually one page. Stopping with models left over is reported once per load, never silent.
 */
async function boundedRoutingRows({ candidates, evals }: TenantRoutingPorts, tenantId: number): Promise<TenantRoutingRow[]> {
  const rows: TenantRoutingRow[] = [];
  let next: TenantRoutingCursor | null = null;
  let pages = 0;
  do {
    const page: TenantRoutingPage = await candidates.candidatesFor(tenantId, TENANT_ROUTING_LIMIT, next);
    rows.push(...await promotedRoutingRows(tenantId, page.candidates, evals));
    pages += 1;
    next = page.next;
  } while (next && rows.length < TENANT_ROUTING_LIMIT && pages < TENANT_ROUTING_MAX_PAGES);
  const kept = rows.slice(0, TENANT_ROUTING_LIMIT);
  if (next || kept.length < rows.length) {
    reportCaughtError(new Error(`tenant ${tenantId} has more role-opted models than one load routes or judges; the ones updated longest ago do not route`), {
      source: 'modelArtifacts/tenantRoutingCatalog.ts',
      operation: 'routingLimit',
      context: { tenantId, pages, kept: kept.length },
      level: 'warning',
    });
  }
  return kept;
}

export async function loadTenantRoutingRows(ports: TenantRoutingPorts, tenantId: number): Promise<TenantRoutingRow[]> {
  const [models, artifacts] = await Promise.all([
    getCacheVersion(ports.cache, tenantModelsVersionKey(tenantId)),
    getCacheVersion(ports.cache, artifactsVersionKey(tenantId)),
  ]);
  return getOrSetCached(
    ports.cache,
    `tenant_routing_rows:${tenantId}:m${models}:a${artifacts}`,
    () => boundedRoutingRows(ports, tenantId),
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
