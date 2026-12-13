-- 1411 · creation_sessions schedule approved objects (WC-G023 review) — the schedule OWNER approves which canvas objects
-- may run on their own, under the owner's identity, grant approval and container minutes. Without it a card any editor adds
-- (or an agent tool writes) would run as the owner the moment the owner's alarm was armed.
-- `schedule_approved_objects` holds ONE value: `{ "<objectId>": "<cadence fingerprint>" }` — the objects the owner approved
-- and the fingerprint of the cadence they saw. A run reads an object schedule only when its CURRENT fingerprint matches, so
-- a changed cadence, or a new card, stays inert until the owner approves it. Only the owner's own qualifying save writes it.
-- A column on the row for the same reason as `schedule_grant_approval` (1408): it is 1:1 with the schedule and never
-- queried by field.
-- Expand only: additive and nullable, no backfill, no constraint, no drop. NULL = nothing approved.
ALTER TABLE creation_sessions ADD COLUMN IF NOT EXISTS schedule_approved_objects jsonb NULL;
