-- 0004 · HOST-G015 — apps-track twin of migrations/1418: site_collections.created_by_conversion.
--
-- Expand-only and idempotent: an additive column with a constant default, so the old Worker keeps working. Set only by
-- server conversion's own insert (`serverConversion/collections.ts`), so a `srv-` collection someone else made is never
-- claimed. No backfill: conversion had not shipped. A missing table is skipped. migrate.mjs runs this file as one
-- transaction, so `SET LOCAL lock_timeout` makes it fail fast rather than block live site traffic.
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('public.site_collections') IS NULL THEN
    RETURN;
  END IF;
  ALTER TABLE site_collections ADD COLUMN IF NOT EXISTS created_by_conversion BOOLEAN NOT NULL DEFAULT false;
  COMMENT ON COLUMN site_collections.created_by_conversion IS 'Server conversion (HOST-G015) created this srv- collection. Set only by conversion''s own insert, so a collection someone else made is never claimed by it.';
END $$;
