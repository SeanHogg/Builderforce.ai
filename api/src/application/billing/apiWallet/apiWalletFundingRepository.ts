/**
 * The API wallet's funding settings — `api_wallet_funding`, one row per tenant — and the one
 * ledger read the monthly ceiling needs. The only reader and writer of that table.
 */
import { and, eq, gte, like, sql } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import { apiWalletFunding, ledgerEntries } from '../../../infrastructure/database/schema';
import { excluded } from '../../../infrastructure/database/upsert';
import { API_USD } from '../../kernel/denominations';
import { API_RELOAD_REFERENCE_PREFIX } from './apiFunding';

export interface AutoReloadRule {
  enabled: boolean;
  thresholdCents: number | null;
  reloadCents: number | null;
  monthlyCeilingCents: number | null;
}

export interface FundingSettings extends AutoReloadRule {
  /** Whether a card is saved for off-session reloads (the ids themselves never leave the server). */
  hasSavedCard: boolean;
  stripeCustomerId: string | null;
  stripePaymentMethodId: string | null;
  /** Set when the platform switched the rule off (`card_declined`). */
  disabledReason: string | null;
}

const NO_SETTINGS: FundingSettings = {
  enabled: false, thresholdCents: null, reloadCents: null, monthlyCeilingCents: null,
  hasSavedCard: false, stripeCustomerId: null, stripePaymentMethodId: null, disabledReason: null,
};

export async function loadFundingSettings(db: Db, tenantId: number): Promise<FundingSettings> {
  const [row] = await db.select().from(apiWalletFunding).where(eq(apiWalletFunding.tenantId, tenantId)).limit(1);
  if (!row) return NO_SETTINGS;
  return {
    enabled: row.autoReloadEnabled,
    thresholdCents: row.thresholdCents,
    reloadCents: row.reloadCents,
    monthlyCeilingCents: row.monthlyCeilingCents,
    hasSavedCard: Boolean(row.stripeCustomerId && row.stripePaymentMethodId),
    stripeCustomerId: row.stripeCustomerId,
    stripePaymentMethodId: row.stripePaymentMethodId,
    disabledReason: row.disabledReason,
  };
}

/** Store the owner's rule. Re-enabling clears a previous decline reason. */
export async function saveAutoReloadRule(db: Db, tenantId: number, rule: AutoReloadRule): Promise<void> {
  const values = {
    autoReloadEnabled: rule.enabled,
    thresholdCents: rule.thresholdCents,
    reloadCents: rule.reloadCents,
    monthlyCeilingCents: rule.monthlyCeilingCents,
    disabledReason: null,
    updatedAt: new Date(),
  };
  await db.insert(apiWalletFunding).values({ tenantId, ...values }).onConflictDoUpdate({
    target: apiWalletFunding.tenantId,
    set: {
      autoReloadEnabled: excluded(apiWalletFunding.autoReloadEnabled),
      thresholdCents: excluded(apiWalletFunding.thresholdCents),
      reloadCents: excluded(apiWalletFunding.reloadCents),
      monthlyCeilingCents: excluded(apiWalletFunding.monthlyCeilingCents),
      disabledReason: excluded(apiWalletFunding.disabledReason),
      updatedAt: excluded(apiWalletFunding.updatedAt),
    },
  });
}

/** Remember the card a top-up checkout saved; the rule itself is untouched (and off until the owner opts in). */
export async function saveFundingCard(db: Db, tenantId: number, card: { customerId: string; paymentMethodId: string }): Promise<void> {
  await db.insert(apiWalletFunding)
    .values({ tenantId, stripeCustomerId: card.customerId, stripePaymentMethodId: card.paymentMethodId })
    .onConflictDoUpdate({
      target: apiWalletFunding.tenantId,
      set: {
        stripeCustomerId: excluded(apiWalletFunding.stripeCustomerId),
        stripePaymentMethodId: excluded(apiWalletFunding.stripePaymentMethodId),
        // A fresh card is a second chance: a decline's switch-off no longer describes it.
        disabledReason: sql`null`,
        updatedAt: sql`now()`,
      },
    });
}

/** Switch the rule off because the platform had to (a decline). */
export async function disableAutoReload(db: Db, tenantId: number, reason: 'card_declined'): Promise<void> {
  await db.update(apiWalletFunding)
    .set({ autoReloadEnabled: false, disabledReason: reason, updatedAt: new Date() })
    .where(eq(apiWalletFunding.tenantId, tenantId));
}

/** What auto-reload has added since `since` (cents) and how many reloads that was. */
export async function autoReloadedSince(db: Db, tenantId: number, since: Date): Promise<{ cents: number; count: number }> {
  const [row] = await db
    .select({
      cents: sql<string>`coalesce(sum(${ledgerEntries.amount}), 0)`,
      count: sql<string>`count(*)`,
    })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenantId),
      eq(ledgerEntries.denomination, API_USD),
      eq(ledgerEntries.entryKind, 'grant'),
      like(ledgerEntries.reference, `${API_RELOAD_REFERENCE_PREFIX}%`),
      gte(ledgerEntries.occurredAt, since),
    ));
  return { cents: Math.round(Number(row?.cents ?? 0)), count: Number(row?.count ?? 0) };
}
