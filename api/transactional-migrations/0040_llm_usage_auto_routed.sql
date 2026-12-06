-- 0040 · llm_usage_log.auto_routed — was the call routed by Auto (the free vendor tiers)? The
-- operational-track mirror of core 1393. Expand only: nullable, no default, no backfill — rows
-- written before this stay NULL and readers fall back to the model id.
ALTER TABLE llm_usage_log ADD COLUMN IF NOT EXISTS auto_routed BOOLEAN;
