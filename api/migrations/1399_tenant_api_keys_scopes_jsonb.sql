-- 1399 · tenant_api_keys.scopes text -> jsonb, EXPAND step (AI-G025).
-- A jsonb twin of the text column. Readers prefer `scopes_json` and fall back to the text, writers
-- write both, and the backfill below parses what is already stored. The text column is dropped by
-- the Phase 6 contract push, never here. A row whose text is not a JSON array stays NULL in the
-- twin (read as "no list" by the text fallback, exactly as `deserializeScopes` does).
ALTER TABLE tenant_api_keys ADD COLUMN IF NOT EXISTS scopes_json JSONB;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT id, scopes FROM tenant_api_keys WHERE scopes IS NOT NULL AND scopes_json IS NULL LOOP
    BEGIN
      IF jsonb_typeof(r.scopes::jsonb) = 'array' THEN
        UPDATE tenant_api_keys SET scopes_json = r.scopes::jsonb WHERE id = r.id;
      END IF;
    EXCEPTION WHEN others THEN
      NULL; -- malformed text: leave the twin NULL, the fallback reads the text
    END;
  END LOOP;
END $$;
