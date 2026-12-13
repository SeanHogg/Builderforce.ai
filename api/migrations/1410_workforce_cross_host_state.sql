-- 1410 · Cross-host workforce state (expand-only, idempotent): the checkpoint, the agent inbox and its read cursors.
--
-- These tables realise the cross-host workforce state already declared in `schema/agents.ts` (`workforceCheckpoints`,
-- `workforceInbox`, `workforceInboxCursors`). No reader or writer exists yet; the store that will use them is tracked
-- as a gap. Additive only: new tables, no backfill, no change to an existing table.
--
--   workforce_checkpoints   one workforce's latest checkpoint per (tenant, application, environment). `generation` is
--                           the optimistic-lock token: a save names the generation it last saw and loses (409) when
--                           another host moved it on (the one-owner rule).
--   workforce_inbox         the durable cross-host agent inbox: an append-only log per (tenant, application,
--                           environment); `delivery_id` makes a post idempotent (one logical message however many
--                           hosts relay it).
--   workforce_inbox_cursors how far one agent has consumed its inbox; monotonic (never moves backwards).
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS workforce_checkpoints (
  tenant_id          INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  application_id     VARCHAR(200) NOT NULL,
  environment        VARCHAR(64) NOT NULL,
  generation         BIGINT NOT NULL,
  snapshot_version   INTEGER NOT NULL,
  snapshot           JSONB NOT NULL,
  policy_fingerprint VARCHAR(128) NOT NULL DEFAULT '',
  owner_host         VARCHAR(128) NOT NULL,
  saved_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, application_id, environment)
);

CREATE TABLE IF NOT EXISTS workforce_inbox (
  seq            BIGSERIAL PRIMARY KEY,
  tenant_id      INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  application_id VARCHAR(200) NOT NULL,
  environment    VARCHAR(64) NOT NULL,
  delivery_id    VARCHAR(128) NOT NULL,
  from_agent     VARCHAR(64) NOT NULL,
  event          VARCHAR(128) NOT NULL,
  summary        TEXT NOT NULL,
  payload        JSONB,
  from_run_id    VARCHAR(128),
  origin_host    VARCHAR(128) NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workforce_inbox_delivery
  ON workforce_inbox (tenant_id, application_id, environment, delivery_id);

CREATE INDEX IF NOT EXISTS idx_workforce_inbox_scan
  ON workforce_inbox (tenant_id, application_id, environment, seq);

CREATE TABLE IF NOT EXISTS workforce_inbox_cursors (
  tenant_id      INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  application_id VARCHAR(200) NOT NULL,
  environment    VARCHAR(64) NOT NULL,
  agent_id       VARCHAR(64) NOT NULL,
  seq            BIGINT NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, application_id, environment, agent_id)
);
