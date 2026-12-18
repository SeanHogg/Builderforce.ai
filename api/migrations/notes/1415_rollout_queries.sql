-- SEC-G022 · migration 1415 rollout queries. READ-ONLY; NOT a migration.
--
-- This directory is never applied: `scripts/migrate.mjs` lists only the `*.sql` files directly in `api/migrations`
-- (`migrationFiles`, not recursive). Run these by hand (psql / the Neon console) after 1415 has applied. Its own
-- RAISE NOTICE counts are not shown by the deploy (Neon HTTP `sql.transaction` returns no NOTICEs), so these are how
-- the operator sees what the backfill marked and which live keys the new rule refuses.

-- 1. Keys marked admin-issued (by the backfill, or minted from the admin console since).
SELECT count(*) AS marked
  FROM tenant_api_keys k
 WHERE k.admin_issued = true;

-- 2. AMBIGUOUS: superadmin creator, not an active member, no device client, live, NOT marked — refused from 1415 on.
--    Re-mint from the admin console any that are still in use (see the latest use).
SELECT count(*) AS ambiguous, max(k.last_used_at) AS ambiguous_last_used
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

-- 3. REFUSED: a non-superadmin creator who is no longer an active member. These ran as DEVELOPER before 1415.
SELECT count(*) AS refused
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

-- 4. CREATOR-LESS live keys (never recorded, or the creator was deleted before 1415): these run as read-only VIEWER.
SELECT count(*) AS creatorless
  FROM tenant_api_keys k
 WHERE k.created_by_user_id IS NULL
   AND k.revoked_at IS NULL;
