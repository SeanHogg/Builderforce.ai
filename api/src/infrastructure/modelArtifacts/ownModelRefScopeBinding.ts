/**
 * The database edge of the Evermind vendor's tenant check and cloud serve span
 * (`application/modelArtifacts/ownModelRefScope.ts`) for one proxy: the `model_artifacts` prefix
 * lookup through the canonical read-through cache (versioned per tenant, so a stored or discarded
 * artifact is seen on the next call), the span table, and `deferPastResponse` so a span write
 * never holds the answer.
 *
 * The database handle is built lazily, only when a ref needs the lookup: a ref whose layout
 * names the caller's tenant is decided with no I/O at all.
 */
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../database/connection';
import { getCacheVersion, getOrSetCached } from '../cache/readThroughCache';
import { ArtifactDbRepository } from './artifactDbRepository';
import { OwnModelSpanDbSink } from './ownModelSpanDbSink';
import { deferPastResponse } from '../../application/shared/requestScope';
import { artifactsVersionKey } from '../../application/modelArtifacts/artifactReads';
import { ownModelRefScope, type OwnModelRefScope } from '../../application/modelArtifacts/ownModelRefScope';

/** The env slice the binding reads; a proxy env without a database still checks layouts. */
type ScopeEnv = Partial<Pick<Env, 'NEON_DATABASE_URL' | 'AUTH_CACHE_KV' | 'CACHE_L2_KV'>>;

export function ownModelRefScopeFor(env: ScopeEnv, tenantId: number | null): OwnModelRefScope {
  const hasDb = typeof env.NEON_DATABASE_URL === 'string' && env.NEON_DATABASE_URL.length > 0;
  if (!hasDb || tenantId == null) return ownModelRefScope({ tenantId });
  let db: Db | undefined;
  const dbOf = (): Db => (db ??= buildDatabase(env as Env));
  const cacheEnv = env as Env;
  return ownModelRefScope({
    tenantId,
    findByPrefix: async (t, prefix) => {
      const version = await getCacheVersion(cacheEnv, artifactsVersionKey(t));
      return getOrSetCached(
        cacheEnv,
        `model_artifacts:prefix:${t}:${prefix}:v:${version}`,
        async () => {
          const artifact = await new ArtifactDbRepository(dbOf()).findByPrefix(t, prefix);
          return artifact ? { traceId: artifact.traceId } : null;
        },
        { kvTtlSeconds: 300 },
      );
    },
    spans: { write: (t, span) => new OwnModelSpanDbSink(dbOf()).write(t, span) },
    defer: (task) => deferPastResponse(task),
  });
}
