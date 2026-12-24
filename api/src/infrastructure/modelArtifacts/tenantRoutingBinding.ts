/**
 * The database edge of tenant model routing: the candidate read (`tenant_models` ⋈
 * `model_artifacts`), the eval reader and the span table, composed into the application's
 * ports (`application/modelArtifacts/tenantRoutingCatalog.ts`), for a cloud run and for the
 * gateway completion seed.
 */
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../database/connection';
import { modelArtifacts, tenantModels } from '../database/schema';
import { parseJsonObject } from '../../domain/shared/json';
import {
  beginRunRoute,
  tenantRoutingRowsForRun,
  type TenantRoutingCandidate,
  type TenantRoutingCandidateReader,
  type TenantRoutingPorts,
} from '../../application/modelArtifacts/tenantRoutingCatalog';
import type { TenantRoutingRow } from '../../application/modelArtifacts/tenantRoutingRows';
import type { TenantRouteDecision } from '../../application/modelArtifacts/tenantRouteDecision';
import type { TenantSeedRouting } from '../../application/llm/tenantSeedRows';
import { ModelEvalDbRepository } from './modelEvalDbRepository';
import { OwnModelSpanDbSink } from './ownModelSpanDbSink';

/** A tenant's registered models that name one of its artifacts. */
export class TenantRoutingCandidateDbReader implements TenantRoutingCandidateReader {
  constructor(private readonly db: Db) {}

  async candidatesFor(tenantId: number): Promise<TenantRoutingCandidate[]> {
    const hits = await this.db
      .select({
        slug: tenantModels.slug,
        params: tenantModels.params,
        artifactId: modelArtifacts.id,
        format: modelArtifacts.format,
        r2Prefix: modelArtifacts.r2Prefix,
        traceId: modelArtifacts.traceId,
        datasetId: modelArtifacts.sourceDatasetId,
      })
      .from(tenantModels)
      .innerJoin(modelArtifacts, and(eq(modelArtifacts.id, tenantModels.artifactId), eq(modelArtifacts.tenantId, tenantModels.tenantId)))
      .where(and(eq(tenantModels.tenantId, tenantId), isNotNull(tenantModels.artifactId)));
    return hits.map((hit) => ({
      slug: hit.slug,
      params: parseJsonObject(hit.params),
      artifact: { id: hit.artifactId, format: hit.format, r2Prefix: hit.r2Prefix, traceId: hit.traceId },
      datasetId: hit.datasetId,
    }));
  }
}

export function tenantRoutingPortsFor(env: Env, db: Db): TenantRoutingPorts {
  return { cache: env, candidates: new TenantRoutingCandidateDbReader(db), evals: new ModelEvalDbRepository(db) };
}

/** A cloud run's routing rows (reported fallback to none). */
export function routingRowsForRun(env: Env, db: Db, tenantId: number): Promise<TenantRoutingRow[]> {
  return tenantRoutingRowsForRun(tenantRoutingPortsFor(env, db), tenantId);
}

/** A cloud run's `own_model.route` recorder, over the span table. */
export function routeRecorderFor(db: Db, tenantId: number): (decision: TenantRouteDecision | undefined) => void {
  return beginRunRoute(new OwnModelSpanDbSink(db), tenantId);
}

/**
 * The gateway completion seed's binding of the SAME two functions a cloud run uses (rows +
 * route span), for one tenant. Lazy: nothing is read until a seed asks (a role-bearing,
 * non-strict call — `tenantSeedRows.ts`), and the rows read is the KV-cached loader.
 */
export function tenantSeedRouting(env: Env, tenantId: number): TenantSeedRouting {
  return {
    rows: () => routingRowsForRun(env, buildDatabase(env), tenantId),
    beginRoute: () => routeRecorderFor(buildDatabase(env), tenantId),
  };
}
