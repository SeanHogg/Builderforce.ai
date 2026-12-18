-- 1419 · HOST-G015 — a ticket's write-path allowlist (expand-only, idempotent).
--
-- A server-conversion ticket's runs may write only under `.builderforce/conversion/proposed/`. The allowlist used to be
-- found through a task-id history in the project's workspace (`run.json`), capped at 50 entries, so an old ticket fell
-- out of it and ran unscoped. It is now this column, set in the SAME insert that creates the ticket
-- (`serverConversion/agentRun.ts`), and read by the cloud run host and the dispatcher from the ticket row.
--
-- Additive and nullable (null = an ordinary, unscoped ticket), so the old Worker keeps working. No backfill: conversion
-- had not shipped. Primary DB only — `tasks` is not on the apps track.
SET LOCAL lock_timeout = '5s';

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS write_paths JSONB;
COMMENT ON COLUMN tasks.write_paths IS 'HOST-G015: write-path allowlist for every run of this ticket (JSON array of path prefixes); null = unscoped. Set at create by server conversion.';
