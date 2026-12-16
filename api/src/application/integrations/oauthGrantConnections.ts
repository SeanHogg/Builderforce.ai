/**
 * The row lifecycle every OAuth-grant connection table shares — connected
 * mailboxes (`mailbox_connections`) and connected drives (`drive_connections`):
 * save a completed grant SEALED, and mark a grant the provider has revoked.
 *
 * Both tables carry the same grant columns (`token_enc`/`token_iv`, `expires_at`,
 * `scope`, `status`, `last_error`) under the same natural key (tenant, user,
 * provider, account), so the upsert and the revocation are written once here.
 * What differs per table is passed in: the view's columns, the view mapper, and
 * the table's own extra values (a mailbox starts with sending OFF; a reconnected
 * drive bumps its cache version).
 */

import { eq, sql } from 'drizzle-orm';
import type { PgColumn, PgTable, SelectedFieldsFlat } from 'drizzle-orm/pg-core';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { scopedToTenant, type TenantOwnedTable } from '../../infrastructure/database/tenantScope';
import { sealOAuthTokens } from './oauthTokenVault';

/** A connection table keyed by (tenant, user, provider, account) that stores a sealed grant. */
export type OAuthGrantConnectionTable = TenantOwnedTable & PgTable & {
  id: PgColumn;
  userId: PgColumn;
  provider: PgColumn;
  accountEmail: PgColumn;
};

/** A completed OAuth grant, as the connect callback hands it over. */
export interface OAuthGrantInput {
  tenantId: number;
  userId: string;
  provider: string;
  accountEmail: string;
  displayName?: string;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  scope?: string;
}

/** What one table adds to the shared grant row: on first insert, and on a re-consent. */
export interface OAuthGrantRowExtras {
  values?: Record<string, unknown>;
  set?: Record<string, unknown>;
}

/**
 * Persist a completed OAuth grant, replacing any previous grant on the same
 * account. The upsert target is the natural key, so re-consenting refreshes the
 * grant in place rather than accumulating a row per consent — and RESETS
 * `status` to `connected`, which is how a person recovers a revoked grant by
 * simply reconnecting. The token is sealed before it reaches the row; only
 * `columns` are returned, so the sealed blob never leaves the table.
 */
export async function saveOAuthGrantConnection<Row, View>(
  db: Db,
  env: Env,
  table: OAuthGrantConnectionTable,
  columns: SelectedFieldsFlat,
  input: OAuthGrantInput,
  toView: (row: Row) => View,
  extras: OAuthGrantRowExtras = {},
): Promise<View> {
  const expiresAtMs = input.expiresInSeconds ? Date.now() + input.expiresInSeconds * 1000 : undefined;
  const sealed = await sealOAuthTokens(env, input.tenantId, {
    accessToken: input.accessToken,
    refreshToken: input.refreshToken,
    expiresAtMs,
    scope: input.scope,
  });
  const grant = {
    tokenEnc: sealed.enc,
    tokenIv: sealed.iv,
    expiresAt: expiresAtMs ? new Date(expiresAtMs) : null,
    scope: input.scope ?? '',
    displayName: (input.displayName ?? '').slice(0, 255),
    status: 'connected',
    lastError: null,
  };

  const [row] = await db
    .insert(table)
    .values({
      tenantId: input.tenantId,
      userId: input.userId,
      provider: input.provider,
      accountEmail: input.accountEmail.toLowerCase(),
      ...grant,
      ...extras.values,
    } as never)
    .onConflictDoUpdate({
      target: [table.tenantId, table.userId, table.provider, table.accountEmail],
      // Reconnecting IS the recovery path for a revoked grant: `grant` carries `status: 'connected'`.
      set: { ...grant, ...extras.set, updatedAt: sql`NOW()` } as never,
    })
    .returning(columns);
  return toView(row as unknown as Row);
}

/** The provider refused the grant for good (consent removed, refresh token rejected): say so on the row. */
export async function markOAuthGrantRevoked(
  db: Db,
  table: OAuthGrantConnectionTable,
  tenantId: number,
  connectionId: number,
  error: string,
): Promise<void> {
  await db
    .update(table)
    .set({ status: 'revoked', lastError: error.slice(0, 1_000), updatedAt: sql`NOW()` } as never)
    .where(scopedToTenant(table, tenantId, eq(table.id, connectionId)));
}
