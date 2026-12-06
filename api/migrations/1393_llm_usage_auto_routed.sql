-- 1393 · llm_usage_log.auto_routed — was the call routed by Auto (the free vendor tiers)? The
-- CORE-track mirror of transactional-migrations/0040 (same convention as 1380 <-> 0035).
-- Expand only: nullable, no default, no backfill.
ALTER TABLE llm_usage_log ADD COLUMN IF NOT EXISTS auto_routed BOOLEAN;
