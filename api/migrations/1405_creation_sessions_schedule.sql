-- 1405 · creation_sessions schedule — paid scheduled sessions that run in the cloud (Agent World phase F).
-- `schedule` is the session-level schedule (the canvas card's `schedule` shape plus `timezone` and an
-- optional `cron`; read by application/schedule/sessionSchedule.ts). `schedule_set_by` is the member the
-- run acts as. `schedule_next_run_at` mirrors the session Durable Object's alarm (for display only; the
-- alarm is the clock — there is no platform cron). `schedule_last_run` is the last run record.
-- `schedule_cursors` is the runtime scheduler's last fire per trigger (`{ key: ms }`), kept for the cloud
-- schedule host (frontend `runTarget/cloudScheduleHost.ts`): each headless container starts with empty storage.
-- Expand only: additive and nullable, no backfill, no constraint.
ALTER TABLE creation_sessions ADD COLUMN IF NOT EXISTS schedule jsonb NULL;
ALTER TABLE creation_sessions ADD COLUMN IF NOT EXISTS schedule_set_by varchar(36) NULL;
ALTER TABLE creation_sessions ADD COLUMN IF NOT EXISTS schedule_next_run_at timestamp NULL;
ALTER TABLE creation_sessions ADD COLUMN IF NOT EXISTS schedule_last_run jsonb NULL;
ALTER TABLE creation_sessions ADD COLUMN IF NOT EXISTS schedule_cursors jsonb NULL;
