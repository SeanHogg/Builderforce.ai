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
 *   • `gatewaySession`              — is the session behind a JWT still open
 *   • `gatewayBearerPreAuth`        — pre-auth tenant / per-key limit reads for the limiter
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { requestDb } from '../shared/dbHandle';
import { resolveTenantPlan, type TenantPlanSnapshot } from '../tenant/tenantPlanSnapshot';
import { originAllowed, touchTenantApiKey } from './tenantApiKeyService';
import { TenantRole } from '../../domain/shared/types';
import { effectiveTenantRole, type ResolvedMembership } from '../auth/tenantMembership';
import { buildDatabase } from '../../infrastructure/database/connection';
import { loadAgentHostKeyByHash } from '../../infrastructure/auth/agentHostKeyLookup';
import { resolveKeyCached } from '../../infrastructure/auth/keyResolutionCache';
import { verifyJwt } from '../../infrastructure/auth/JwtService';
import { parseMachineSubject } from '../../infrastructure/auth/machineSubject';
import { hashSecret } from '../../infrastructure/auth/HashService';
import { apiKeyPolicyOf } from '../apiWallet/apiKeyPolicy';
import { TenantAccessError, type TenantAccess } from './gatewayAccessTypes';
import { loadTenantApiKeyByHash, keyIsExpired } from './gatewayTenantApiKeyLoader';
import { resolveAdminIssuer, resolveMembership, resolveKeyActingTenant } from './gatewayActingWorkspace';
import { assertLiveSession } from './gatewaySession';

export { TenantAccessError, type TenantAccess } from './gatewayAccessTypes';
export { keyIsExpired } from './gatewayTenantApiKeyLoader';
export { WORKSPACE_HEADER, resolveEditorKeySession } from './gatewayActingWorkspace';
export { resolveBearerTenantId, resolveBearerKeyLimit } from './gatewayBearerPreAuth';

type KeyActor = Pick<TenantAccess, 'userId' | 'role' | 'isSuperadmin' | 'limitsExempt'>;

/**
 * WHO a `bfk_*` key runs as (security review H1/M2). A key NEVER carries platform superadmin
 * authority of its own: the only `isSuperadmin` it can report is its member-creator's LIVE flag,
 * exactly what that person's own JWT reports.
 *   • creator is an active member of the acting workspace → that member: their id, their
 *     CURRENT role (an unparseable stored role → VIEWER), their live flags;
 *   • creator recorded but not a member → only a key MINTED FROM THE ADMIN CONSOLE
 *     (`adminIssued`: the console mints keys for workspaces the admin does not belong to) whose
 *     creator is still a live, unsuspended platform superadmin: it runs as an anonymous
 *     DEVELOPER, NEVER superadmin, with no user id (so no tool re-reads the admin's flag through
 *     it). Any other key — a removed member's (superadmin or not), or an admin key whose creator
 *     was demoted or suspended — is dead;
 *   • no recorded creator (never recorded, or the creator was deleted: the FK is
 *     `on delete set null`) → read-only VIEWER, so a deleted user's key is not revived as
 *     an anonymous DEVELOPER.
 */
async function keyActor(c: Context<HonoEnv>, createdByUserId: string | null, adminIssued: boolean, creator: ResolvedMembership | null): Promise<KeyActor> {
  if (creator) {
    const { isSuperadmin, limitsExempt } = creator;
    return { userId: createdByUserId, role: creator.role ?? TenantRole.VIEWER, isSuperadmin: isSuperadmin === true, limitsExempt: limitsExempt === true };
  }
  if (!createdByUserId) return { userId: null, role: TenantRole.VIEWER, isSuperadmin: false, limitsExempt: false };
  const issuer = await resolveAdminIssuer(c, { createdByUserId, adminIssued });
  if (!issuer) throw new Error('API key creator is no longer an active member of this tenant');
  return { userId: null, role: TenantRole.DEVELOPER, isSuperadmin: false, limitsExempt: issuer.limitsExempt };
}

/**
 * The access every Bearer door returns: who the caller is, "no agent host, no tenant key" unless the
 * door says otherwise, and the acting tenant's plan.
 */
async function grant(
  c: Context<HonoEnv>,
  who: KeyActor & { tenantId: number } & Partial<Omit<TenantAccess, keyof TenantPlanSnapshot>>,
): Promise<TenantAccess> {
  return {
    agentHostId: null, agentHostTokenDailyLimit: null, tenantApiKeyId: null, tenantApiKeyScopes: null,
    ...who,
    ...(await resolveTenantPlan(c.env, who.tenantId)),
  };
}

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

    return grant(c, {
      userId: null, tenantId: agentHost.tenantId, agentHostId: agentHost.id, agentHostTokenDailyLimit: agentHost.tokenDailyLimit,
      role: TenantRole.DEVELOPER, isSuperadmin: false, limitsExempt: false,
    });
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
      id: keyId, tenantId: keyTenantId, allowedOrigins: allowlist, scopes: keyScopes,
      createdByUserId, client: keyClient, adminIssued, defaultBaseline, monthlyBudgetCents, rpm: keyRpm, expiresAt: keyExpiresAt,
    } = resolved.payload as {
      id: string; tenantId: number; allowedOrigins: string[] | null; scopes?: string[] | null;
      createdByUserId?: string | null; client?: string | null; adminIssued?: boolean;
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
    // Who it runs as when the creator is NOT a member (gone, removed, admin-issued): `keyActor`.
    // With `x-builderforce-workspace` the key acts in that workspace instead, as the same
    // creator under THEIR role there (see `resolveKeyActingTenant`).
    const { tenantId: actingTenantId, membership: creator } =
      await resolveKeyActingTenant(c, {
        tenantId: keyTenantId, createdByUserId, scopes: keyScopes, allowedOrigins: allowlist, client: keyClient,
      });

    return grant(c, {
      ...(await keyActor(c, createdByUserId ?? null, adminIssued === true, creator)),
      tenantId: actingTenantId, tenantApiKeyId: keyId, tenantApiKeyScopes: keyScopes ?? null,
      tenantApiKeyAllowedOrigins: allowlist, tenantApiKeyClient: keyClient ?? null,
      apiKey: apiKeyPolicyOf({ id: keyId, client: keyClient ?? null, defaultBaseline, monthlyBudgetCents, rpm: keyRpm }),
    });
  }

  // JWT path: web users and agentHosts that exchanged their API key for a JWT
  const payload = await verifyJwt(token, c.env.JWT_SECRET);
  if (payload.tid == null) {
    throw new Error('Workspace token is required');
  }

  // Service tokens carry no real user: agentHost instances (`agentHost:*`) have no
  // tenant_members row, so they skip the membership check. Decoded through
  // the ONE machine-subject parser rather than re-spelling the prefixes here.
  const isServiceToken = parseMachineSubject(payload.sub) !== null;
  // Join `users.isSuperadmin` into the membership check so we don't depend on
  // the JWT carrying `sa: true`. Old JWTs minted before the `sa` claim was
  // added still grant superadmin bypass — no re-login required. New JWTs that
  // already carry the claim still benefit (the join is one DB round trip the
  // membership check was already paying for).
  // The ONE membership read (see `resolveMembership`): active membership is required,
  // and the superadmin flag and usage-limit exemption are read live, not trusted from the JWT.
  const membership = isServiceToken ? null : await resolveMembership(c, payload.tid, payload.sub);
  if (!isServiceToken && !membership) throw new Error('User is not an active member of this tenant');
  // Least privilege (AUTH-G025): the platform's service accounts (the QA agent) browse the app,
  // they never spend on a model.
  if (membership?.isService === true) throw new Error('Service accounts cannot use the LLM gateway');

  // A person's session must still be open. Read beside the plan, so it adds no wait of its own.
  const [access] = await Promise.all([grant(c, {
    userId: isServiceToken ? null : payload.sub,
    tenantId: payload.tid,
    // The LOWER of the token's claim and the membership NOW, as authMiddleware does, so a
    // demotion bites on the next gateway call (service tokens have no membership row).
    // A member whose stored role does not parse gets the least privilege, VIEWER — not the
    // token's claim, which is what `effectiveTenantRole` (shared with authMiddleware) keeps.
    role: membership
      ? membership.role === null ? TenantRole.VIEWER : effectiveTenantRole(payload.role, membership.role)
      : payload.role,
    // `users.isSuperadmin` (joined into the membership query above) is the
    // sole source of truth — fresh on every call, instant revocation.
    // Service tokens (agentHost) are never superadmin.
    isSuperadmin: membership?.isSuperadmin === true,
    limitsExempt: membership?.limitsExempt === true,
  }), membership ? assertLiveSession(c.env, requestDb(c), payload) : undefined]);
  return access;
}
