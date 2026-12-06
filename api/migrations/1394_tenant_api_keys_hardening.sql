-- 1394 · tenant_api_keys hardening (AI-G025): an expiry, a display prefix, and the missing
-- tenant_id index (every key list and every per-tenant key read scans the table without it).
-- Expand only: nullable columns, an additive index. The `scopes` text -> jsonb contract is a
-- later pass; readers keep going through `deserializeScopes`.
ALTER TABLE tenant_api_keys ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE tenant_api_keys ADD COLUMN IF NOT EXISTS key_prefix VARCHAR(16);
CREATE INDEX IF NOT EXISTS tenant_api_keys_tenant_id_idx ON tenant_api_keys (tenant_id);
