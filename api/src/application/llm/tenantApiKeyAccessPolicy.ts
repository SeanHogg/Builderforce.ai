/**
 * Tenant API key (bfk_*) access policy — the scope vocabulary, the scope predicates and
 * the origin allowlist check. Carved out of `tenantApiKeyService`.
 */
import { storedScopes, hasScope as sharedHasScope } from '../shared/scopeList';
import { isDeviceClient } from '@builderforce/creation-canvas-contract';

// ─────────────────────────────────────────────────────────────────────────────
// Endpoint scopes — single source of truth for the per-scope service-token model
// (migration 0070). A key with NULL/empty scopes is UNRESTRICTED (full tenant
// access — the legacy LLM-gateway keys); a key with a non-empty scope list is
// limited to exactly those scopes. Used by the channel-3 cross-domain seams.
// ─────────────────────────────────────────────────────────────────────────────

// Inbound scopes — granted to keys the HOST presents when calling BuilderForce
// (host → BuilderForce). The BI burn-rate pull goes the other way (BuilderForce
// → host) and uses a host-issued token stored as BI config, so its scope is not
// part of this registry.
// The PUBLISHER scopes below arrived with migration 0472, when `developer_api_keys`
// was folded into this table. They are in the SAME list rather than a second one
// because a developer is a tenant: one credential, one vocabulary, one answer to
// "what may this caller do". A key that carries none of them simply cannot reach
// `/api/v1` — the scope list is what separates a gateway key from a publisher's,
// and that separation is now data instead of a second table.
export const TENANT_API_SCOPES = [
  'ingest:feedback',   // BurnRateOS → POST /v1/ingest/feedback
  'webhooks:manage',   // host manages its outbound webhook subscriptions
  'segments:manage',   // host provisions/updates/erases end-client Segments (PRD 05 §3)
  'read:catalog',      // GET /api/v1/agents, /skills, /personas
  'read:installs',     // how many workspaces run this publisher's packages
  'write:packages',    // submit and publish extension versions from CI
  // ── The public canvas surface (`/api/v1/boards`, `/api/v1/widgets`) ────────
  // Read and write are SEPARATE scopes and not one `canvas` scope, because the
  // overwhelmingly common integration — a dashboard that mirrors boards into
  // somebody else's tool — needs only the first, and a credential that can also
  // delete every object on every board in the workspace is not the credential to
  // hand it. `webhooks:manage` above is deliberately NOT duplicated for canvas:
  // subscriptions are one primitive with one scope, whatever the event vocabulary.
  'read:canvas',       // list/read boards and the objects on them
  'write:canvas',      // create/update/delete objects on a board
  'manage:widgets',    // register and update third-party canvas widgets
  // ── Insights (PRD 33) ──────────────────────────────────────────────────────
  // `replay:ingest` is the ONLY scope a site key (`bfr_*`) carries: the key is public
  // (it is in the loader tag on every page), so it may send recordings from its
  // allowed origins and nothing else. `replay:read` is the read/export API scope for
  // a server-side `bfk_*` key.
  'replay:ingest',     // POST /api/replay-ingest/v1/* from the site's origins
  'replay:read',       // read recordings, issues and rollups through the export API
] as const;

export type TenantApiScope = (typeof TENANT_API_SCOPES)[number];

export function isTenantApiScope(v: unknown): v is TenantApiScope {
  return typeof v === 'string' && (TENANT_API_SCOPES as readonly string[]).includes(v);
}

/** The scopes of a selected key row, read from `scopes_json` only (the legacy `scopes` text column is no longer declared and is dropped by migration 1404_zero_cost_contract_drop.sql, HOST-G043). */
export function scopesOfKeyRow(row: { scopesJson?: unknown }): string[] | null {
  return storedScopes(row.scopesJson);
}

/**
 * Does a key (with the given stored scopes) satisfy a required scope?
 *   - null / empty scopes → unrestricted → allowed (legacy full-tenant keys)
 *   - non-empty scopes    → must include the required scope
 */
export function keyHasScope(scopes: string[] | null, required: TenantApiScope): boolean {
  return sharedHasScope(scopes, required);
}

/**
 * May a key with these stored scopes act as a member, a member session from
 * `/api/auth/tenant-api-key-token` included? Only one without scopes may: a scoped key is a
 * least-privilege service token, and minting a full tenant JWT from it would turn
 * "may send recordings" into "may do anything the creator can" — fatal for a public
 * `bfr_` site key.
 */
export function keyMayActAsMember(scopes: string[] | null): boolean {
  return !scopes || scopes.length === 0;
}

/**
 * Is this key unrestricted: limited neither by scopes (`keyMayActAsMember`) nor by an origin
 * allowlist? A key limited either way does the work it was issued for and never manages the
 * workspace, whatever its creator's role.
 */
export function keyIsUnrestricted(key: { scopes?: string[] | null; allowedOrigins?: string[] | null }): boolean {
  return keyMayActAsMember(key.scopes ?? null) && (!key.allowedOrigins || key.allowedOrigins.length === 0);
}

/**
 * May this key act in a workspace OTHER than the one it is bound to? Only an editor
 * credential: unrestricted (`keyIsUnrestricted`: no scopes, no origin allowlist), issued
 * by device sign-in (a known device `client`) to a real person. The ONE predicate behind
 * the gateway's `x-builderforce-workspace` header.
 */
export function keyMayActInOtherWorkspace(key: {
  scopes?: string[] | null;
  allowedOrigins?: string[] | null;
  client?: string | null;
  createdByUserId?: string | null;
}): boolean {
  return keyIsUnrestricted(key)
    && isDeviceClient(key.client)
    && !!key.createdByUserId;
}

/**
 * Origin allowlist check — single source of truth for "is this request's
 * `Origin` header acceptable for this key?" Used by both the gateway auth
 * and (in the future) any other route that authenticates with a bfk_*.
 *
 *   - allowlist null/empty  → server-only; rejects any browser request
 *   - allowlist ['*']       → any origin allowed
 *   - allowlist [exact, …]  → exact-match check
 *
 * Wildcard subdomains (`https://*.example.com`) are intentionally NOT
 * supported in v1 — exact match keeps the security surface tight. Add later
 * if a tenant has a real need.
 */
export function originAllowed(allowedOrigins: string[] | null, origin: string | null): boolean {
  // No Origin header → server-side request → allowed.
  if (!origin) return true;
  // Origin present, no allowlist → server-only key, browser request denied.
  if (!allowedOrigins || allowedOrigins.length === 0) return false;
  // Wildcard escape hatch.
  if (allowedOrigins.includes('*')) return true;
  // Exact match.
  return allowedOrigins.includes(origin);
}
