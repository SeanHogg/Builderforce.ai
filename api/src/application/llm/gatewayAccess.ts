/**
 * Gateway authentication — WHO is calling the LLM gateway, as a {@link TenantAccess}.
 *
 * Carved out of `presentation/routes/llmRoutes.ts`, where the credential loaders,
 * the membership read and the three Bearer doors (`bfa_*`/`clk_*` agent-host keys,
 * `bfk_*` tenant API keys, and web/service JWTs) ran SQL and KV reads inline in the
 * presentation layer. They live here so a route only ever asks "who is this?" and
 * never reaches into `infrastructure/` to answer it.
 *
 * The presentation layer re-exports {@link requireTenantAccess},
 * {@link resolveBearerTenantId}, {@link TenantAccess} and {@link TenantAccessError}
 * from `presentation/routes/llmRoutes.ts`, so no importer changed.
 *
 * This module keeps the three Bearer doors; the rest lives in modules named for their job:
 *   • `gatewayAccessTypes`          — `TenantAccess`, `TenantAccessError`
 *   • `gatewayTenantApiKeyLoader`   — the `bfk_*` key-row read, `keyIsExpired`
 *   • `gatewayActingWorkspace`      — membership read, workspace header, acting tenant
 *   • `gatewayBearerPreAuth`        — pre-auth tenant / per-key limit reads for the limiter
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { requestDb } from '../shared/dbHandle';
import { resolveTenantPlan } from '../tenant/tenantPlanSnapshot';
import { originAllowed, touchTenantApiKey } from './tenantApiKeyService';
import { TenantRole } from '../../domain/shared/types';
import { buildDatabase } from '../../infrastructure/database/connection';
import { loadAgentHostKeyByHash } from '../../infrastructure/auth/agentHostKeyLookup';
import { resolveKeyCached } from '../../infrastructure/auth/keyResolutionCache';
import { verifyJwt, signJwt } from '../../infrastructure/auth/JwtService';
import { parseMachineSubject } from '../../infrastructure/auth/machineSubject';
import { hashSecret } from '../../infrastructure/auth/HashService';
import { apiKeyPolicyOf } from '../apiWallet/apiKeyPolicy';
import { TenantAccessError, type TenantAccess } from './gatewayAccessTypes';
import { loadTenantApiKeyByHash, keyIsExpired } from './gatewayTenantApiKeyLoader';
import { resolveMembership, resolveKeyActingTenant } from './gatewayActingWorkspace';

export { TenantAccessError, type TenantAccess } from './gatewayAccessTypes';
export { keyIsExpired } from './gatewayTenantApiKeyLoader';
export { WORKSPACE_HEADER, resolveEditorKeySession } from './gatewayActingWorkspace';
export { resolveBearerTenantId, resolveBearerKeyLimit } from './gatewayBearerPreAuth';

export async function requireTenantAccess(c: Context<HonoEnv>): Promise<TenantAccess> {
  const authHeader = c.req.header('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Missing or malformed Authorization header');
  }

  const token = authHeader.slice(7);

  // BuilderForce Agent API key path: agent instances send their raw key directly
  // as the Bearer token rather than exchanging it for a JWT first. New keys are
  // `bfa_*`; legacy `clk_*` keys (retired "claw" brand) are still accepted.
  if (token.startsWith('bfa_') || token.startsWith('clk_')) {
    const keyHash = await hashSecret(token);

    const resolved = await resolveKeyCached(c.env, 'clk', keyHash, () => loadAgentHostKeyByHash(buildDatabase(c.env), keyHash));

    if (!resolved.ok) throw new Error(resolved.reason);
    const agentHost = resolved.payload as { id: number; tenantId: number; tokenDailyLimit: number | null };

    return {
      userId: null,
      tenantId: agentHost.tenantId,
      agentHostId: agentHost.id,
      agentHostTokenDailyLimit: agentHost.tokenDailyLimit,
      tenantApiKeyId: null,
      tenantApiKeyScopes: null,
      role: TenantRole.DEVELOPER,
      isSuperadmin: false,
      limitsExempt: false,
      ...(await resolveTenantPlan(c.env, agentHost.tenantId)),
    };
  }

  // Tenant API key path (bfk_*): self-service tenant credential issued from
  // the portal; gateway-only. No agentHost context — plan-level cap still applies.
  if (token.startsWith('bfk_')) {
    const keyHash = await hashSecret(token);

    // KV-cached lookup: ~1ms hit, ~30-80ms miss. Cache entry covers everything
    // the auth path needs (id, tenantId, allowedOrigins, revoked flag) so a hit
    // requires zero DB calls. Falls through to DB when AUTH_CACHE_KV is unbound.
    const resolved = await resolveKeyCached(c.env, 'bfk', keyHash, () => loadTenantApiKeyByHash(c.env, keyHash));

    if (!resolved.ok) throw new Error(resolved.reason);
    const {
      id: keyId, tenantId: keyTenantId, allowedOrigins: allowlist, scopes: keyScopes, isSuperadmin: keyIsSuperadmin,
      createdByUserId, client: keyClient, defaultBaseline, monthlyBudgetCents, rpm: keyRpm, expiresAt: keyExpiresAt,
    } = resolved.payload as {
      id: string; tenantId: number; allowedOrigins: string[] | null; scopes?: string[] | null; isSuperadmin?: boolean;
      createdByUserId?: string | null; client?: string | null;
      defaultBaseline?: string | null; monthlyBudgetCents?: number | null; rpm?: number | null; expiresAt?: string | null;
    };
    // A cached envelope outlives the key's expiry: re-check on every hit.
    if (keyIsExpired(keyExpiresAt)) throw new Error('Expired tenant API key');

    // Origin allowlist enforcement (single source: tenantApiKeyService.originAllowed).
    const origin = c.req.header('Origin') ?? null;
    if (!originAllowed(allowlist, origin)) {
      throw new TenantAccessError(
        403,
        'origin_not_authorized',
        `Origin '${origin}' is not authorized for this tenant API key. ` +
        `This key is server-only — to use it from a browser, register the origin in the portal under Settings → API keys.`,
      );
    }

    // Throttled (once per KEY_LAST_USED_THROTTLE_MS per key) — never an UPDATE per call.
    c.executionCtx.waitUntil(
      touchTenantApiKey(requestDb(c), keyId).catch((error) => { /* never let bookkeeping fail the request */
        reportCaughtError(error, { source: 'application/llm/gatewayAccess.ts', operation: 'requireTenantAccess' });
      }),
    );

    // The key acts as the member who minted it (see `loadTenantApiKeyByHash`): their id
    // and their CURRENT role in this workspace, from the short-TTL membership resolver.
    // A key whose creator is gone, or who is no longer an active member, keeps the
    // anonymous DEVELOPER floor it always had.
    // With `x-builderforce-workspace` the key acts in that workspace instead, as the same
    // creator under THEIR role there (see `resolveKeyActingTenant`).
    const { tenantId: actingTenantId, membership: creator } =
      await resolveKeyActingTenant(c, {
        tenantId: keyTenantId, createdByUserId, scopes: keyScopes, allowedOrigins: allowlist, client: keyClient,
      });

    return {
      userId: creator ? createdByUserId ?? null : null,
      tenantId: actingTenantId,
      agentHostId: null,
      agentHostTokenDailyLimit: null,
      tenantApiKeyId: keyId,
      tenantApiKeyScopes: keyScopes ?? null,
      apiKey: apiKeyPolicyOf({ id: keyId, client: keyClient ?? null, defaultBaseline, monthlyBudgetCents, rpm: keyRpm }),
      role: creator?.role ?? TenantRole.DEVELOPER,
      // The creator's LIVE flag wins when their membership is known; the key's cached flag
      // (stale for up to a year) only backs the no-creator floor, in the key's OWN tenant.
      isSuperadmin: creator ? creator.isSuperadmin === true : keyIsSuperadmin === true,
      // Same split for the usage-limit exemption: the creator's live verdict, else the default
      // rule over the key's cached flag (the key row does not carry the admin override).
      limitsExempt: creator ? creator.limitsExempt === true : keyIsSuperadmin === true,
      ...(await resolveTenantPlan(c.env, actingTenantId)),
    };
  }

  // JWT path: web users and agentHosts that exchanged their API key for a JWT
  const payload = await verifyJwt(token, c.env.JWT_SECRET);
  if (payload.tid == null) {
    throw new Error('Workspace token is required');
  }

  // Service tokens carry no real user: agentHost instances (`agentHost:*`) and short-lived
  // embed-session tokens (`embed:*`) minted server-to-server from a bfk_* key.
  // Neither has a tenant_members row, so both skip the membership check. Decoded through
  // the ONE machine-subject parser rather than re-spelling the prefixes here.
  const isServiceToken = parseMachineSubject(payload.sub) !== null;
  // Join `users.isSuperadmin` into the membership check so we don't depend on
  // the JWT carrying `sa: true`. Old JWTs minted before the `sa` claim was
  // added still grant superadmin bypass — no re-login required. New JWTs that
  // already carry the claim still benefit (the join is one DB round trip the
  // membership check was already paying for).
  let dbIsSuperadmin = false;
  let dbLimitsExempt = false;
  if (!isServiceToken) {
    // The ONE membership read (see `resolveMembership`): active membership is required,
    // and the superadmin flag is read live rather than trusted from the JWT.
    const membership = await resolveMembership(c, payload.tid, payload.sub);
    if (!membership) throw new Error('User is not an active member of this tenant');
    dbIsSuperadmin = membership.isSuperadmin;
    dbLimitsExempt = membership.limitsExempt;
  }

  return {
    userId: isServiceToken ? null : payload.sub,
    tenantId: payload.tid,
    agentHostId: null,
    agentHostTokenDailyLimit: null,
    tenantApiKeyId: null,
    tenantApiKeyScopes: null,
    role: payload.role,
    // `users.isSuperadmin` (joined into the membership query above) is the
    // sole source of truth — fresh on every call, instant revocation.
    // Service tokens (agentHost / embed) are never superadmin.
    isSuperadmin: !isServiceToken && dbIsSuperadmin,
    // The plan usage-limit exemption, from the same membership read (service tokens: never).
    limitsExempt: !isServiceToken && dbLimitsExempt,
    ...(await resolveTenantPlan(c.env, payload.tid)),
  };
}

/**
 * Mint the SHORT-LIVED tenant-scoped relay JWT `POST /v1/embed-session` hands back.
 * Its `sub` is `embed:<keyId>`, which {@link requireTenantAccess} recognises as a
 * service token (no tenant_members row required).
 */
export function mintEmbedSessionToken(
  env: HonoEnv['Bindings'],
  tenantApiKeyId: string,
  tenantId: number,
  ttlSeconds: number,
): Promise<string> {
  return signJwt(
    { sub: `embed:${tenantApiKeyId}`, tid: tenantId, role: TenantRole.DEVELOPER },
    env.JWT_SECRET,
    ttlSeconds,
  );
}
