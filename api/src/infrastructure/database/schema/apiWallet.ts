/**
 * Schema: the API wallet's funding settings and statement ledger of sends (migrations 1395, 1396).
 *
 * The balance itself is NOT here — it is `ledger_entries` in the `api_usd` denomination
 * (`application/apiWallet/apiLedger.ts`). These two tables hold the only facts the
 * ledger cannot: what the owner asked for, and which monthly statements were already mailed.
 *
 * `api_wallet_funding` is ONE ROW PER TENANT: the auto-reload rule (opt-in; threshold, reload
 * amount, monthly ceiling) and the saved card it charges off-session. The tenant is a plain id,
 * never a key — cross-domain references are ids. A decline switches the rule off and records why
 * in `disabled_reason`, so the settings page can say so.
 *
 * `api_statement_sends` is one row per tenant per statement month: its primary key IS the dedupe
 * (the claim is an insert; the loser of a race inserts nothing and sends nothing).
 */
import { boolean, integer, pgTable, primaryKey, timestamp, varchar } from 'drizzle-orm/pg-core';

export const apiWalletFunding = pgTable('api_wallet_funding', {
  tenantId:              integer('tenant_id').primaryKey(),
  autoReloadEnabled:     boolean('auto_reload_enabled').notNull().default(false),
  /** Reload when the balance falls below this many cents. */
  thresholdCents:        integer('threshold_cents'),
  /** Cents charged by each reload. */
  reloadCents:           integer('reload_cents'),
  /** Most cents auto-reload may add in one calendar month (UTC). */
  monthlyCeilingCents:   integer('monthly_ceiling_cents'),
  /** The processor's customer and payment method the reload charges, saved by a top-up checkout. */
  stripeCustomerId:      varchar('stripe_customer_id', { length: 255 }),
  stripePaymentMethodId: varchar('stripe_payment_method_id', { length: 255 }),
  /** Why the rule is off when the platform (not the owner) turned it off: `card_declined`. */
  disabledReason:        varchar('disabled_reason', { length: 32 }),
  updatedAt:             timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const apiStatementSends = pgTable('api_statement_sends', {
  tenantId: integer('tenant_id').notNull(),
  /** The statement's month, `YYYY-MM` (UTC). */
  month:    varchar('month', { length: 7 }).notNull(),
  sentAt:   timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.month] }),
]);
