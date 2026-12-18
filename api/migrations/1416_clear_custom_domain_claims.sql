-- 1416 · HOST-G016: clear every custom-domain claim on project_sites (data only, idempotent).
--
-- Platform-hosted custom domains are retired (user decision 2026-12-18: no Cloudflare for SaaS on the $0
-- platform). Cloudflare for SaaS was never enabled on any deployment (CLOUDFLARE_SAAS_API_TOKEN was never set),
-- so no row ever received a certificate, and nothing can release a claim any more: the claim / verify / release
-- routes are gone. A claimed hostname left on a row would still hold the platform-wide unique index and, before
-- `liveSiteHost`, leaked into form endpoints and emails. So EVERY row is reset — `active` included.
--
-- The columns stay (expand/contract): dropping custom_domain* and uq_project_sites_custom_domain is the later
-- contract step. The apps track carries the same reset (apps-migrations/0003) for a split apps database; on an
-- unsplit database project_sites lives here, and a missing table is skipped.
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
