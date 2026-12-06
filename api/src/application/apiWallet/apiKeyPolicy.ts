/**
 * WHAT AN API KEY CARRIES — the per-key policy the API wallet gate and the rate limiter read.
 *
 * A `bfk_*` key made by hand in Settings → API keys is an API key: its calls are charged to the
 * prepaid `api_usd` wallet. A key minted by device sign-in (`client`: vscode, synapse, spawn) is a
 * person's editor credential and a site key (`bfr_`) is public ingest: neither is an API key, so
 * their calls stay on the in-app credits wallet and carry no policy.
 */

/** The `tenant_api_keys` columns a policy is read from. */
export interface ApiKeyPolicyRow {
  id: string;
  client?: string | null;
  defaultBaseline?: string | null;
  monthlyBudgetCents?: number | null;
  rpm?: number | null;
}

export interface ApiKeyPolicy {
  keyId: string;
  /** The model a `builderforce/auto` call's savings are measured against, unless the request names one. */
  defaultBaseline: string | null;
  /** Cents the key may be charged per calendar month; null = no budget beyond the wallet. */
  monthlyBudgetCents: number | null;
  /** Requests per minute for THIS key, on top of the tenant's own limit; null = the tenant limit only. */
  rpm: number | null;
}

const positiveInt = (n: number | null | undefined): number | null =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : null;

/** The policy of an API key, or null for a key that is not billed to the API wallet. PURE. */
export function apiKeyPolicyOf(row: ApiKeyPolicyRow): ApiKeyPolicy | null {
  if (row.client) return null;
  return {
    keyId: row.id,
    defaultBaseline: row.defaultBaseline?.trim() || null,
    monthlyBudgetCents: positiveInt(row.monthlyBudgetCents),
    rpm: positiveInt(row.rpm),
  };
}
