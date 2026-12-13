-- 1413 · Cross-host workforce checkpoint: the per-save nonce (expand-only, idempotent).
--
-- `workforce_checkpoints.last_save_id` is the nonce the last SUCCESSFUL save carried. A save whose answer was lost in transit
-- is retried by the same host, which then meets a 409 naming the generation it just wrote: the host adopts that generation only
-- when `last_save_id` equals the nonce of the attempt it is retrying (never merely because the owner "looks like" itself — two
-- tabs on one device share a stable host id, and only the nonce tells their writes apart). Additive only; existing rows read ''.
--
-- The checkpoint stays keyed (tenant, application, environment): an application declares ONE workforce per environment, so the
-- manifest's workforce name is not part of the key (renaming it resumes the same state rather than orphaning it).
SET LOCAL lock_timeout = '5s';

ALTER TABLE workforce_checkpoints ADD COLUMN IF NOT EXISTS last_save_id VARCHAR(64) NOT NULL DEFAULT '';
