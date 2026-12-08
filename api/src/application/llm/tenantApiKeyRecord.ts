/**
 * The stored shape of a tenant API key row — its public row type, the policy input, the
 * selected columns, and the origin/scope (de)serialisation. Carved out of
 * `tenantApiKeyService` so mint, resolve and lifecycle share one definition.
 */
import { tenantApiKeys } from '../../infrastructure/database/schema';
import { coerceStringArrayOrNull } from '../../domain/shared/jsonColumn';
import { scopeColumns as sharedScopeColumns } from '../shared/scopeList';
import type { DeviceClient } from '@builderforce/creation-canvas-contract';
import { TENANT_API_SCOPES, scopesOfKeyRow } from './tenantApiKeyAccessPolicy';

// The MECHANICS of a stored scope list (parse, serialise, test) live in
// `application/shared/scopeList.ts` — one implementation shared with publisher
// API keys and extension install grants, which store the answer the same way.
// Only the VOCABULARY is this module's, so only the vocabulary is bound here.
/** The `scopes_json` column value of a list for a write. */
export function scopeColumns(scopes: string[] | null | undefined): { scopesJson: string[] | null } {
  return sharedScopeColumns(scopes, TENANT_API_SCOPES);
}

/** The prefix of the public Insights site key — see `HashService.generateApiKey`. */
export const SITE_KEY_PREFIX = 'bfr_';

/** The `client` a site key is minted with (not a device-flow app). */
export const REPLAY_KEY_CLIENT = 'replay';

export type TenantApiKeyClient = DeviceClient | typeof REPLAY_KEY_CLIENT;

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
export const KEY_ROW_COLUMNS = {
  id:                 tenantApiKeys.id,
  name:               tenantApiKeys.name,
  createdByUserId:    tenantApiKeys.createdByUserId,
  allowedOrigins:     tenantApiKeys.allowedOrigins,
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

/** NULL rather than `[]` for an empty allowlist: the column's absence means
 *  "server-only key", which is a different rule from "an allowlist that permits
 *  nothing". The column is `jsonb`, so the array goes in as an array — it was
 *  previously JSON.stringify'd into a jsonb column, which round-tripped back as a
 *  parsed array that `JSON.parse` then choked on (see coerceStringArrayOrNull). */
export function serializeOrigins(origins: string[] | null | undefined): string[] | null {
  if (!origins || origins.length === 0) return null;
  return origins;
}

export const deserializeOrigins = coerceStringArrayOrNull;

/** A selected key row as the service returns it: origins and scopes parsed, nullable policy normalised. */
export function toKeyRow(r: {
  id: string; name: string; createdByUserId: string | null; allowedOrigins: unknown; scopesJson?: unknown;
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
