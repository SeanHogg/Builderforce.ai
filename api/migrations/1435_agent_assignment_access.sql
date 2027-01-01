-- What an agent assigned to a canvas session may do there: object access, ask-first tools and acceptance criteria.
-- Used by scope = 'canvas' rows only (scope_id = creation_sessions.id); NULL for every other scope.
SET LOCAL lock_timeout = '3s';
ALTER TABLE agent_assignments ADD COLUMN IF NOT EXISTS access jsonb;

-- A session-agent run is a row of the kernel's `runs` (application/canvas/agents/runs). One agent has one run at a time in a
-- session, and a reported event is stored once however often the runtime sends it.
CREATE UNIQUE INDEX IF NOT EXISTS uq_runs_session_agent_active ON runs (tenant_id, object_id, (input->>'agentRef'))
  WHERE kind = 'session_agent' AND status = 'running';
CREATE UNIQUE INDEX IF NOT EXISTS uq_runs_session_agent_event ON runs (parent_run_id, (input->>'eventId'))
  WHERE kind = 'session_agent_step';
