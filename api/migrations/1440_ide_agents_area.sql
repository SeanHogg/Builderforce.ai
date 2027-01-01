-- 1440 · ide_agents area — the area of the business a person gave their own agent.
-- One of AGENT_AREAS (@builderforce/agent-world/identity): idea, make, run, measure, reach. It decides the group the agent is
-- listed in and the colour it wears. A built-in agent keeps NULL: its area is in code (BUILTIN_AGENT_AREAS).
-- Expand only: additive and nullable, no backfill, no constraint, no drop. NULL = nobody said.
SET LOCAL lock_timeout = '5s';
ALTER TABLE ide_agents ADD COLUMN IF NOT EXISTS area varchar(16) NULL;
