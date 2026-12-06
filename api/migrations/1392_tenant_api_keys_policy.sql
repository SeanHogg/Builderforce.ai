-- 1392 · tenant_api_keys policy for the pay-as-you-go API (zero-cost-platform §8.4):
--   default_baseline     the model a `builderforce/auto` call's savings are measured against (NULL = platform default)
--   monthly_budget_cents the most the key may be charged per calendar month (NULL = no budget beyond the wallet)
--   rpm                  requests per minute for this key, on top of the tenant limit (NULL = tenant limit only)
-- Expand only: all nullable, no backfill.
ALTER TABLE tenant_api_keys ADD COLUMN IF NOT EXISTS default_baseline VARCHAR(200);
ALTER TABLE tenant_api_keys ADD COLUMN IF NOT EXISTS monthly_budget_cents INTEGER;
ALTER TABLE tenant_api_keys ADD COLUMN IF NOT EXISTS rpm INTEGER;
