-- 1402 · qa_explorations.agent_session_id — the web session minted for a self-test exploration (AUTH-G025).
-- A self-test run (no persona credential, no project) drives the Builderforce app as the tenant's QA agent
-- member with a real, revocable session (90 minutes, the runner-token TTL) instead of the runner's capability token. The session id is
-- stored so the terminal PATCH revokes exactly that session (revokeSessionTokens({ sessionId })).
-- Expand only: additive and nullable, no backfill, no constraint.
ALTER TABLE qa_explorations ADD COLUMN IF NOT EXISTS agent_session_id uuid NULL;
