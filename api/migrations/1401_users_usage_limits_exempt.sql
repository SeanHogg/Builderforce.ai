-- 1401 · users.usage_limits_exempt — per-user override of the plan usage-limit exemption.
-- NULL = default (exempt iff users.is_superadmin); true = exempt from plan usage limits and their
-- upgrade walls; false = enforced, even for a superadmin (so the owner can test the Free experience).
-- Superadmin AUTHORITY (admin routes, admin tools, mediation) still reads is_superadmin only.
-- Resolved everywhere as coalesce(usage_limits_exempt, is_superadmin)
-- (api/src/infrastructure/database/usageLimitsExemptSql.ts). Additive and nullable: no backfill.
ALTER TABLE users ADD COLUMN IF NOT EXISTS usage_limits_exempt BOOLEAN;
