-- The session-agent runs themselves, apart from the many rows each has under it in `runs`: read by a session's run list, and
-- walked daily by their retention (application/maintenance/sessionAgentRunRetention.ts).
SET LOCAL lock_timeout = '3s';
CREATE INDEX IF NOT EXISTS idx_runs_session_agent ON runs (object_id, id) WHERE kind = 'session_agent';
