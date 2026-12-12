-- Push 2b of HOST-G043 (zero-cost platform, Phase 6 CONTRACT; pairs with 1382-1400).
-- Runs after push 2a's Worker deployed (Release 648397d6b, 2026-12-10).
-- Push 2a removed the four Drizzle declarations from api/src/infrastructure/database/schema/identity.ts;
-- the previous Worker declared these columns and its argument-less Drizzle select() / returning()
-- enumerated every declared column, so dropping them any earlier would fail with "column does not exist"
-- and make a rollback impossible. The deploy runs migrations BEFORE the new Worker goes live.
--
-- Idempotent: every drop is IF EXISTS; the backfill matches nothing on a second run.

-- api/scripts/migrate.mjs runs each file in one transaction. A contended DROP COLUMN would otherwise
-- queue behind running queries while holding a pending ACCESS EXCLUSIVE lock on `tenants`, blocking every
-- read behind it. With `SET LOCAL lock_timeout` a timeout rolls the file back and fails the deploy cleanly (re-run it).
SET LOCAL lock_timeout = '5s';

-- Carry any text-only scope list across, then drop the text.
DO $$
DECLARE
  r RECORD;
  unparsed text[] := ARRAY[]::text[];
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tenant_api_keys' AND column_name = 'scopes'
  ) THEN
    FOR r IN EXECUTE 'SELECT id, scopes FROM tenant_api_keys WHERE scopes IS NOT NULL AND scopes_json IS NULL' LOOP
      BEGIN
        IF jsonb_typeof(r.scopes::jsonb) = 'array' THEN
          UPDATE tenant_api_keys SET scopes_json = r.scopes::jsonb WHERE id = r.id;
        ELSE
          unparsed := array_append(unparsed, r.id::text);
        END IF;
      EXCEPTION WHEN others THEN
        unparsed := array_append(unparsed, r.id::text); -- malformed text: leave the twin NULL (read as "no list")
      END;
    END LOOP;
    -- These keys become unrestricted permanently once the text is dropped. Neither the Neon HTTP transport nor
    -- migrate.mjs surfaces NOTICE/WARNING output, so do not rely on this being seen. Migration 1400 already ran
    -- the same backfill, so this should match no rows; the check before deploy is
    --   SELECT id FROM tenant_api_keys WHERE scopes IS NOT NULL AND scopes_json IS NULL
    IF coalesce(array_length(unparsed, 1), 0) > 0 THEN
      RAISE WARNING 'tenant_api_keys.scopes: % key(s) whose text is not a JSON array keep a NULL scopes_json: ids %',
        array_length(unparsed, 1), array_to_string(unparsed, ', ');
    END IF;
  END IF;
END $$;

ALTER TABLE tenant_api_keys DROP COLUMN IF EXISTS scopes;

-- The retired tenant caps.
ALTER TABLE tenants
  DROP COLUMN IF EXISTS paid_overflow_daily_cap,
  DROP COLUMN IF EXISTS premium_daily_cap,
  DROP COLUMN IF EXISTS image_credits_daily_limit;
