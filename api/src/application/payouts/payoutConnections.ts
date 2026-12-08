/**
 * How a payout destination is stored on the kernel `connections` table: the
 * capability, the sealed-secret purpose, the config facts, the shared predicates
 * and the public view. `PayoutAccountService` is the only writer.
 */

import { and, eq, sql, type SQL } from 'drizzle-orm';
import { connections } from '../../infrastructure/database/schema';
import type { PayoutProviderName } from './payoutProviders';

/** A connected destination as any surface may see it — never a credential. */
export interface PayoutAccountView {
  id: number;
  provider: PayoutProviderName;
  label: string;
  currency: string | null;
  country: string | null;
  status: string;
  isDefault: boolean;
  lastError: string | null;
  lastPayoutAtISO: string | null;
  connectedAtISO: string;
}

/** The kernel capability that makes a `connections` row a payout destination. */
export const PAYOUT = 'payout';

/**
 * The purpose of the sealed secret. A payout credential is a stored vendor
 * credential rather than an OAuth grant — typed bank fields for `bank`, an API
 * credential for the rest — so it takes the kernel's existing `api_key` purpose.
 */
export const PAYOUT_SECRET = 'api_key';

export type ConnectionRow = typeof connections.$inferSelect;

/**
 * The three facts a payout destination has that a mailbox does not.
 *
 * They live in the kernel's `config` rather than in three added columns, because
 * a column every other capability leaves null is how a shared table turns back
 * into six. `isDefault` is still enforced as data — migration 0459 puts a partial
 * unique index on this exact expression.
 */
export interface PayoutConfig {
  currency?: string | null;
  country?: string | null;
  isDefault?: boolean;
}

const payoutConfig = (row: ConnectionRow): PayoutConfig => (row.config ?? {}) as PayoutConfig;

/** SQL for "this row is the default", shared by the ordering and the lookup so
 *  the predicate and the partial index can never drift apart. */
export const IS_DEFAULT = sql`coalesce(${connections.config}->>'isDefault', 'false') = 'true'`;

/** One person's payout connections in one workspace, narrowed by `extra`. */
export const ownPayouts = (tenantId: number, userId: string, ...extra: Array<SQL | undefined>) => and(
  eq(connections.tenantId, tenantId),
  eq(connections.userId, userId),
  eq(connections.capability, PAYOUT),
  ...extra,
);

export function view(row: ConnectionRow): PayoutAccountView {
  const config = payoutConfig(row);
  return {
    id: row.id,
    provider: row.vendor as PayoutProviderName,
    label: row.displayName,
    currency: config.currency ?? null,
    country: config.country ?? null,
    status: row.status,
    isDefault: config.isDefault === true,
    lastError: row.lastError,
    lastPayoutAtISO: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    connectedAtISO: row.createdAt.toISOString(),
  };
}
