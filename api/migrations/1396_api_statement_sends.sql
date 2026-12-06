-- 1396 · api_statement_sends — which monthly API-wallet statements were already mailed.
-- The primary key (tenant, month) is the dedupe: a statement is claimed by inserting its row, so a
-- second request in the same month (or a race between the Billing open and the first debit of the
-- month) sends nothing. There is no cron; the sends are lazy (zero-cost-platform §8.5).
-- Expand only: a new table, nothing existing is altered.

CREATE TABLE IF NOT EXISTS api_statement_sends (
  tenant_id integer NOT NULL,
  month varchar(7) NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, month)
);
