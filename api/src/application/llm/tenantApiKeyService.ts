/**
 * Tenant API key (bfk_*) management — shared between the owner self-service
 * flow (`tenantApiKeyRoutes.ts`) and the superadmin mint-on-behalf flow
 * (`adminRoutes.ts`). Single source of truth for raw-key generation,
 * hashing, table layout, and origin-allowlist semantics.
 */
import { and, desc, eq, isNull, lt, or } from 'drizzle-orm';
import type { Db, Tx } from '../../infrastructure/database/connection';
import { readUsageRows, readUsageTotals, rollingWindowStart, tenantScope, type UsageFilter } from './usageQuery';
import type { Env } from '../../env';
import { tenantApiKeys } from '../../infrastructure/database/schema';
import { generateApiKey, hashSecret } from '../../infrastructure/auth/HashService';
import { invalidateKeyCache } from '../../infrastructure/auth/keyResolutionCache';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { coerceStringArrayOrNull } from '../../domain/shared/jsonColumn';
import {
  deserializeScopes as sharedDeserializeScopes,
  hasScope as sharedHasScope,
  scopeColumns as sharedScopeColumns,
  storedScopes,
} from '../shared/scopeList';
import { isDeviceClient, type DeviceClient } from '@builderforce/creation-canvas-contract';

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

// The MECHANICS of a stored scope list (parse, serialise, test) live in
// `application/shared/scopeList.ts` — one implementation shared with publisher
// API keys and extension install grants, which store the answer the same way.
// Only the VOCABULARY is this module's, so only the vocabulary is bound here.
/** Both scope columns (legacy text + jsonb twin) of a list for a write. */
function scopeColumns(scopes: string[] | null | undefined): { scopes: string | null; scopesJson: string[] | null } {
  return sharedScopeColumns(scopes, TENANT_API_SCOPES);
}

export function deserializeScopes(value: string | null | undefined): string[] | null {
  return sharedDeserializeScopes(value);
}

/** The scopes of a selected key row: the jsonb twin when present, else the legacy text (expand step, migration 1399). */
export function scopesOfKeyRow(row: { scopes: string | null; scopesJson?: unknown }): string[] | null {
  return storedScopes(row.scopes, row.scopesJson);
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
 * May a key with these stored scopes be exchanged for a member session
 * (`/api/auth/tenant-api-key-token`)? Only an UNRESTRICTED key may: a scoped key is a
 * least-privilege service token, and minting a full tenant JWT from it would turn
 * "may send recordings" into "may do anything the creator can" — fatal for a public
 * `bfr_` site key.
 */
export function keyMayActAsMember(scopes: string[] | null): boolean {
  return !scopes || scopes.length === 0;
}

/**
 * May this key act in a workspace OTHER than the one it is bound to? Only an editor
 * credential: unrestricted (`keyMayActAsMember`), server-only (no origin allowlist), issued
 * by device sign-in (a known device `client`) to a real person. The ONE predicate behind
 * the gateway's `x-builderforce-workspace` header.
 */
export function keyMayActInOtherWorkspace(key: {
  scopes?: string[] | null;
  allowedOrigins?: string[] | null;
  client?: string | null;
  createdByUserId?: string | null;
}): boolean {
  return keyMayActAsMember(key.scopes ?? null)
    && (!key.allowedOrigins || key.allowedOrigins.length === 0)
    && isDeviceClient(key.client)
    && !!key.createdByUserId;
}

/** The prefix of the public Insights site key — see `HashService.generateApiKey`. */
export const SITE_KEY_PREFIX = 'bfr_';

/** The `client` a site key is minted with (not a device-flow app). */
export const REPLAY_KEY_CLIENT = 'replay';

type TenantApiKeyClient = DeviceClient | typeof REPLAY_KEY_CLIENT;

export interface TenantApiKeyRow {
  id:               string;
  name:             string;
  createdByUserId:  string | null;
  /** Browser allowlist — null = server-only, ['*'] = any origin, otherwise list of exact origins. */
  allowedOrigins:   string[] | null;
  /** Endpoint scopes — null/empty = unrestricted, otherwise least-privilege list. */
  scopes:           string[] | null;
  lastUsedAt:       Date | null;
  revokedAt:        Date | null;
  createdAt:        Date;
  /** The router baseline for `builderforce/auto` calls on this key; null = platform default. */
  defaultBaseline:  string | null;
  /** Monthly spend ceiling in `api_usd` cents; null = none. */
  monthlyBudgetCents: number | null;
  /** Requests per minute for this key; null = the tenant limit only. */
  rpm:              number | null;
  expiresAt:        Date | null;
  keyPrefix:        string | null;
}

/** The API-key policy fields, as the routes accept and return them (camelCase; columns are snake_case). */
export interface ApiKeyPolicyInput {
  defaultBaseline?: string | null;
  monthlyBudgetCents?: number | null;
  rpm?: number | null;
}

/** Columns every key read selects, so a list, an update and a mint return the same row shape. */
const KEY_ROW_COLUMNS = {
  id:                 tenantApiKeys.id,
  name:               tenantApiKeys.name,
  createdByUserId:    tenantApiKeys.createdByUserId,
  allowedOrigins:     tenantApiKeys.allowedOrigins,
  scopes:             tenantApiKeys.scopes,
  scopesJson:         tenantApiKeys.scopesJson,
  lastUsedAt:        tenantApiKeys.lastUsedAt,
  revokedAt:          tenantApiKeys.revokedAt,
  createdAt:          tenantApiKeys.createdAt,
  defaultBaseline:    tenantApiKeys.defaultBaseline,
  monthlyBudgetCents: tenantApiKeys.monthlyBudgetCents,
  rpm:                tenantApiKeys.rpm,
  expiresAt:          tenantApiKeys.expiresAt,
  keyPrefix:          tenantApiKeys.keyPrefix,
} as const;

interface MintedTenantApiKey {
  /** Raw `bfk_*` key — only available at mint time. */
  key:        string;
  id:         string;
  name:       string;
  allowedOrigins: string[] | null;
  scopes:     string[] | null;
  createdAt:  Date;
  defaultBaseline: string | null;
  monthlyBudgetCents: number | null;
  rpm: number | null;
  keyPrefix: string | null;
}

export interface MintTenantApiKeyInput extends ApiKeyPolicyInput {
  tenantId:        number;
  name:            string;
  /** User minting the key. Null for system / admin-on-behalf calls. */
  createdByUserId: string | null;
  /** The device-flow app the key is minted for (or `replay` for a site key); null for a key made by hand. */
  client?: TenantApiKeyClient | null;
  /**
   * `bfk` (default) for a gateway/service key; `bfr` for a public Insights site key,
   * which must be scoped to `replay:ingest` alone and bound to origins.
   */
  prefix?: 'bfk' | 'bfr';
  /**
   * Browser origin allowlist:
   *   - undefined / null  → server-only key (any request with `Origin` header is rejected at auth time)
   *   - ['*']             → any origin allowed (escape hatch — equivalent to legacy bfk_*)
   *   - ['https://example.com', ...] → exact-origin allowlist
   */
  allowedOrigins?: string[] | null;
  /**
   * Endpoint scopes for a least-privilege service token:
   *   - undefined / null / [] → unrestricted full-tenant key (default; legacy)
   *   - ['ingest:feedback', …] → key limited to exactly these scopes
   */
  scopes?: string[] | null;
}

/** NULL rather than `[]` for an empty allowlist: the column's absence means
 *  "server-only key", which is a different rule from "an allowlist that permits
 *  nothing". The column is `jsonb`, so the array goes in as an array — it was
 *  previously JSON.stringify'd into a jsonb column, which round-tripped back as a
 *  parsed array that `JSON.parse` then choked on (see coerceStringArrayOrNull). */
function serializeOrigins(origins: string[] | null | undefined): string[] | null {
  if (!origins || origins.length === 0) return null;
  return origins;
}

const deserializeOrigins = coerceStringArrayOrNull;

/** Mint a new bfk_* key for a tenant. Returns the raw key once; only the hash is stored. */
export async function mintTenantApiKey(
  db: Db | Tx,
  input: MintTenantApiKeyInput,
): Promise<MintedTenantApiKey> {
  const prefix = input.prefix ?? 'bfk';
  if (prefix === 'bfr') {
    // A public key with any power beyond ingest, or with no origin binding, would be
    // a credential published on a stranger's web page. Refuse to mint one.
    const scopes = input.scopes ?? [];
    if (scopes.length !== 1 || scopes[0] !== 'replay:ingest' || !input.allowedOrigins?.length) {
      throw new Error('A bfr_ site key must carry only replay:ingest and at least one allowed origin');
    }
  }
  const rawKey  = generateApiKey(prefix);
  const keyHash = await hashSecret(rawKey);

  // Both Neon drivers support the same projected INSERT RETURNING. Their query
  // builders encode the driver separately, which prevents calling the union overload.
  const [row] = await (db as Pick<Db, 'insert'>)
    .insert(tenantApiKeys)
    .values({
      tenantId:        input.tenantId,
      name:            input.name,
      keyHash,
      createdByUserId: input.createdByUserId,
      client:          input.client ?? null,
      allowedOrigins:  serializeOrigins(input.allowedOrigins),
      ...scopeColumns(input.scopes), // text + jsonb twin: the expand step writes both
      keyPrefix:       rawKey.slice(0, KEY_PREFIX_LENGTH),
      defaultBaseline:    input.defaultBaseline ?? null,
      monthlyBudgetCents: input.monthlyBudgetCents ?? null,
      rpm:                input.rpm ?? null,
    })
    .returning({
      id:             tenantApiKeys.id,
      name:           tenantApiKeys.name,
      allowedOrigins: tenantApiKeys.allowedOrigins,
      scopes:         tenantApiKeys.scopes,
      scopesJson:     tenantApiKeys.scopesJson,
      createdAt:      tenantApiKeys.createdAt,
      defaultBaseline:    tenantApiKeys.defaultBaseline,
      monthlyBudgetCents: tenantApiKeys.monthlyBudgetCents,
      rpm:                tenantApiKeys.rpm,
      keyPrefix:          tenantApiKeys.keyPrefix,
    });

  if (!row) throw new Error('Failed to mint tenant API key');
  return {
    key: rawKey,
    id: row.id,
    name: row.name,
    allowedOrigins: deserializeOrigins(row.allowedOrigins),
    scopes: scopesOfKeyRow(row),
    createdAt: row.createdAt,
    defaultBaseline: row.defaultBaseline ?? null,
    monthlyBudgetCents: row.monthlyBudgetCents ?? null,
    rpm: row.rpm ?? null,
    keyPrefix: row.keyPrefix ?? null,
  };
}

/** Characters of the raw key kept for recognising it in a list (`bfk_` plus a few). */
const KEY_PREFIX_LENGTH = 8;

export interface ResolvedTenantApiKey {
  keyId:    string;
  tenantId: number;
  /** Null / empty = unrestricted (a legacy full-tenant key). */
  scopes:   string[] | null;
  /** Null = server-only. Callers that accept browser traffic must run `originAllowed`. */
  allowedOrigins: string[] | null;
}

/**
 * Resolve a raw `bfk_*` key, enforcing `required` if given.
 *
 * The ONE place a non-gateway route decides whether a key-bearing caller is
 * allowed in. Before migration 0472 the public developer API had its own copy of
 * "hash it, look it up, is it revoked" against its own table, and it asked about
 * neither scopes nor origins — which is how a second credential model always
 * starts, and why there is now only one.
 *
 * Returns `null` for every failure — unknown, revoked, or insufficiently scoped —
 * so the caller cannot accidentally tell an attacker which of the three it was.
 *
 * Deliberately NOT read through `resolveKeyCached`: that cache stores the
 * GATEWAY's auth envelope (plan, limits, membership) under the same key, and
 * teaching it to hold two different shapes for one hash is how a cache starts
 * answering the wrong question. This is one indexed lookup on a unique column.
 */
export async function resolveTenantApiKey(
  db: Db,
  rawKey: string,
  required?: TenantApiScope,
  /** `hashSecret(rawKey.trim())` when the caller already computed it (the cached door
   *  hashes for its cache key) — so one request hashes ONCE, not twice. */
  knownKeyHash?: string,
): Promise<ResolvedTenantApiKey | null> {
  const raw = rawKey?.trim();
  if (!raw) return null;
  const keyHash = knownKeyHash ?? await hashSecret(raw);

  const [row] = await db
    .select({
      id:             tenantApiKeys.id,
      tenantId:       tenantApiKeys.tenantId,
      scopes:         tenantApiKeys.scopes,
      scopesJson:     tenantApiKeys.scopesJson,
      allowedOrigins: tenantApiKeys.allowedOrigins,
    })
    .from(tenantApiKeys)
    // Not tenant-filtered, and cannot be: resolving the credential is HOW the
    // tenant is learned. Possession of the secret is the access predicate, which
    // is exactly what `share_token` names.
    .where(acrossTenants(
      tenantApiKeys,
      'share_token',
      eq(tenantApiKeys.keyHash, keyHash),
      isNull(tenantApiKeys.revokedAt),
    ))
    .limit(1);
  if (!row) return null;

  const scopes = scopesOfKeyRow(row);
  if (required && !keyHasScope(scopes, required)) return null;

  return {
    keyId: row.id,
    tenantId: row.tenantId,
    scopes,
    allowedOrigins: deserializeOrigins(row.allowedOrigins),
  };
}

/**
 * How stale a key's `last_used_at` may get before it is written again.
 *
 * The column only feeds the key list's "last used" cell; nothing compares it to a
 * threshold. Writing it on every public-API request was 29k UPDATEs on 37 rows —
 * the same shape as `auth_tokens.last_seen_at` before its throttle, and the same
 * answer: fifteen minutes (see `LAST_SEEN_THROTTLE_MS` in
 * `application/auth/sessionRevocation.ts`) is invisible in a recency column.
 */
export const KEY_LAST_USED_THROTTLE_MS = 15 * 60_000;

/** The read-through cache key marking "this key was stamped within the window". */
export const keyTouchCacheKey = (keyId: string): string => `tenant-api-key:touched:${keyId}`;

/**
 * Stamp a key as used — at most once per {@link KEY_LAST_USED_THROTTLE_MS}.
 * Fire-and-forget from the caller's `waitUntil`.
 *
 * Two layers, so the common case costs nothing:
 *   - the isolate's read-through L1 remembers a stamp for the window, so a key
 *     polled from one isolate does not even send the statement;
 *   - the UPDATE itself is conditional on the stored value being older than the
 *     window, so a stamp from a cold isolate is a no-op row match, not a write.
 *
 * `keyId` only ever comes from a `resolveTenantApiKey` that just succeeded, so
 * the same possession-of-the-secret predicate governs it.
 */
export async function touchTenantApiKey(db: Db, keyId: string): Promise<void> {
  await getOrSetCached(
    undefined,
    keyTouchCacheKey(keyId),
    async () => {
      const cutoff = new Date(Date.now() - KEY_LAST_USED_THROTTLE_MS);
      await db
        .update(tenantApiKeys)
        .set({ lastUsedAt: new Date() })
        .where(acrossTenants(
          tenantApiKeys,
          'share_token',
          eq(tenantApiKeys.id, keyId),
          or(isNull(tenantApiKeys.lastUsedAt), lt(tenantApiKeys.lastUsedAt, cutoff)),
        ));
      return true;
    },
    { l1TtlMs: KEY_LAST_USED_THROTTLE_MS },
  );
}

/** List every key for a tenant, newest first. Raw key is never returned. */
export async function listTenantApiKeys(db: Db, tenantId: number): Promise<TenantApiKeyRow[]> {
  const rows = await db
    .select(KEY_ROW_COLUMNS)
    .from(tenantApiKeys)
    .where(eq(tenantApiKeys.tenantId, tenantId))
    .orderBy(desc(tenantApiKeys.createdAt));

  return rows.map((r) => toKeyRow(r));
}

/** A selected key row as the service returns it: origins and scopes parsed, nullable policy normalised. */
function toKeyRow(r: {
  id: string; name: string; createdByUserId: string | null; allowedOrigins: unknown; scopes: string | null; scopesJson?: unknown;
  lastUsedAt: Date | null; revokedAt: Date | null; createdAt: Date;
  defaultBaseline: string | null; monthlyBudgetCents: number | null; rpm: number | null;
  expiresAt: Date | null; keyPrefix: string | null;
}): TenantApiKeyRow {
  return {
    id: r.id,
    name: r.name,
    createdByUserId: r.createdByUserId,
    allowedOrigins: deserializeOrigins(r.allowedOrigins as string[] | null),
    scopes: scopesOfKeyRow(r),
    lastUsedAt: r.lastUsedAt,
    revokedAt: r.revokedAt,
    createdAt: r.createdAt,
    defaultBaseline: r.defaultBaseline ?? null,
    monthlyBudgetCents: r.monthlyBudgetCents ?? null,
    rpm: r.rpm ?? null,
    expiresAt: r.expiresAt ?? null,
    keyPrefix: r.keyPrefix ?? null,
  };
}

export interface UpdateTenantApiKeyInput extends ApiKeyPolicyInput {
  tenantId: number;
  keyId:    string;
  /** When provided, replaces the existing name. Empty string is rejected. */
  name?:    string;
  /**
   * When provided (including explicit `null`), replaces the existing origin
   * allowlist. `undefined` leaves the existing value untouched.
   */
  allowedOrigins?: string[] | null;
  /** Required to invalidate the auth cache so the new policy takes effect immediately. */
  env?: Env;
}

/**
 * Partial update for a tenant API key — name and/or allowed origins. Returns
 * the updated row, or `null` when no key matches the (tenantId, keyId) pair
 * or when the key is revoked. Always invalidates the auth cache when an
 * `env` is provided so the new policy takes effect within ~1 request rather
 * than waiting for the existing 60s TTL.
 *
 * Used by both the owner self-service flow and the superadmin mint-on-behalf
 * flow (DRY — single source for the partial-update semantics + cache-bust).
 */
export async function updateTenantApiKey(
  db: Db,
  args: UpdateTenantApiKeyInput,
): Promise<TenantApiKeyRow | null> {
  // Build the patch only from fields the caller actually supplied — avoids
  // accidentally clearing one column when the caller only wanted to set another.
  const patch: Record<string, unknown> = {};
  if (typeof args.name === 'string') {
    const trimmed = args.name.trim();
    if (trimmed.length === 0) return null; // empty rename is rejected; surface as no-op
    patch.name = trimmed;
  }
  if (args.allowedOrigins !== undefined) {
    patch.allowedOrigins = serializeOrigins(args.allowedOrigins);
  }
  // The policy fields: `null` clears one, `undefined` leaves it. The caller has already validated them.
  if (args.defaultBaseline !== undefined) patch.defaultBaseline = args.defaultBaseline;
  if (args.monthlyBudgetCents !== undefined) patch.monthlyBudgetCents = args.monthlyBudgetCents;
  if (args.rpm !== undefined) patch.rpm = args.rpm;
  if (Object.keys(patch).length === 0) return null;

  const [row] = await db
    .update(tenantApiKeys)
    .set(patch)
    .where(and(
      eq(tenantApiKeys.id, args.keyId),
      eq(tenantApiKeys.tenantId, args.tenantId),
      isNull(tenantApiKeys.revokedAt),
    ))
    .returning({ ...KEY_ROW_COLUMNS, keyHash: tenantApiKeys.keyHash });
  if (!row) return null;

  // The policy rides the cached auth envelope, so a changed budget/rpm/baseline must drop it.
  if (args.env) {
    await invalidateKeyCache(args.env, 'bfk', row.keyHash);
  }

  return toKeyRow(row);
}

/**
 * Revoke a key. Returns true if the key existed, was for the given tenant,
 * and was active. Also invalidates the auth cache so the revocation takes
 * effect immediately rather than waiting up to 60s for the cached "valid"
 * entry to expire.
 *
 * Cache invalidation needs the key *hash* (cache key), which we fetch in the
 * same query that flags the row revoked — single DB round-trip.
 */
export async function revokeTenantApiKey(
  db: Db,
  args: { tenantId: number; keyId: string; env?: Env },
): Promise<boolean> {
  const [row] = await db
    .update(tenantApiKeys)
    .set({ revokedAt: new Date() })
    .where(and(
      eq(tenantApiKeys.id, args.keyId),
      eq(tenantApiKeys.tenantId, args.tenantId),
      isNull(tenantApiKeys.revokedAt),
    ))
    .returning({ id: tenantApiKeys.id, keyHash: tenantApiKeys.keyHash });
  if (!row) return false;

  if (args.env) {
    await invalidateKeyCache(args.env, 'bfk', row.keyHash);
  }
  return true;
}

/**
 * Self-service revoke of a `bfk_*` key by presenting the raw key itself —
 * possession of the key authorizes its own revocation, so this needs no JWT or
 * tenant/key-id context. Used by editor clients (VS Code) on sign-out so the
 * server-side key dies with the local session instead of being orphaned.
 *
 * Returns true if an active key matched and was revoked. Idempotent: a
 * malformed key, an unknown key, or an already-revoked key all return false
 * without error (nothing to leak — the caller never learns whether the key
 * existed). Invalidates the auth cache so the revocation is immediate.
 */
export async function revokeTenantApiKeyByRawKey(
  db: Db,
  args: { rawKey: string; env?: Env },
): Promise<boolean> {
  const raw = args.rawKey?.trim();
  if (!raw) return false;
  // Possession authorizes revocation only for a SECRET key. A `bfr_` site key is
  // public (it is in the page source of the customer's site), so holding it proves
  // nothing — anyone could switch a customer's recording off. Site keys are revoked
  // by a member, through the site.
  if (raw.startsWith(SITE_KEY_PREFIX)) return false;
  const keyHash = await hashSecret(raw);

  const [row] = await db
    .update(tenantApiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(tenantApiKeys.keyHash, keyHash), isNull(tenantApiKeys.revokedAt)))
    .returning({ id: tenantApiKeys.id, keyHash: tenantApiKeys.keyHash });
  if (!row) return false;

  if (args.env) {
    await invalidateKeyCache(args.env, 'bfk', row.keyHash);
  }
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-key usage / audit-trail queries — used by both the owner self-service
// and superadmin flows so the shape never drifts.
// ─────────────────────────────────────────────────────────────────────────────

export interface TenantApiKeyUsageRow {
  id:               number;
  createdAt:        string;
  model:            string;
  promptTokens:     number;
  completionTokens: number;
  totalTokens:      number;
  retries:          number;
  streamed:         boolean;
  useCase:          string | null;
  metadata:         Record<string, unknown> | null;
  idempotencyKey:   string | null;
  userId:           string | null;
}

interface TenantApiKeyUsageSummary {
  /** Total rows matching the (tenantId, keyId, days) filter. */
  total:            number;
  /** Sum of `total_tokens` across the same window. */
  totalTokens:      number;
  /** Distinct models the key dispatched against in the window. */
  modelCount:       number;
}

export interface TenantApiKeyUsageResult {
  summary: TenantApiKeyUsageSummary;
  rows:    TenantApiKeyUsageRow[];
  /** Echo of the input window for caller convenience. */
  days:    number;
  page:    number;
  limit:   number;
}

/**
 * Audit-trail query for one `bfk_*` key. Returns recent usage rows + a
 * summary aggregation in a single round-trip-safe shape. Tenant-scoped via
 * the `tenantId` parameter so admin and owner callers can both use it
 * without leaking cross-tenant data.
 */
export async function queryTenantApiKeyUsage(
  db: Db,
  args: { tenantId: number; keyId: string; days?: number; page?: number; limit?: number },
): Promise<TenantApiKeyUsageResult> {
  const days  = Math.min(Math.max(args.days  ?? 30,  1),  90);
  const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
  const page  = Math.max(args.page ?? 1, 1);

  // Confirm the key exists for this tenant before exposing usage. Prevents
  // a caller with one tenant's auth from probing another tenant's key ids.
  const [key] = await db
    .select({ id: tenantApiKeys.id })
    .from(tenantApiKeys)
    .where(and(eq(tenantApiKeys.id, args.keyId), eq(tenantApiKeys.tenantId, args.tenantId)))
    .limit(1);
  if (!key) {
    return { summary: { total: 0, totalTokens: 0, modelCount: 0 }, rows: [], days, page, limit };
  }

  // The key row is core; its usage is read through THE usage query use case, which
  // resolves the ledger's own database (operational in prod) — the same filter shape
  // `/llm/v1/usage?detail=true` lists, narrowed to this key.
  const filter: UsageFilter = {
    scope: tenantScope(args.tenantId),
    since: rollingWindowStart(days),
    tenantApiKeyId: args.keyId,
  };
  const [listing, totals] = await Promise.all([
    readUsageRows(db, filter, { limit, page }),
    readUsageTotals(db, filter),
  ]);

  return {
    summary: { total: totals.requests, totalTokens: totals.totalTokens, modelCount: totals.modelCount },
    rows: listing.rows.map((r) => ({
      id:               r.id,
      createdAt:        r.createdAt,
      model:            r.model,
      promptTokens:     r.promptTokens,
      completionTokens: r.completionTokens,
      totalTokens:      r.totalTokens,
      retries:          r.retries,
      streamed:         r.streamed,
      useCase:          r.useCase,
      metadata:         r.metadata,
      idempotencyKey:   r.idempotencyKey,
      userId:           r.userId,
    })),
    days,
    page,
    limit,
  };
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
