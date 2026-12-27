-- Expand first. Old workers still replace rows in agent_knowledge_chunks during rollout.
SET LOCAL lock_timeout = '3s';

ALTER TABLE project_facts ADD COLUMN IF NOT EXISTS account_agent_id varchar(64)
  REFERENCES ide_agents(id) ON DELETE CASCADE;
ALTER TABLE project_facts ALTER COLUMN project_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'project_facts'::regclass AND conname = 'project_facts_home') THEN
    ALTER TABLE project_facts ADD CONSTRAINT project_facts_home CHECK (
      (project_id IS NOT NULL AND account_agent_id IS NULL)
      OR (project_id IS NULL AND account_agent_id IS NOT NULL AND source = 'agent-knowledge'
        AND starts_with(key, 'agent:' || account_agent_id || '#'))
    ) NOT VALID;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_account_agent_fact
  ON project_facts(tenant_id, account_agent_id, key) WHERE project_id IS NULL;

-- Membership is the authoritative owner relation. Transfers and co-owners require no fact rewrites.
CREATE OR REPLACE VIEW account_agent_fact_owners WITH (security_invoker = true) AS
SELECT f.tenant_id, f.account_agent_id, f.key, m.user_id AS owner_id
FROM project_facts f
JOIN ide_agents a ON a.tenant_id = f.tenant_id AND a.id = f.account_agent_id AND a.project_id IS NULL
JOIN tenant_members m ON m.tenant_id = f.tenant_id AND m.role = 'owner' AND m.is_active
WHERE f.project_id IS NULL;

CREATE OR REPLACE FUNCTION check_account_agent_home() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM ide_agents WHERE id = NEW.account_agent_id AND tenant_id = NEW.tenant_id AND project_id IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid agent home'; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER account_agent_home BEFORE INSERT OR UPDATE OF account_agent_id, tenant_id, project_id ON project_facts
  FOR EACH ROW WHEN (NEW.project_id IS NULL) EXECUTE FUNCTION check_account_agent_home();

CREATE OR REPLACE FUNCTION mirror_account_agent_chunk() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM project_facts WHERE tenant_id = OLD.tenant_id AND project_id IS NULL
      AND account_agent_id = OLD.agent_id AND key = 'agent:' || OLD.agent_id || '#' || lpad(OLD.ordinal::text, 6, '0');
    RETURN OLD;
  END IF;
  INSERT INTO project_facts (tenant_id, account_agent_id, key, content, source, origin, expires_at, created_at, updated_at)
  SELECT a.tenant_id, a.id, 'agent:' || a.id || '#' || lpad(NEW.ordinal::text, 6, '0'),
    NEW.chunk_text, 'agent-knowledge', 'agent', NEW.expires_at, NEW.created_at, NEW.created_at
  FROM ide_agents a WHERE a.id = NEW.agent_id AND a.tenant_id = NEW.tenant_id AND a.project_id IS NULL
  ON CONFLICT (tenant_id, account_agent_id, key) WHERE project_id IS NULL
    DO UPDATE SET content = excluded.content, expires_at = excluded.expires_at, updated_at = excluded.updated_at;
  RETURN NEW;
END $$;

-- Install and backfill once, under the same write lock. A replay cannot revive a removed fact.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid = 'agent_knowledge_chunks'::regclass AND tgname = 'mirror_account_agent') THEN
    CREATE TRIGGER mirror_account_agent AFTER INSERT OR DELETE ON agent_knowledge_chunks
      FOR EACH ROW EXECUTE FUNCTION mirror_account_agent_chunk();
    INSERT INTO project_facts (tenant_id, account_agent_id, key, content, source, origin, expires_at, created_at, updated_at)
    SELECT c.tenant_id, a.id, 'agent:' || a.id || '#' || lpad(c.ordinal::text, 6, '0'),
      c.chunk_text, 'agent-knowledge', 'agent', c.expires_at, c.created_at, c.created_at
    FROM agent_knowledge_chunks c JOIN ide_agents a ON a.id = c.agent_id AND a.tenant_id = c.tenant_id
    WHERE a.project_id IS NULL
    ON CONFLICT (tenant_id, account_agent_id, key) WHERE project_id IS NULL DO NOTHING;
  END IF;
END $$;
