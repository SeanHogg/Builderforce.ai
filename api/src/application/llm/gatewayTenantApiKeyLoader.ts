/**
 * The DB read behind `bfk_*` gateway auth — a tenant API key → its cached auth envelope.
 * Carved out of `gatewayAccess`.
 */
import { eq } from 'drizzle-orm';
import type { HonoEnv } from '../../env';
import { tenantApiKeyHashIs } from './tenantApiKeyLookup';
import { scopesOfKeyRow } from './tenantApiKeyService';
import { coerceStringArrayOrNull } from '../../domain/shared/jsonColumn';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { tenantApiKeys } from '../../infrastructure/database/schema';
import type { ResolvedKey } from '../../infrastructure/auth/keyResolutionCache';

/**
 * DB loader for a tenant API key (`bfk_*`) → its cached auth envelope. Shared by
 * {@link requireTenantAccess} and {@link resolveBearerTenantId} for the same
 * cache-shape reason as `loadAgentHostKeyByHash` (infrastructure/auth/agentHostKeyLookup).
 */
export async function loadTenantApiKeyByHash(env: HonoEnv['Bindings'], keyHash: string): Promise<ResolvedKey> {
  return loadTenantApiKey(buildDatabase(env), { keyHash });
}

/** The ONE key-row read behind gateway auth: by secret hash, or by id (a JWT's `kid`). */
export async function loadTenantApiKey(db: Db, lookup: { keyHash: string } | { id: string }): Promise<ResolvedKey> {
  const [r] = await db
    .select({
      id:              tenantApiKeys.id,
      tenantId:        tenantApiKeys.tenantId,
      revokedAt:       tenantApiKeys.revokedAt,
      allowedOrigins:  tenantApiKeys.allowedOrigins,
      scopesJson:      tenantApiKeys.scopesJson,
      // No creator superadmin flag is cached here: this entry lives for up to a year, and a
      // key never carries superadmin authority of its own (security review H1). The gateway
      // reads the creator's standing LIVE (`keyActor` in gatewayAccess).
      // ── THE KEY ACTS AS ITS CREATOR ─────────────────────────────────────────────
      // A `bfk_*` key is a person's editor credential: the device sign-in mints one for
      // the signed-in member, and `/auth/tenant-api-key-token` already exchanges it for a
      // session AS that member. Yet the gateway auth path resolved every such key to an
      // anonymous DEVELOPER, so a platform tool the VS Code chat replayed through
      // `/v1/mcp/call` ran as a role its owner never held. Measured on chat #103: the
      // workspace OWNER, directing the agent from the editor, asked it to coordinate a
      // ticket and was answered `403 manager role required` — by their own workspace.
      // Only the creator's ID lives in this long-lived entry (it never changes). Their
      // ROLE is resolved per request through the short-TTL membership resolver the JWT
      // path uses ({@link resolveMembership}), so a demotion or removal takes effect
      // within its self-heal window rather than the year this entry may live.
      createdByUserId: tenantApiKeys.createdByUserId,
      // Which device-flow app the key was issued to — only an editor key may re-scope to
      // another workspace (see `resolveKeyActingTenant`).
      client: tenantApiKeys.client,
      // Minted from the admin console: the ONLY key a non-member creator may vouch for (`keyActor`).
      // Set ONCE, at mint (or by migration 1415's one-time backfill), and never changed — so the
      // long-lived entry may carry it. It is never back-filled after the deploy window: an admin key
      // the old Worker minted in that window stays unmarked and is refused (fail-closed); the admin
      // re-mints it.
      adminIssued: tenantApiKeys.adminIssued,
      // The API-key policy (default router baseline, monthly budget, per-key rpm) and expiry.
      defaultBaseline: tenantApiKeys.defaultBaseline,
      monthlyBudgetCents: tenantApiKeys.monthlyBudgetCents,
      rpm: tenantApiKeys.rpm,
      expiresAt: tenantApiKeys.expiresAt,
    })
    .from(tenantApiKeys)
    .where('keyHash' in lookup ? tenantApiKeyHashIs(lookup.keyHash) : eq(tenantApiKeys.id, lookup.id))
    .limit(1);
  if (!r || r.revokedAt) return { ok: false, reason: 'Invalid or revoked tenant API key' };
  if (keyIsExpired(r.expiresAt)) return { ok: false, reason: 'Expired tenant API key' };
  // Pre-resolve allowedOrigins + scopes so a cache hit doesn't have to. `allowed_origins`
  // is a jsonb column typed `string[]`, so it arrives parsed — routed through the ONE
  // shared coercer (which tolerates both the parsed array and a legacy stringified row)
  // rather than a second private JSON.parse that only handled the legacy shape.
  const allowlist: string[] | null = coerceStringArrayOrNull(r.allowedOrigins);
  return {
    ok: true,
    payload: {
      id: r.id, tenantId: r.tenantId, allowedOrigins: allowlist, scopes: scopesOfKeyRow(r),
      createdByUserId: r.createdByUserId ?? null,
      client: r.client ?? null,
      adminIssued: r.adminIssued === true,
      defaultBaseline: r.defaultBaseline ?? null,
      monthlyBudgetCents: r.monthlyBudgetCents ?? null,
      rpm: r.rpm ?? null,
      // ISO so the cached envelope stays JSON; re-checked on every hit (a cached key still expires).
      expiresAt: r.expiresAt ? new Date(r.expiresAt).toISOString() : null,
    },
  };
}

/** Is a key's expiry in the past? A key with no expiry never lapses. */
export function keyIsExpired(expiresAt: Date | string | null | undefined, now: number = Date.now()): boolean {
  if (!expiresAt) return false;
  const at = new Date(expiresAt).getTime();
  return Number.isFinite(at) && at <= now;
}
