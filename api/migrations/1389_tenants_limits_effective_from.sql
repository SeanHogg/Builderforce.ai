-- 1389 · tenants.limits_effective_from — plan-limit changes apply to NEW billing periods.
-- A paid subscriber stamped with a future instant keeps the frozen legacy limits until then;
-- NULL means the current limit table applies now, so new tenants and every unstamped row get
-- the new limits immediately (the backfill is "leave NULL"). The `plan-change-notice` operation
-- stamps existing paid tenants from their subscription's current_period_end.
--
-- Two more one-fact-per-tenant columns track that operation pair: `plan_change_notified_at`
-- (the owners were mailed; the dedupe key) and `plan_price_migrated_at` (the subscription item
-- was moved to the new price; the once-only marker for `plan-price-migrate`).
--
-- Expand only: three nullable columns are added; nothing existing is altered or dropped.

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS limits_effective_from timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS plan_change_notified_at timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS plan_price_migrated_at timestamptz;
