/**
 * The database edge of tenant model routing: the candidate read (`tenant_models` ⋈
 * `model_artifacts`), the eval reader and the span table, composed into the application's
 * ports (`application/modelArtifacts/tenantRoutingCatalog.ts`), for a cloud run and for the
 * gateway completion seed.
 */
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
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

/**
 * A model opted into roles: `params.roles` is a list, or the params are a JSON string (`parseJsonObject`
 * reads both); `tenantModelRoles` decides which roles count. The SAME expression is the predicate of
 * `idx_tenant_models_routable` (1431), so the read below starts at the opted-in models: any number of
 * others, however recently updated, neither costs a row nor takes a place in the limit.
 */
const optedIntoRoles = sql`(jsonb_typeof(${tenantModels.params} -> 'roles') = 'array' OR jsonb_typeof(${tenantModels.params}) = 'string')`;

/** A tenant's role-opted models that name one of its artifacts, the last updated first. */
export class TenantRoutingCandidateDbReader implements TenantRoutingCandidateReader {
  constructor(private readonly db: Db) {}

  async candidatesFor(tenantId: number, limit: number): Promise<TenantRoutingCandidate[]> {
    // Limited before the join, so it stops at the index's first rows.
    const opted = this.db
      .select({ slug: tenantModels.slug, params: tenantModels.params, artifactId: tenantModels.artifactId, tenantId: tenantModels.tenantId, updatedAt: tenantModels.updatedAt })
      .from(tenantModels)
      .where(and(eq(tenantModels.tenantId, tenantId), isNotNull(tenantModels.artifactId), optedIntoRoles))
      .orderBy(desc(tenantModels.updatedAt))
      .limit(limit)
      .as('opted');
    const hits = await this.db
      .select({
        slug: opted.slug,
        params: opted.params,
        artifactId: modelArtifacts.id,
        format: modelArtifacts.format,
        r2Prefix: modelArtifacts.r2Prefix,
        traceId: modelArtifacts.traceId,
        datasetId: modelArtifacts.sourceDatasetId,
      })
      .from(opted)
      .innerJoin(modelArtifacts, and(eq(modelArtifacts.id, opted.artifactId), eq(modelArtifacts.tenantId, opted.tenantId)))
      .orderBy(desc(opted.updatedAt));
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
