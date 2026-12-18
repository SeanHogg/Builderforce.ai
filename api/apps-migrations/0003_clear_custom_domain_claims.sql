-- 0003 · HOST-G016 — apps-track twin of migrations/1416: clear every custom-domain claim on project_sites.
--
-- Data only and idempotent. Platform-hosted custom domains are retired (no Cloudflare for SaaS); it was never
-- enabled, so no row ever had a certificate, and nothing can release a claim any more. Every row is reset,
-- `active` included. The columns stay; dropping them is the later contract step. A missing table is skipped.
-- migrate.mjs runs this file as one transaction, so `SET LOCAL lock_timeout` makes it fail fast rather than
-- block live site traffic.
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('public.project_sites') IS NULL THEN
    RETURN;
  END IF;
  UPDATE project_sites
     SET custom_domain             = NULL,
         custom_domain_status      = 'unset',
         custom_domain_token       = NULL,
         custom_domain_hostname_id = NULL,
         custom_domain_error       = NULL,
         custom_domain_verified_at = NULL
   WHERE custom_domain IS NOT NULL
      OR custom_domain_status <> 'unset'
      OR custom_domain_token IS NOT NULL
      OR custom_domain_hostname_id IS NOT NULL
      OR custom_domain_error IS NOT NULL
      OR custom_domain_verified_at IS NOT NULL;
END $$;
