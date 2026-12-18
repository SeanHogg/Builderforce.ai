import type { Db, Tx } from '../../infrastructure/database/connection';
import { tenantApiKeys } from '../../infrastructure/database/schema';
import { generateApiKey, hashSecret } from '../../infrastructure/auth/HashService';
import { scopesOfKeyRow } from './tenantApiKeyAccessPolicy';
import {
  scopeColumns,
  serializeOrigins,
  deserializeOrigins,
  type ApiKeyPolicyInput,
  type TenantApiKeyClient,
} from './tenantApiKeyRecord';

/**
 * The name an admin-console key gets when the admin gives none. Migration 1415's one-time backfill
 * matches this exact text to recognise keys the console minted, so do not reword it.
 */
export const ADMIN_ISSUED_KEY_DEFAULT_NAME = 'Admin-issued tenant API key';

/** The `admin_audit_log` event a superadmin's admin-console mint writes. */
export const TENANT_API_KEY_MINTED_EVENT = 'TENANT_API_KEY_MINTED';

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
  /**
   * Minted by a platform superadmin from the admin console (`createPlatformTenantApiKeyRoutes`). The ONLY
   * key that may keep running while its creator is not a member of the workspace (see `resolveAdminIssuer`).
   */
  adminIssued?: boolean;
}

/** Characters of the raw key kept for recognising it in a list (`bfk_` plus a few). */
const KEY_PREFIX_LENGTH = 8;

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
      adminIssued:     input.adminIssued === true,
      allowedOrigins:  serializeOrigins(input.allowedOrigins),
      ...scopeColumns(input.scopes),
      keyPrefix:       rawKey.slice(0, KEY_PREFIX_LENGTH),
      defaultBaseline:    input.defaultBaseline ?? null,
      monthlyBudgetCents: input.monthlyBudgetCents ?? null,
      rpm:                input.rpm ?? null,
    })
    .returning({
      id:             tenantApiKeys.id,
      name:           tenantApiKeys.name,
      allowedOrigins: tenantApiKeys.allowedOrigins,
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
