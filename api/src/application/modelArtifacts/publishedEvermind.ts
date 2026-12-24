/**
 * The published Evermind model behind a Studio slug (`/api/studio/models/:slug/*`): the ONE
 * resolution every `:slug` handler of that surface shares, so a row pointed at another tenant's
 * prefix can never be tested, benchmarked, exported or rolled back from. It reads as absent.
 *
 * {@link resolvePublishedEvermind} is the rule over two ports: the tenant-model resolve and
 * `OwnModelRefScope.owns`. {@link publishedEvermindDeps} binds them to one request, so the routes
 * hold no infrastructure.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { ownModelRefScopeFor } from '../../infrastructure/modelArtifacts/ownModelRefScopeBinding';
import { sha256Hex } from '../../domain/shared/hash';
import { resolveTenantModel, TENANT_MODEL_REF_PREFIX, type ResolvedTenantModel } from '../llm/tenantModelService';
import { benchmarkEvermind } from '../llm/evermindRuntime';
import { evermindRefOf } from './ownedEvermindRef';
import type { OwnModelRefScope } from './ownModelRefScope';

/** A published Evermind model: the tenant model row and its immutable R2 ref. */
export interface PublishedEvermind {
  tm: ResolvedTenantModel & { baseModel: string };
  ref: string;
}

/** The tenant-bound ports the resolution reads. */
export interface PublishedEvermindDeps {
  /** The caller's tenant model behind a slug, or null. */
  resolve(slug: string): Promise<ResolvedTenantModel | null>;
  /** Whether an Evermind ref names the caller's own weights. */
  scope: Pick<OwnModelRefScope, 'owns'>;
}

/**
 * The tenant's published Evermind model behind `slug`, or null when there is none, it is not an
 * Evermind model, or its weights are not the tenant's own.
 */
export async function resolvePublishedEvermind(deps: PublishedEvermindDeps, slug: string): Promise<PublishedEvermind | null> {
  const tm = await deps.resolve(slug);
  const ref = evermindRefOf(tm?.baseModel);
  if (!tm || ref === null) return null;
  if (!(await deps.scope.owns(ref))) return null;
  return { tm: tm as PublishedEvermind['tm'], ref };
}

/** The ports for one request's tenant: the cached tenant-model resolve and the tenant's ref scope. */
export function publishedEvermindDeps(env: Env, db: Db, tenantId: number): PublishedEvermindDeps {
  return {
    resolve: (slug) => resolveTenantModel(env, db, tenantId, `${TENANT_MODEL_REF_PREFIX}${slug}`),
    scope: ownModelRefScopeFor(env, tenantId),
  };
}

/** {@link resolvePublishedEvermind} bound to one request. */
export function publishedEvermind(env: Env, db: Db, tenantId: number, slug: string): Promise<PublishedEvermind | null> {
  return resolvePublishedEvermind(publishedEvermindDeps(env, db, tenantId), slug);
}

/**
 * The held-out benchmark of a published ref, read-through cached. The ref is immutable and the
 * corpus hash makes the key content-addressed, so (ref, corpus, topK) fully determines the result:
 * no invalidation is needed.
 */
export async function cachedEvermindBenchmark(
  env: Env,
  uploads: Parameters<typeof benchmarkEvermind>[0],
  ref: string,
  corpus: string,
  topK: number,
): Promise<Awaited<ReturnType<typeof benchmarkEvermind>>> {
  return getOrSetCached(
    env,
    `evermind_bench:${ref}:${await sha256Hex(`${topK}\n${corpus}`)}`,
    () => benchmarkEvermind(uploads, ref, corpus, { topK }),
    { kvTtlSeconds: 600 },
  );
}
