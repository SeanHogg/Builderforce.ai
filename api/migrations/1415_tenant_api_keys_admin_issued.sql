-- 1415 · Tenant API keys: record that a key was minted from the admin console (expand-only, idempotent).
--
-- A `bfk_*` key runs as its creator's membership in the workspace. Before this release the gateway had no rule for a
-- creator who is NOT a member: every such key ran as an anonymous DEVELOPER — a removed member's key, a demoted or
-- suspended admin's key, a superadmin removed from workspace X (an escalation for a key that had run as VIEWER). There
-- was nothing to tell an admin-console key from a member key whose creator had left.
--
-- `admin_issued` is set by the platform route (`createPlatformTenantApiKeyRoutes`) and is the ONLY thing that lets a
-- non-member creator vouch for a key, and then only while that creator is a live, unsuspended superadmin
-- (`resolveAdminIssuer`). Not `client`: a non-null `client` also takes the key off the API wallet.
--
-- Backfill (one time; never repeated after the deploy window — a key the old Worker mints in the window stays unmarked
-- and is refused, and the admin re-mints it). A key is marked only when ALL hold:
--   • its creator is a superadmin, and is NOT an active member of the key's workspace;
--   • `client IS NULL` (a device sign-in key is only ever minted for a member, so its creator was removed);
--   • AND either the key carries the admin route's default name ('Admin-issued tenant API key'), or the creator has
--     NO tenant_members row of any status in that workspace (they never belonged, so only the console could mint it).
-- A superadmin non-member key that fails the last test is AMBIGUOUS: it stays unmarked (fail-closed); any still in use
-- must be re-minted by an admin.
--
-- The counts below are RAISE NOTICEs, visible under psql and PGlite only: `scripts/migrate.mjs` applies files through
-- Neon HTTP `sql.transaction`, which returns no NOTICEs, so a deploy does not show them. The operator reads them with
-- the read-only rollout queries instead (`api/migrations/notes/1415_rollout_queries.sql`, linked from the SEC-G022
-- entry in DONE.md): marked, ambiguous (with the latest use), refused, and creator-less keys.
SET LOCAL lock_timeout = '5s';

ALTER TABLE tenant_api_keys ADD COLUMN IF NOT EXISTS admin_issued BOOLEAN NOT NULL DEFAULT false;

DO $$
DECLARE
  marked_count      integer;
  ambiguous_count   integer;
  ambiguous_last    timestamptz;
  refused_count     integer;
  creatorless_count integer;
BEGIN
  UPDATE tenant_api_keys k
     SET admin_issued = true
    FROM users u
   WHERE u.id = k.created_by_user_id
     AND u.is_superadmin = true
     AND k.admin_issued = false
     AND k.client IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM tenant_members tm
        WHERE tm.tenant_id = k.tenant_id
          AND tm.user_id = k.created_by_user_id
          AND tm.is_active = true
     )
     AND (
       k.name = 'Admin-issued tenant API key'
       OR NOT EXISTS (
         SELECT 1 FROM tenant_members tm
          WHERE tm.tenant_id = k.tenant_id
            AND tm.user_id = k.created_by_user_id
       )
     );
  GET DIAGNOSTICS marked_count = ROW_COUNT;

  -- Superadmin, non-member creator, live key, NOT marked: refused from this release on.
  SELECT count(*), max(k.last_used_at)
    INTO ambiguous_count, ambiguous_last
    FROM tenant_api_keys k
    JOIN users u ON u.id = k.created_by_user_id
   WHERE u.is_superadmin = true
     AND k.admin_issued = false
     AND k.client IS NULL
     AND k.revoked_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM tenant_members tm
        WHERE tm.tenant_id = k.tenant_id
          AND tm.user_id = k.created_by_user_id
          AND tm.is_active = true
     );

  -- Non-superadmin creator who is no longer an active member: these ran as DEVELOPER and are now refused.
  SELECT count(*)
    INTO refused_count
    FROM tenant_api_keys k
    JOIN users u ON u.id = k.created_by_user_id
   WHERE u.is_superadmin = false
     AND k.revoked_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM tenant_members tm
        WHERE tm.tenant_id = k.tenant_id
          AND tm.user_id = k.created_by_user_id
          AND tm.is_active = true
     );

  -- No recorded creator (never recorded, or the creator was deleted): these run as read-only VIEWER.
  SELECT count(*)
    INTO creatorless_count
    FROM tenant_api_keys k
   WHERE k.created_by_user_id IS NULL
     AND k.revoked_at IS NULL;

  RAISE NOTICE '1415 tenant_api_keys.admin_issued: % key(s) marked admin-issued', marked_count;
  RAISE NOTICE '1415 tenant_api_keys.admin_issued: % ambiguous live key(s) (superadmin non-member creator, not marked) now refused; last used %',
    ambiguous_count, coalesce(ambiguous_last::text, 'never');
  RAISE NOTICE '1415 tenant_api_keys.admin_issued: % live key(s) now refused (creator is a non-superadmin who is no longer a member)', refused_count;
  RAISE NOTICE '1415 tenant_api_keys.admin_issued: % live creator-less key(s) (run as read-only VIEWER)', creatorless_count;
END $$;

-- The trigger below finds a deleted user's keys by creator on every user delete: index the column.
CREATE INDEX IF NOT EXISTS tenant_api_keys_created_by_user_id_idx ON tenant_api_keys (created_by_user_id);

-- Deleting a user revokes the keys they minted. The FK is `ON DELETE SET NULL`, and a creator-less key runs as
-- read-only VIEWER — so without this a deleted user's key would live on, anonymously. There is no in-app user
-- delete (accounts are removed in the database), so the rule lives on the table, where every delete path meets it.
-- BEFORE DELETE: it runs before the FK nulls `created_by_user_id`, while the creator can still be matched. Keys that
-- were already creator-less are untouched (they stay VIEWER). A cached key envelope still names its creator, and the
-- gateway refuses a creator with no membership and no live superadmin row, so the cache fails closed too.
CREATE OR REPLACE FUNCTION revoke_tenant_api_keys_of_deleted_user() RETURNS trigger AS $$
BEGIN
  UPDATE tenant_api_keys
     SET revoked_at = now()
   WHERE created_by_user_id = OLD.id
     AND revoked_at IS NULL;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_revoke_tenant_api_keys ON users;
CREATE TRIGGER users_revoke_tenant_api_keys
  BEFORE DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION revoke_tenant_api_keys_of_deleted_user();
