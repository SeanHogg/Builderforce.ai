import { and, eq, sql } from 'drizzle-orm';
import type { HonoEnv } from '../../env';
import { buildDatabase } from '../../infrastructure/database/connection';
import { tenantOpenRouterConnections } from '../../infrastructure/database/schema';
import { encryptSecretForStorage } from '../../infrastructure/auth/MfaService';
import { credentialSecret } from '../integrations/credentialCrypto';
import {
  MAX_CONNECTIONS_PER_TENANT,
  MAX_MODELS_PER_CONNECTION,
  toModelList,
  type OpenRouterConnection,
} from './openRouterConnectionModels';
import { invalidateOpenRouterConnections, listOpenRouterConnections } from './openRouterConnectionStore';

type Env = HonoEnv['Bindings'];

interface UpsertOpenRouterConnectionInput {
  /** Omit to CREATE; supply to update that connection in place. */
  id?: number;
  label: string;
  /** Bare OpenRouter model ids (1..N). */
  models: readonly string[];
  /** Bind/replace the tenant's own OpenRouter key. Omit to leave the stored key untouched. */
  apiKey?: string | null;
  /** Explicitly drop a previously-bound key (fall back to the managed key). */
  clearKey?: boolean;
}

type UpsertFailure =
  | 'label_required'
  | 'models_required'
  | 'too_many_models'
  | 'invalid_models'
  | 'too_many_connections'
  | 'duplicate_label'
  | 'not_found';

type UpsertResult =
  | { ok: true; connection: OpenRouterConnection }
  | { ok: false; reason: UpsertFailure };

/**
 * Create or update ONE connection. Validation lives here (not in the route) so the HTTP
 * surface and any future caller — a seeding script, an MCP tool — enforce the same limits.
 * Returns a discriminated result rather than throwing, because every failure here is a
 * user-correctable 400, not an exception.
 */
export async function upsertOpenRouterConnection(
  env: Env,
  tenantId: number,
  input: UpsertOpenRouterConnectionInput,
  userId: string | null,
): Promise<UpsertResult> {
  const label = input.label.trim();
  if (!label) return { ok: false, reason: 'label_required' };
  const models = [...new Set(input.models.map((m) => m.trim()).filter(Boolean))];
  if (models.length === 0) return { ok: false, reason: 'models_required' };
  if (models.length > MAX_MODELS_PER_CONNECTION) return { ok: false, reason: 'too_many_models' };
  // OpenRouter ids are `<author>/<slug>`. Reject routing prefixes, whitespace,
  // URLs and control characters at the trust boundary; the UI catalog is not a
  // security boundary and API callers can submit arbitrary JSON.
  if (models.some((model) => !/^[A-Za-z0-9._-]+\/[A-Za-z0-9._:+-]+$/.test(model))) {
    return { ok: false, reason: 'invalid_models' };
  }

  const db = buildDatabase(env);
  const existing = await listOpenRouterConnections(env, tenantId);
  if (input.id == null && existing.length >= MAX_CONNECTIONS_PER_TENANT) {
    return { ok: false, reason: 'too_many_connections' };
  }
  // Case-insensitive, matching the unique index — so the conflict is reported as a friendly
  // 409 instead of surfacing a raw constraint violation.
  const clash = existing.find((c) => c.label.toLowerCase() === label.toLowerCase() && c.id !== input.id);
  if (clash) return { ok: false, reason: 'duplicate_label' };

  const apiKey = input.apiKey?.trim();
  const keyEnc = apiKey
    ? await encryptSecretForStorage(apiKey, credentialSecret(env), { tenantId })
    : null;

  let row: { id: number; label: string; models: unknown; priority: number | null; keyEnc: string | null } | undefined;
  if (input.id == null) {
    [row] = await db
      .insert(tenantOpenRouterConnections)
      .values({ tenantId, label, models, keyEnc, createdByUserId: userId })
      .returning({
        id: tenantOpenRouterConnections.id,
        label: tenantOpenRouterConnections.label,
        models: tenantOpenRouterConnections.models,
        priority: tenantOpenRouterConnections.priority,
        keyEnc: tenantOpenRouterConnections.keyEnc,
      });
  } else {
    [row] = await db
      .update(tenantOpenRouterConnections)
      .set({
        label,
        models,
        // Three distinct intents, and only an explicit one may touch the stored secret:
        // a new key replaces it, `clearKey` drops it, and neither leaves it alone — so
        // renaming a connection or editing its model list can't silently unbind the key.
        ...(keyEnc ? { keyEnc } : input.clearKey ? { keyEnc: null } : {}),
        updatedAt: sql`NOW()`,
      })
      .where(and(
        eq(tenantOpenRouterConnections.tenantId, tenantId),
        eq(tenantOpenRouterConnections.id, input.id),
      ))
      .returning({
        id: tenantOpenRouterConnections.id,
        label: tenantOpenRouterConnections.label,
        models: tenantOpenRouterConnections.models,
        priority: tenantOpenRouterConnections.priority,
        keyEnc: tenantOpenRouterConnections.keyEnc,
      });
    if (!row) return { ok: false, reason: 'not_found' };
  }

  await invalidateOpenRouterConnections(env, tenantId);
  return {
    ok: true,
    connection: {
      id: row!.id,
      label: row!.label,
      models: toModelList(row!.models),
      hasKey: !!row!.keyEnc,
      priority: row!.priority,
    },
  };
}
