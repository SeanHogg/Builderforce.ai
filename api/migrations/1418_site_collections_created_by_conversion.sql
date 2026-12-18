-- 1418 · HOST-G015 — record which site collections server conversion created (expand-only, idempotent).
--
-- A converted in-memory store lives in a conversion-owned `srv-<name>` collection. Ownership used to be a ledger file
-- in the project's workspace, which anything editing the project could rewrite to claim a `srv-` collection someone
-- else made. It is now this column, set only by conversion's own insert (`serverConversion/collections.ts`); a
-- same-named row that already existed keeps `false` and is never bound to or opened for public writes.
--
-- Additive with a constant default, so the old Worker keeps working. No backfill: conversion had not shipped, so no
-- existing row was created by it. Apps-track twin: apps-migrations/0004. A missing table is skipped.
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('public.site_collections') IS NULL THEN
    RETURN;
  END IF;
  ALTER TABLE site_collections ADD COLUMN IF NOT EXISTS created_by_conversion BOOLEAN NOT NULL DEFAULT false;
  COMMENT ON COLUMN site_collections.created_by_conversion IS 'Server conversion (HOST-G015) created this srv- collection. Set only by conversion''s own insert, so a collection someone else made is never claimed by it.';
END $$;
