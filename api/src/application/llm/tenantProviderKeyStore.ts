/**
 * Writes of a tenant's BYO provider credential rows (`tenant_llm_provider_keys`) —
 * store/replace an api key, store/replace an OAuth subscription, stamp the precedence
 * ranks, delete. Carved out of `tenantProviderKeyService`; every write encrypts at rest
 * and invalidates the cached rows / model lists.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { HonoEnv } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { tenantLlmProviderKeys } from '../../infrastructure/database/schema';
import { encryptSecretForStorage } from '../../infrastructure/auth/MfaService';
import { credentialSecret } from '../integrations/credentialCrypto';
import { isSupportedProvider, type LlmProvider } from './llmProviderCatalog';
import { invalidateProviderModelCaches } from './providerModelCacheKeys';
import { invalidateTenantProviderRows } from './tenantProviderRows';
import type { SubscriptionOAuthTokens } from './tenantCredentialTypes';

type Env = HonoEnv['Bindings'];

/**
 * What a write puts over a stored credential. A NEW `id` on every write, because the row is
 * replaced IN PLACE: without it a rotated key (or a reconnected account) is indistinguishable
 * from the credential it replaced, and last month's spend silently re-attributes to a credential
 * that never incurred it. Minting here retires the old instance — historical usage keeps naming
 * it — and starts a new one. See migration 0953.
 */
const newInstance = (keyEnc: string, authType: 'api_key' | 'oauth') =>
  ({ id: sql`gen_random_uuid()`, keyEnc, authType, updatedAt: sql`NOW()` });

/**
 * THE credential upsert: encrypt at rest, upsert in place. `db` may be a transaction handle; the
 * caller drops the cached copies ({@link invalidateProviderCredential}) once the write is committed.
 */
export async function writeProviderCredential(
  db: Db,
  env: Env,
  tenantId: number,
  provider: LlmProvider,
  plaintext: string,
  authType: 'api_key' | 'oauth',
  userId: string | null,
): Promise<void> {
  const keyEnc = await encryptSecretForStorage(plaintext, credentialSecret(env), { tenantId });
  await db
    .insert(tenantLlmProviderKeys)
    .values({ tenantId, provider, keyEnc, authType, createdByUserId: userId })
    .onConflictDoUpdate({
      target: [tenantLlmProviderKeys.tenantId, tenantLlmProviderKeys.provider],
      set: newInstance(keyEnc, authType),
    });
}

/**
 * Store an OAuth credential over the one whose ciphertext is still `previousKeyEnc`. False, and
 * nothing written, when the row was changed or removed since that was read.
 */
export async function replaceUnchangedOAuthCredential(
  env: Env, tenantId: number, provider: LlmProvider, plaintext: string, previousKeyEnc: string,
): Promise<boolean> {
  const keyEnc = await encryptSecretForStorage(plaintext, credentialSecret(env), { tenantId });
  const replaced = await buildDatabase(env)
    .update(tenantLlmProviderKeys)
    .set(newInstance(keyEnc, 'oauth'))
    .where(and(
      eq(tenantLlmProviderKeys.tenantId, tenantId),
      eq(tenantLlmProviderKeys.provider, provider),
      eq(tenantLlmProviderKeys.keyEnc, previousKeyEnc),
    ))
    .returning({ id: tenantLlmProviderKeys.id });
  return replaced.length > 0;
}

/**
 * Drop every cached copy of a provider credential. A new credential can serve a different model
 * set (a Token Plan is a subset of pay-as-you-go), so the cached "what this account can call"
 * list goes with the rows.
 */
export async function invalidateProviderCredential(env: Env, tenantId: number, provider: LlmProvider): Promise<void> {
  await Promise.all([invalidateProviderModelCaches(env, tenantId, provider), invalidateTenantProviderRows(env, tenantId)]);
}

/** The write both setters share. */
async function upsertProviderCredential(
  env: Env,
  tenantId: number,
  provider: LlmProvider,
  plaintext: string,
  authType: 'api_key' | 'oauth',
  userId: string | null,
): Promise<void> {
  await writeProviderCredential(buildDatabase(env), env, tenantId, provider, plaintext, authType, userId);
  await invalidateProviderCredential(env, tenantId, provider);
}

/** Store (or replace) a tenant's provider API key, encrypted at rest. */
export function setTenantProviderKey(env: Env, tenantId: number, provider: LlmProvider, plaintextKey: string, userId: string | null): Promise<void> {
  return upsertProviderCredential(env, tenantId, provider, plaintextKey, 'api_key', userId);
}

/** Store (or replace) a tenant's OAuth subscription tokens, encrypted at rest. */
export function setTenantProviderOAuth(env: Env, tenantId: number, provider: LlmProvider, tokens: SubscriptionOAuthTokens, userId: string | null): Promise<void> {
  return upsertProviderCredential(env, tenantId, provider, JSON.stringify(tokens), 'oauth', userId);
}

/**
 * Stamp the provider half of the tenant's BYO PRECEDENCE.
 *
 * `ranks` maps a provider to its position in the shared precedence integer space (LOWER =
 * tried first) or to `null` for "unset → catalog-tier fallback". Every provider absent from
 * the map is left ALONE, because the ranks it must not disturb belong to the OTHER table in
 * the same space (`tenant_openrouter_connections`). The caller that owns the whole ordering —
 * {@link byoPrecedence.setByoPrecedence} — always passes an entry for every connected
 * provider, so "absent" never means "silently retains a stale rank" in practice.
 *
 * Only rows that already exist (a connected provider) are updated; ordering an un-connected
 * provider is a no-op.
 *
 * ONE statement, not one UPDATE per provider: neon-http has no interactive transaction, so a
 * per-provider loop that failed midway left the precedence HALF-APPLIED — two providers
 * sharing a rank, or a tenant's #1 stamped while the rest kept the old order. A single
 * `CASE` update either lands entirely or not at all, and the drag-to-reorder UI issues one
 * of these on every drop.
 */
export async function setTenantProviderPriorityRanks(
  env: Env,
  tenantId: number,
  ranks: ReadonlyMap<LlmProvider, number | null>,
): Promise<void> {
  const entries = [...ranks].filter(([provider]) => isSupportedProvider(provider));
  if (entries.length === 0) return;
  const db = buildDatabase(env);
  // `::int` on each arm so a NULL rank ("unset → catalog-tier fallback") doesn't leave
  // Postgres inferring the CASE result type from an untyped parameter.
  const cases = sql.join(
    entries.map(([provider, priority]) => sql`WHEN ${provider} THEN ${priority}::int`),
    sql` `,
  );
  await db
    .update(tenantLlmProviderKeys)
    .set({
      priority: sql`CASE ${tenantLlmProviderKeys.provider} ${cases} ELSE ${tenantLlmProviderKeys.priority} END`,
      updatedAt: sql`NOW()`,
    })
    .where(and(
      eq(tenantLlmProviderKeys.tenantId, tenantId),
      inArray(tenantLlmProviderKeys.provider, entries.map(([provider]) => provider)),
    ));
  await invalidateTenantProviderRows(env, tenantId);
}

/** Remove a tenant's provider credential (API key or OAuth subscription). */
export async function deleteTenantProviderKey(env: Env, tenantId: number, provider: LlmProvider): Promise<void> {
  const db = buildDatabase(env);
  await db
    .delete(tenantLlmProviderKeys)
    .where(and(
      eq(tenantLlmProviderKeys.tenantId, tenantId),
      eq(tenantLlmProviderKeys.provider, provider),
    ));
  // The row's model selection went with it (ON DELETE CASCADE) — the cached copy must too.
  await invalidateProviderCredential(env, tenantId, provider);
}
