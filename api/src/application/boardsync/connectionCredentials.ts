/**
 * The provider credentials behind a board connection, decrypted. Separate from the board store so a
 * caller that only needs a credential (spec import, migration) does not depend on the ticket writer.
 *
 * Decryption is the canonical per-tenant AES-256-GCM helper (`integrations/credentialCrypto`): v2
 * per-tenant keys, with the legacy v1 global-key fallback.
 */
import { and, eq } from 'drizzle-orm';
import { integrationCredentials } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { decryptCredentials } from '../integrations/credentialCrypto';

/** Load + decrypt a board connection's provider credentials. Tenant-scoped. */
export async function loadConnectionCredentials(
  db: Db,
  tenantId: number,
  credentialId: string | null,
  secret: string,
): Promise<{ credentials: Record<string, unknown>; baseUrl: string | null } | null> {
  if (!credentialId) return { credentials: {}, baseUrl: null };
  const [row] = await db
    .select()
    .from(integrationCredentials)
    .where(and(
      eq(integrationCredentials.id, credentialId),
      eq(integrationCredentials.tenantId, tenantId),
      eq(integrationCredentials.isEnabled, true),
    ))
    .limit(1);
  if (!row) return null;
  const creds = await decryptCredentials(row.credentialsEnc, row.iv, secret, tenantId);
  if (!creds) return null;
  return { credentials: creds, baseUrl: row.baseUrl };
}
