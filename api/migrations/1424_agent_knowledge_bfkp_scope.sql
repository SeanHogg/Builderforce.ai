-- 1424 · Agent knowledge folds into BFKP (OWN-G010, docs/specs/own-model.md §5 "Run context"). EXPAND only.
--
-- A workforce agent's ingested documents were a second knowledge store beside BFKP (`agent_knowledge_chunks`).
-- They become the BFKP scope `agent:<agentId>`: knowledge facts of the agent's project, keyed
-- `agent:<agentId>#<ordinal zero-padded to 6>` (`api/src/application/knowledge/agentKnowledgeScope.ts` builds the
-- same key), source `agent-knowledge`, origin `agent`, no file anchors. The embedding sweep embeds them (a NULL
-- fingerprint is stale by definition).
--
-- Idempotent: ON CONFLICT on the facts' upsert identity (uq_project_facts, 0276) leaves a row that is already
-- there untouched, so a replay copies nothing twice and never overwrites a chunk the writer has since replaced.
-- Only agents WITH a project move: project_facts.project_id is NOT NULL, and an agent with no project keeps its
-- chunks where they are (`agentKnowledge.ts` reads them there).
--
-- `agent_knowledge_chunks` is NOT dropped here. Its drop is the CONTRACT migration of a later push, after every
-- writer has shipped through the knowledge port and the agents with no project have a home.
--
-- SECURITY (L4, edited in place 2026-12-24): `ide_agents.project_id` was client-supplied, so the tenant join alone let
-- a chunk land in ANOTHER tenant's project. The `projects` join pins the project to the chunk's own tenant. Production
-- never ran the earlier text; 1429 deletes any row a dev/staging database copied under it.
SET LOCAL lock_timeout = '3s';
INSERT INTO project_facts (tenant_id, project_id, key, content, source, origin, expires_at, created_at, updated_at)
SELECT c.tenant_id, a.project_id, 'agent:' || c.agent_id || '#' || lpad(c.ordinal::text, 6, '0'), c.chunk_text, 'agent-knowledge', 'agent', c.expires_at, c.created_at, c.created_at
FROM agent_knowledge_chunks c
JOIN ide_agents a ON a.id = c.agent_id AND a.tenant_id = c.tenant_id
JOIN projects p ON p.id = a.project_id AND p.tenant_id = c.tenant_id
WHERE a.project_id IS NOT NULL
ON CONFLICT (tenant_id, project_id, key) DO NOTHING;
