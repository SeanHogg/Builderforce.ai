import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { HonoEnv } from '../../env';
import { decryptSecretFromStorage } from '../../infrastructure/auth/MfaService';
import { credentialSecret } from '../integrations/credentialCrypto';
import { isSupportedProvider } from './llmProviderCatalog';
import { loadTenantProviderRows } from './tenantProviderRows';
import type { TenantVendorKeys } from './tenantCredentialTypes';

type Env = HonoEnv['Bindings'];

/**
 * Resolve ALL of a tenant's BYO api-key credentials in ONE query — decrypted and
 * keyed by provider — for the LLM proxy's vendorEnv overlay. Only `api_key`-mode
 * rows are returned; the Anthropic subscription (oauth) is threaded separately as
 * the OAuth token. Best-effort: a DB/decrypt error degrades to "no BYO keys" (the
 * cascade keeps its operator-key floor), never throws on the hot completion path.
 *
 * Secrets are decrypted per call (cheap AES-GCM); only CIPHERTEXT is cached
 * ({@link loadTenantProviderRows}), so KV never holds a usable secret.
 */
export async function resolveTenantVendorKeys(env: Env, tenantId: number): Promise<TenantVendorKeys> {
  let rows: Awaited<ReturnType<typeof loadTenantProviderRows>>;
  try {
    rows = await loadTenantProviderRows(env, tenantId);
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/tenantProviderKeyService.ts', operation: 'resolveTenantVendorKeys', context: { tenantId } });
    return {};
  }
  const out: TenantVendorKeys = {};
  for (const row of rows) {
    if (!isSupportedProvider(row.provider)) continue;
    if ((row.authType ?? 'api_key') !== 'api_key' || !row.keyEnc) continue;
    try {
      out[row.provider] = await decryptSecretFromStorage(row.keyEnc, credentialSecret(env), { tenantId, legacySecret: env.JWT_SECRET });
    } catch (error) { /* skip an undecryptable row — never fail the batch */
      reportCaughtError(error, { source: "application/llm/tenantProviderKeyService.ts", operation: "resolveTenantVendorKeys" });
    }
  }
  return out;
}
