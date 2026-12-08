import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { HonoEnv } from '../../env';
import type { LlmProvider } from './llmProviderCatalog';
import { loadTenantProviderRows } from './tenantProviderRows';

type Env = HonoEnv['Bindings'];

export interface ProviderKeyRow {
  key_enc?: string;
  auth_type?: string;
  lookup_failed?: boolean;
}

export async function loadProviderRow(
  env: Env,
  tenantId: number,
  provider: LlmProvider,
  fresh = false,
): Promise<ProviderKeyRow | null> {
  // Defensive: a BYO-credential lookup is an ENRICHMENT on the hot completion path
  // — a transient DB error (or an env without NEON bound) must degrade to "no BYO
  // credential" (the cascade keeps its operator-key floor), never 500 the request.
  try {
    const row = (await loadTenantProviderRows(env, tenantId, { fresh })).find((r) => r.provider === provider);
    if (!row) return null;
    // The callers below read the snake_case column names this row shape has always exposed.
    return { key_enc: row.keyEnc ?? undefined, auth_type: row.authType ?? undefined };
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/tenantProviderKeyService.ts', operation: 'loadProviderRow', context: { tenantId, provider } });
    return { lookup_failed: true };
  }
}
