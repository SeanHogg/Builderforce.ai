-- 1406 · agent_memory gets an `agent` scope: ONE agent's own memory (Agent World phase A).
--
-- `scope_kind` was 'tenant' | 'project' | 'ticket' (0371; project rows live in project_facts). A registered agent
-- (or a manifest agent connected to the platform) now keeps facts of its own: scope_kind = 'agent', scope_id = 0,
-- and the owner in the new `agent_ref` (ide_agents.id is varchar(64), so it cannot live in the integer scope_id).
-- Recall puts the agent's own scope narrowest (domain/memory/memoryScope.ts); the agent id always comes from the
-- authenticated run, never from the model.
--
-- `agent_ref` is NOT NULL DEFAULT '' (not nullable) so the upsert target stays a PLAIN column tuple, exactly as 0371
-- chose for scope_id: every existing row is a shared row, agent_ref ''.
--
-- The upsert target widens from (tenant_id, scope_kind, scope_id, key) to include agent_ref, so two agents may each
-- hold the same key. The old unique index is replaced in this same transaction (no moment without uniqueness).
-- DEPLOY NOTE: the deploy runs migrations before the new Worker; until it is live, the previous Worker's
-- `remember` upsert names the old 4-column target and fails (reported, `ok: false`) for that window.

-- api/scripts/migrate.mjs runs each file in one transaction; fail fast instead of queueing behind live queries.
SET LOCAL lock_timeout = '5s';

ALTER TABLE agent_memory ADD COLUMN IF NOT EXISTS agent_ref VARCHAR(64) NOT NULL DEFAULT '';

-- The scope vocabulary, now including 'agent', and the owner rule: an agent row names its agent, a shared row none.
-- NOT VALID: enforced for every new or updated row without a full-table validation scan under the lock.
ALTER TABLE agent_memory DROP CONSTRAINT IF EXISTS agent_memory_scope_kind_chk;
ALTER TABLE agent_memory ADD CONSTRAINT agent_memory_scope_kind_chk
  CHECK (scope_kind IN ('tenant', 'project', 'ticket', 'agent')) NOT VALID;
ALTER TABLE agent_memory DROP CONSTRAINT IF EXISTS agent_memory_agent_ref_chk;
ALTER TABLE agent_memory ADD CONSTRAINT agent_memory_agent_ref_chk
  CHECK ((scope_kind = 'agent') = (agent_ref <> '')) NOT VALID;

CREATE UNIQUE INDEX IF NOT EXISTS agent_memory_scope_agent_key_uq
  ON agent_memory (tenant_id, scope_kind, scope_id, agent_ref, key);
DROP INDEX IF EXISTS agent_memory_scope_key_uq;

-- One agent's recall reads (tenant, 'agent', agent_ref).
CREATE INDEX IF NOT EXISTS agent_memory_agent_ref_idx
  ON agent_memory (tenant_id, scope_kind, agent_ref)
  WHERE scope_kind = 'agent';
