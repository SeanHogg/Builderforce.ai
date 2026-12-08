/**
 * Pre-auth reads of a request's Bearer credential for the rate limiter (it runs before the
 * route's own `requireTenantAccess`): the tenant to throttle under and the per-key limit.
 * Carved out of `gatewayAccess`. Both never throw.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { buildDatabase } from '../../infrastructure/database/connection';
import { loadAgentHostKeyByHash } from '../../infrastructure/auth/agentHostKeyLookup';
import { resolveKeyCached } from '../../infrastructure/auth/keyResolutionCache';
import { verifyJwt, isTokenRejection } from '../../infrastructure/auth/JwtService';
import { hashSecret } from '../../infrastructure/auth/HashService';
import { apiKeyPolicyOf } from '../apiWallet/apiKeyPolicy';
import { loadTenantApiKeyByHash } from './gatewayTenantApiKeyLoader';
import { requestedWorkspace, resolveKeyActingTenant, type ActingKey } from './gatewayActingWorkspace';

/**
 * Resolve JUST the tenant id from a request's Bearer credential, for pre-auth
 * gating (the rate-limit middleware runs before the route's own
 * {@link requireTenantAccess}). Reuses the SAME `resolveKeyCached` cache + the
 * SAME loaders as the full auth path, so no parallel resolver and no divergent
 * cache value. Machine keys (`bfa_*`/`clk_*`/`bfk_*`) and web/service JWTs all
 * resolve to a tenant id; anonymous or unresolvable callers return null and fall
 * through un-throttled (public ingest paths rely on this). Never throws.
 */
export async function resolveBearerTenantId(c: Context<HonoEnv>): Promise<number | null> {
  const authHeader = c.req.header('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (c.req.query('token') ?? '');
  if (!token) return null;
  try {
    if (token.startsWith('bfa_') || token.startsWith('clk_')) {
      const keyHash = await hashSecret(token);
      const resolved = await resolveKeyCached(c.env, 'clk', keyHash, () => loadAgentHostKeyByHash(buildDatabase(c.env), keyHash));
      return resolved.ok ? Number((resolved.payload as { tenantId: number }).tenantId) : null;
    }
    if (token.startsWith('bfk_')) {
      const keyHash = await hashSecret(token);
      const resolved = await resolveKeyCached(c.env, 'bfk', keyHash, () => loadTenantApiKeyByHash(c.env, keyHash));
      if (!resolved.ok) return null;
      const key = resolved.payload as ActingKey;
      // The common case (no workspace override) needs no membership read.
      if (requestedWorkspace(c, Number(key.tenantId)) === null) return Number(key.tenantId);
      // Same resolver as requireTenantAccess; a rejected workspace header falls back to
      // the key's tenant here (the route's own auth then returns the 403).
      return resolveKeyActingTenant(c, key).then((acting) => acting.tenantId, () => Number(key.tenantId));
    }
    // `allowAudience`: a scoped (`aud`) token must still be throttled under its tenant. This
    // only SELECTS the tenant to rate-limit; it grants no access (authMiddleware enforces that).
    // An unverifiable JWT is the caller's mistake, not an outage: no tenant to throttle, nothing to report.
    let payload: Awaited<ReturnType<typeof verifyJwt>> | null = null;
    try { payload = await verifyJwt(token, c.env.JWT_SECRET, { allowAudience: true }); } catch (error) {
      if (isTokenRejection(error)) return null; // a refused token; a server fault falls to the reporting catch below
      throw error;
    }
    return typeof payload?.tid === 'number' ? payload.tid : null;
  } catch (error) { /* fail open (the route's own auth still runs), but a key-lookup outage must be visible */
    reportCaughtError(error, { source: 'application/llm/gatewayAccess.ts', operation: 'resolveBearerTenantId', level: 'warning' });
    return null;
  }
}

/**
 * The per-key request limit of a `bfk_*` bearer, for the rate limiter that runs before auth:
 * the key's id and its own `rpm`, or null (not a key, an unresolvable key, or one with no
 * `rpm`). Same cached resolver as the full auth path — no extra round-trip. Never throws.
 */
export async function resolveBearerKeyLimit(c: Context<HonoEnv>): Promise<{ keyId: string; rpm: number } | null> {
  try {
    const authHeader = c.req.header('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token.startsWith('bfk_')) return null;
    const keyHash = await hashSecret(token);
    const resolved = await resolveKeyCached(c.env, 'bfk', keyHash, () => loadTenantApiKeyByHash(c.env, keyHash));
    if (!resolved.ok) return null;
    const key = resolved.payload as { id: string; client?: string | null; rpm?: number | null };
    const policy = apiKeyPolicyOf({ id: key.id, client: key.client ?? null, rpm: key.rpm ?? null });
    return policy?.rpm ? { keyId: key.id, rpm: policy.rpm } : null;
  } catch (error) { /* fail open (no per-key limit this request), but a key-lookup outage must be visible */
    reportCaughtError(error, { source: 'application/llm/gatewayAccess.ts', operation: 'resolveBearerKeyLimit', level: 'warning' });
    return null;
  }
}
