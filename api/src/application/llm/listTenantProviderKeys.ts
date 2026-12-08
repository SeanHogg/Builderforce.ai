import type { HonoEnv } from '../../env';
import { isSupportedProvider, type LlmProvider, type ProviderAuthType } from './llmProviderCatalog';
import { loadTenantProviderRows } from './tenantProviderRows';
import { compareByoPrecedence } from './byoProviderLadder';
import type { ProviderKeySummary } from './tenantCredentialTypes';

type Env = HonoEnv['Bindings'];

/** List which providers a tenant has configured + how each authenticates (no secrets).
 *  Ordered by tenant-set BYO precedence (`priority` ascending), then the UN-RANKED rows by
 *  how well each provider codes (`compareByoPrecedence` — the catalog's code ladder, not
 *  the alphabet) — so the caller can read the precedence straight off the array order. */
export async function listTenantProviderKeys(
  env: Env,
  tenantId: number,
): Promise<ProviderKeySummary[]> {
  return (await loadTenantProviderRows(env, tenantId))
    .filter((r) => isSupportedProvider(r.provider))
    .map((r) => ({
      id: r.id,
      provider: r.provider as LlmProvider,
      authType: ((r.authType ?? 'api_key') === 'oauth' ? 'oauth' : 'api_key') as ProviderAuthType,
      priority: r.priority,
    }))
    .sort(compareByoPrecedence);
}
