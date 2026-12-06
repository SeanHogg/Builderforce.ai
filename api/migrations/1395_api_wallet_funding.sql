-- 1395 · api_wallet_funding — the API wallet's auto-reload rule and saved card (zero-cost-platform §8.5).
-- One row per tenant. The balance itself stays in ledger_entries (denomination 'api_usd'); this holds
-- only what the ledger cannot: the owner's opt-in rule (threshold, reload amount, monthly ceiling) and
-- the processor customer / payment method a top-up checkout saved for off-session reloads.
-- Expand only: a new table, nothing existing is altered.

CREATE TABLE IF NOT EXISTS api_wallet_funding (
  tenant_id integer PRIMARY KEY,
  auto_reload_enabled boolean NOT NULL DEFAULT false,
  threshold_cents integer,
  reload_cents integer,
  monthly_ceiling_cents integer,
  stripe_customer_id varchar(255),
  stripe_payment_method_id varchar(255),
  disabled_reason varchar(32),
  updated_at timestamptz NOT NULL DEFAULT now()
);
