-- 1400 · Zero-cost platform, Phase 6 — the CONTRACT push, PUSH 1 of 2 (HOST-G043; pairs with 1382-1399).
--
-- Expand/contract: 1382-1399 added what the new code reads and kept every column the old code
-- reads. Migrations apply BEFORE the new Worker goes live, and the live Worker still declares and
-- selects the columns below, so the DROPS are HELD for a second push (after this Worker is live).
-- This push carries only what is safe while the old Worker is still serving:
--
--   HELD (not in this file; see held-migrations/zero_cost_contract_drop.sql):
--     tenants.paid_overflow_daily_cap  (0130)  the daily paid-overflow $ cap
--     tenants.premium_daily_cap        (0952)  the daily premium $ cap
--     tenants.image_credits_daily_limit (0131) the daily image-credit override
--     tenant_api_keys.scopes (text, 0070)      replaced by `scopes_json` (1399)
--   The gateway decides paid overflow, premium pins and media from the AI-credit wallet, so no new
--   code reads or writes them; the Drizzle schema keeps them declared (@deprecated) until the drop.
--   There is no Spawn-token COLUMN to drop: `spawn_tokens` is a `ledger_entries.denomination`
--   value (1386 moved the balances to `ai_credits` and left the rows in place), so the ledger rows
--   stay as history. `users.spawn_trial_at` is live and stays.
--
-- 1. tenant_api_keys.scopes_json backfill: 1399's backfill, repeated so a key minted text-only
--    during the previous deploy window gets its jsonb twin before the new Worker (which reads
--    jsonb only) goes live. A row whose text is not a JSON array keeps a NULL twin, which reads as
--    "no list" (unrestricted) exactly as the text fallback did. The text column is NOT dropped.
--
-- 2. agent_hosts.connected (1387) becomes NOT NULL DEFAULT false: the relay Durable Object writes it
--    on every attach and detach, so a NULL is only a row the DO never touched, and "never attached"
--    is offline. `connected_at` stays: it is a timestamp, no longer part of the online rule.
--
-- 3. tenants.limits_effective_from (1389) is deliberately LEFT NULLABLE. NULL carries meaning: "not
--    stamped, the current limit table applies now" (domain/tenant/tenantLimits.ts). Only the
--    `plan-change-notice` operation stamps a future instant, and only for existing paid
--    subscribers; a new or unstamped tenant has none. A NOT NULL needs a sentinel, which would
--    turn "no legacy hold" into a fake date that every reader and `plan-price-migrate`
--    (`limits_effective_from <= now`) would then have to special-case. `plan_change_notified_at`
--    and `plan_price_migrated_at` are once-only markers and stay nullable for the same reason.
--
-- NOT touched: the held embedding contract (1372) columns and the 1347 legacy refs.
--
-- Idempotent: the backfills match nothing on a second run, SET NOT NULL and SET DEFAULT may be repeated.

-- 1. Carry any text-only scope list across (the text column stays).
DO $$
DECLARE r RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'tenant_api_keys' AND column_name = 'scopes'
  ) THEN
    FOR r IN EXECUTE 'SELECT id, scopes FROM tenant_api_keys WHERE scopes IS NOT NULL AND scopes_json IS NULL' LOOP
      BEGIN
        IF jsonb_typeof(r.scopes::jsonb) = 'array' THEN
          UPDATE tenant_api_keys SET scopes_json = r.scopes::jsonb WHERE id = r.id;
        END IF;
      EXCEPTION WHEN others THEN
        NULL; -- malformed text: leave the twin NULL (read as "no list")
      END;
    END LOOP;
  END IF;
END $$;

-- 2. Presence is always written: backfill the never-attached rows, then forbid NULL.
UPDATE agent_hosts SET connected = false WHERE connected IS NULL;
ALTER TABLE agent_hosts ALTER COLUMN connected SET DEFAULT false;
ALTER TABLE agent_hosts ALTER COLUMN connected SET NOT NULL;
