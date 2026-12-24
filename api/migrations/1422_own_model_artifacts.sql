-- 1422 · Own Model (docs/specs/own-model.md §3) — the artifact registry, push 1 of expand/contract (expand + backfill, idempotent).
--
-- An enterprise turns its knowledge into a model of ANY format (evermind, gguf, onnx, safetensors, lora-adapter, hf-bundle).
-- Until now the artifact had four homes: `tenant_models.trained_model_ref` (an Evermind R2 ref), `ide_training_jobs.r2_artifact_key`
-- and `ide_agents.r2_artifact_key` (a LoRA adapter key), and `project_evermind.version` (a per-project R2 layout). This file gives
-- every one of them ONE row type:
--
--   model_artifacts   one immutable artifact: format, base, adapter-of, the R2 prefix its files live under, and the manifest
--                     (`ArtifactManifest`, @builderforce/model-artifact) with per-file digests. (tenant_id, r2_prefix) is unique:
--                     one artifact per stored prefix, which is also what makes the backfill below idempotent.
--   model_evals       one eval run per (artifact, dataset, engine) — the `EvalSummary` columns. Nothing writes scores onto the
--                     training job any more (the job's eval_* columns are contracted in push 2).
--   tenant_models     gains `artifact_id` (replaces `trained_model_ref`), `live` + `project_id` (Project Evermind becomes a live
--                     registration: one per project, the partial unique index).
--   ide_training_jobs gains `method`, `executor`, `base_artifact_id`, `output_artifact_id`.
--   ide_agents        gains `tenant_model_id`: a workforce agent runs a registered model, never a raw adapter key.
--   trace_id          (§4a) on ide_datasets, ide_training_jobs, model_artifacts and model_evals: one journey, one trace.
--   telemetry_spans   gains `attributes jsonb` (§4a): each `own_model.<stage>` span's metrics. No new metrics table.
--
-- Format, method and executor are registry data (the package), so they are plain varchars with no CHECK: a new format is a row
-- in ARTIFACT_FORMATS, never a migration.
--
-- Push 2 drops `trained_model_ref`, both `r2_artifact_key` columns and the job's eval_* columns. Nothing is dropped here: the
-- Worker that is live while this runs still reads them. Backfilled manifests carry no file digests (the bytes are in R2, not
-- here) and are marked `backfilledBy: '1422'`.
--
-- EDITED IN PLACE after its first push (784072a71): backfill 2 gained its guard, backfill 4 its exact-depth and
-- whitespace rules and its slug fallback. Production never ran the earlier text, so a fresh database gets this safe
-- version; a dev/staging database that ran the earlier one is corrected by 1429 (which re-uses these guards verbatim).
--
-- R2 layouts the backfill reads (all in the UPLOADS bucket):
--   tenant_models.trained_model_ref   `evermind-models/<tenantId>/<uuid>` → `<ref>/model.evermind` + `<ref>/tokenizer.json`
--                                     (application/llm/evermindRuntime.ts; the ref IS the prefix).
--   ide_*.r2_artifact_key             `artifacts/<projectId>/<jobId>/adapter.<ext>`, stored under the `ide/` key prefix
--                                     (presentation/routes/ideRoutes.ts `POST /training/:id/artifact`).
--   project_evermind (version > 0)    `evermind/project/<tenantId>/<projectId>/v<version>` (projectEvermind/head.ts).
SET LOCAL lock_timeout = '5s';

-- ── New tables ──────────────────────────────────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS model_artifacts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         integer NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  format            varchar(24) NOT NULL,
  architecture      text,
  base_artifact_id  uuid REFERENCES model_artifacts(id) ON DELETE SET NULL,
  base_hf_repo      text,
  base_revision     text,
  base_fingerprint  text,
  adapter_of        uuid REFERENCES model_artifacts(id) ON DELETE SET NULL,
  r2_prefix         text NOT NULL,
  manifest          jsonb NOT NULL,
  license           text,
  source_job_id     text REFERENCES ide_training_jobs(id) ON DELETE SET NULL,
  source_dataset_id text REFERENCES ide_datasets(id) ON DELETE SET NULL,
  dataset_digest    text,
  trace_id          varchar(32),
  created_by        varchar(36) REFERENCES users(id) ON DELETE SET NULL,
  created_at        timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_model_artifacts_tenant_created ON model_artifacts (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_model_artifacts_trace ON model_artifacts (trace_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_model_artifacts_prefix ON model_artifacts (tenant_id, r2_prefix);

CREATE TABLE IF NOT EXISTS model_evals (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         integer NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  artifact_id       uuid NOT NULL REFERENCES model_artifacts(id) ON DELETE CASCADE,
  dataset_id        text REFERENCES ide_datasets(id) ON DELETE SET NULL,
  suite             varchar(24) NOT NULL DEFAULT 'held-out',
  engine            varchar(24) NOT NULL,
  scored            boolean NOT NULL,
  rows              integer NOT NULL,
  metrics           jsonb NOT NULL,
  artifact_digest   text NOT NULL,
  transcript_digest text,
  trace_id          varchar(32),
  created_at        timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_model_evals_artifact ON model_evals (artifact_id);

-- ── New columns on existing tables ──────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE tenant_models
  ADD COLUMN IF NOT EXISTS artifact_id uuid REFERENCES model_artifacts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS live boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS project_id bigint REFERENCES projects(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_models_live_project
  ON tenant_models (tenant_id, project_id) WHERE live;

ALTER TABLE ide_training_jobs
  ADD COLUMN IF NOT EXISTS method varchar(16) NOT NULL DEFAULT 'lora',
  ADD COLUMN IF NOT EXISTS executor varchar(24) NOT NULL DEFAULT 'browser-webgpu',
  ADD COLUMN IF NOT EXISTS base_artifact_id uuid REFERENCES model_artifacts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS output_artifact_id uuid REFERENCES model_artifacts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS trace_id varchar(32);

-- §4a: one trace per journey — minted when a dataset is built, copied onto the job, the artifact and every eval.
ALTER TABLE ide_datasets ADD COLUMN IF NOT EXISTS trace_id varchar(32);

-- §4a: each stage's metrics ride the existing span store as flat scalars; NULL = a span that sent none.
ALTER TABLE telemetry_spans ADD COLUMN IF NOT EXISTS attributes jsonb;

ALTER TABLE ide_agents
  ADD COLUMN IF NOT EXISTS tenant_model_id uuid REFERENCES tenant_models(id) ON DELETE SET NULL;

-- ── Backfill 1: published Evermind models (tenant_models.trained_model_ref) ─────────────────────────────────────────────
--
-- SECURITY: a model_artifacts row is proof of ownership (`ownModelRefScope.owns` accepts any prefix the tenant holds a row
-- for), and `trained_model_ref` was free text. So a ref is adopted ONLY when its layout names the row's own tenant — the
-- same rule as `isTenantEvermindRef` (application/modelArtifacts/artifactLayout.ts): a root whose second segment is the
-- tenant id (`models/<t>/`, `evermind-models/<t>/`, `evermind/project/<t>/`), with no empty, `.` or `..` segment, no
-- backslash, `:` or control character. Any other ref stays unadopted on the legacy path, where `owns()` refuses it.

INSERT INTO model_artifacts (tenant_id, format, r2_prefix, manifest, created_by, created_at)
SELECT tm.tenant_id,
       'evermind',
       btrim(tm.trained_model_ref),
       jsonb_build_object(
         'files', jsonb_build_array(jsonb_build_object('path', 'model.evermind'), jsonb_build_object('path', 'tokenizer.json')),
         'backfilledBy', '1422'),
       tm.created_by,
       tm.created_at
  FROM tenant_models tm
 WHERE tm.artifact_id IS NULL
   AND tm.trained_model_ref IS NOT NULL
   AND btrim(tm.trained_model_ref) <> ''
   AND btrim(tm.trained_model_ref) ~ ('^(models|evermind-models|evermind/project)/' || tm.tenant_id || '/[^/]')
   AND btrim(tm.trained_model_ref) !~ '(^|/)\.{0,2}(/|$)'
   AND btrim(tm.trained_model_ref) !~ '[\\:[:cntrl:]]'
ON CONFLICT (tenant_id, r2_prefix) DO NOTHING;

UPDATE tenant_models tm
   SET artifact_id = ma.id
  FROM model_artifacts ma
 WHERE tm.artifact_id IS NULL
   AND tm.trained_model_ref IS NOT NULL
   AND btrim(tm.trained_model_ref) ~ ('^(models|evermind-models|evermind/project)/' || tm.tenant_id || '/[^/]')
   AND btrim(tm.trained_model_ref) !~ '(^|/)\.{0,2}(/|$)'
   AND btrim(tm.trained_model_ref) !~ '[\\:[:cntrl:]]'
   AND ma.tenant_id = tm.tenant_id
   AND ma.r2_prefix = btrim(tm.trained_model_ref);

-- ── Backfill 2: uploaded LoRA adapters (ide_training_jobs.r2_artifact_key) ──────────────────────────────────────────────
--
-- SECURITY: `ide_training_jobs.r2_artifact_key` was client-supplied too, so `artifacts/<another tenant's project>/…` on a
-- job of tenant A would make A own tenant B's adapter bytes. The key's layout is `artifacts/<projectId>/<jobId>/<file>`,
-- so it is adopted ONLY when it has exactly those four segments, its project segment is the JOB's own project (whose
-- tenant the row is written under), and it holds no empty, whitespace-only, `.` or `..` segment, backslash, `:` or control character. Both statements carry the
-- same guard (backfill 4 applies the same layout rule to agents).

INSERT INTO model_artifacts (tenant_id, format, base_hf_repo, r2_prefix, manifest, source_job_id, source_dataset_id, created_at)
SELECT p.tenant_id,
       'lora-adapter',
       j.base_model,
       'ide/' || regexp_replace(j.r2_artifact_key, '/[^/]*$', ''),
       jsonb_build_object(
         'files', jsonb_build_array(jsonb_build_object('path', regexp_replace(j.r2_artifact_key, '^.*/', ''))),
         'backfilledBy', '1422'),
       j.id,
       j.dataset_id,
       j.created_at
  FROM ide_training_jobs j
  JOIN projects p ON p.id = j.project_id
 WHERE j.output_artifact_id IS NULL
   AND j.r2_artifact_key IS NOT NULL
   AND j.r2_artifact_key <> ''
   AND split_part(j.r2_artifact_key, '/', 1) = 'artifacts'
   AND split_part(j.r2_artifact_key, '/', 2) = j.project_id::text
   AND split_part(j.r2_artifact_key, '/', 4) <> ''
   AND split_part(j.r2_artifact_key, '/', 5) = ''
   AND j.r2_artifact_key !~ '(^|/)\.{0,2}(/|$)'
   AND j.r2_artifact_key !~ '(^|/)[[:space:]]+(/|$)'
   AND j.r2_artifact_key !~ '[\\:[:cntrl:]]'
ON CONFLICT (tenant_id, r2_prefix) DO NOTHING;

UPDATE ide_training_jobs j
   SET output_artifact_id = ma.id
  FROM projects p, model_artifacts ma
 WHERE j.output_artifact_id IS NULL
   AND j.r2_artifact_key IS NOT NULL
   AND j.r2_artifact_key <> ''
   AND split_part(j.r2_artifact_key, '/', 1) = 'artifacts'
   AND split_part(j.r2_artifact_key, '/', 2) = j.project_id::text
   AND split_part(j.r2_artifact_key, '/', 4) <> ''
   AND split_part(j.r2_artifact_key, '/', 5) = ''
   AND j.r2_artifact_key !~ '(^|/)\.{0,2}(/|$)'
   AND j.r2_artifact_key !~ '(^|/)[[:space:]]+(/|$)'
   AND j.r2_artifact_key !~ '[\\:[:cntrl:]]'
   AND p.id = j.project_id
   AND ma.tenant_id = p.tenant_id
   AND ma.r2_prefix = 'ide/' || regexp_replace(j.r2_artifact_key, '/[^/]*$', '');

-- ── Backfill 3: Project Evermind → a live tenant_models registration ────────────────────────────────────────────────────
--
-- Expand-phase note (backfills 3 and 4): the rows they insert carry `artifact_id` but no `trained_model_ref`. The Worker
-- that is live while this runs does not read `artifact_id`, so it lists them and resolves them exactly as it resolves a
-- hand-made model with no trained ref — `base_model` (backfill 4 copies the agent's), else NULL = the plan default. That
-- is harmless (no foreign bytes, no error) and lasts only until the new Worker, which serves the artifact, is deployed.
-- They are NOT hidden from the list: a row with neither a ref nor an artifact is a legitimate base-model / persona model
-- (`createTenantModel` writes one), so a "skip rows with neither" filter would drop real models.

INSERT INTO model_artifacts (tenant_id, format, r2_prefix, manifest, created_at)
SELECT pe.tenant_id,
       'evermind',
       'evermind/project/' || pe.tenant_id || '/' || pe.project_id || '/v' || pe.version,
       jsonb_build_object(
         'files', jsonb_build_array(jsonb_build_object('path', 'model.evermind'), jsonb_build_object('path', 'tokenizer.json')),
         'backfilledBy', '1422'),
       now()
  FROM project_evermind pe
 WHERE pe.version > 0
ON CONFLICT (tenant_id, r2_prefix) DO NOTHING;

-- No conflict target: either the slug index or the one-live-per-project index skips a row that already exists.
-- A tenant that already owns slug `project-<id>` (a hand-made model) gets the fallback `project-<id>-evermind`, so the
-- Project Evermind is still registered instead of being skipped by the slug index.
INSERT INTO tenant_models (tenant_id, name, slug, artifact_id, live, project_id, visibility)
SELECT pe.tenant_id,
       pe.name,
       CASE WHEN EXISTS (
              SELECT 1 FROM tenant_models taken
               WHERE taken.tenant_id = pe.tenant_id
                 AND taken.slug = 'project-' || pe.project_id
                 AND taken.project_id IS DISTINCT FROM pe.project_id)
            THEN 'project-' || pe.project_id || '-evermind'
            ELSE 'project-' || pe.project_id
       END,
       ma.id, true, pe.project_id, 'tenant'
  FROM project_evermind pe
  JOIN model_artifacts ma
    ON ma.tenant_id = pe.tenant_id
   AND ma.r2_prefix = 'evermind/project/' || pe.tenant_id || '/' || pe.project_id || '/v' || pe.version
 WHERE pe.version > 0
ON CONFLICT DO NOTHING;

-- ── Backfill 4: workforce agents holding a raw adapter key → a registered model ─────────────────────────────────────────
--
-- SECURITY: `ide_agents.r2_artifact_key` was client-supplied, and a model_artifacts row is proof of ownership. The key's
-- layout is `artifacts/<projectId>/<jobId>/<file>`, so it is adopted ONLY when it has exactly those four segments, that
-- project is the agent's tenant's (the `projects` join below), and it holds no empty, whitespace-only, `.` or `..` segment, backslash, `:` or control character. Every
-- statement of this backfill carries the same join, so a foreign key is never registered or attached.

INSERT INTO model_artifacts (tenant_id, format, base_hf_repo, r2_prefix, manifest, source_job_id, created_at)
SELECT a.tenant_id,
       'lora-adapter',
       a.base_model,
       'ide/' || regexp_replace(a.r2_artifact_key, '/[^/]*$', ''),
       jsonb_build_object(
         'files', jsonb_build_array(jsonb_build_object('path', regexp_replace(a.r2_artifact_key, '^.*/', ''))),
         'backfilledBy', '1422'),
       a.job_id,
       a.created_at
  FROM ide_agents a
  JOIN projects p
    ON p.id::text = split_part(a.r2_artifact_key, '/', 2)
   AND p.tenant_id = a.tenant_id
 WHERE a.tenant_model_id IS NULL
   AND a.r2_artifact_key IS NOT NULL
   AND a.r2_artifact_key <> ''
   AND split_part(a.r2_artifact_key, '/', 1) = 'artifacts'
   AND (a.job_id IS NULL OR EXISTS (
         SELECT 1 FROM ide_training_jobs j
          WHERE j.id = a.job_id AND j.project_id::text = split_part(a.r2_artifact_key, '/', 2)))
   AND split_part(a.r2_artifact_key, '/', 4) <> ''
   AND split_part(a.r2_artifact_key, '/', 5) = ''
   AND a.r2_artifact_key !~ '(^|/)\.{0,2}(/|$)'
   AND a.r2_artifact_key !~ '(^|/)[[:space:]]+(/|$)'
   AND a.r2_artifact_key !~ '[\\:[:cntrl:]]'
ON CONFLICT (tenant_id, r2_prefix) DO NOTHING;

-- L3 (edited in place 2026-12-24, see 1429): an agent whose slug `agent-<id>` a tenant already owns for an UNRELATED model
-- gets the fallback `agent-<id>-adapter` (backfill 3's `<slug>-<what is registered>` convention), so it is still registered
-- instead of being skipped by the slug index. A slug already holding THIS artifact is a replay: the base slug, then nothing.
INSERT INTO tenant_models (tenant_id, name, slug, base_model, artifact_id, visibility)
SELECT a.tenant_id,
       a.name,
       CASE WHEN EXISTS (
              SELECT 1 FROM tenant_models taken
               WHERE taken.tenant_id = a.tenant_id
                 AND taken.slug = 'agent-' || lower(a.id)
                 AND taken.artifact_id IS DISTINCT FROM ma.id)
            THEN 'agent-' || lower(a.id) || '-adapter'
            ELSE 'agent-' || lower(a.id)
       END,
       a.base_model, ma.id, 'tenant'
  FROM ide_agents a
  JOIN projects p
    ON p.id::text = split_part(a.r2_artifact_key, '/', 2)
   AND p.tenant_id = a.tenant_id
  JOIN model_artifacts ma
    ON ma.tenant_id = a.tenant_id
   AND ma.r2_prefix = 'ide/' || regexp_replace(a.r2_artifact_key, '/[^/]*$', '')
 WHERE a.tenant_model_id IS NULL
   AND a.r2_artifact_key IS NOT NULL
   AND a.r2_artifact_key <> ''
   AND split_part(a.r2_artifact_key, '/', 1) = 'artifacts'
   AND (a.job_id IS NULL OR EXISTS (
         SELECT 1 FROM ide_training_jobs j
          WHERE j.id = a.job_id AND j.project_id::text = split_part(a.r2_artifact_key, '/', 2)))
   AND split_part(a.r2_artifact_key, '/', 4) <> ''
   AND split_part(a.r2_artifact_key, '/', 5) = ''
   AND a.r2_artifact_key !~ '(^|/)\.{0,2}(/|$)'
   AND a.r2_artifact_key !~ '(^|/)[[:space:]]+(/|$)'
   AND a.r2_artifact_key !~ '[\\:[:cntrl:]]'
ON CONFLICT DO NOTHING;

UPDATE ide_agents a
   SET tenant_model_id = tm.id
  FROM projects p, tenant_models tm, model_artifacts ma
 WHERE a.tenant_model_id IS NULL
   AND a.r2_artifact_key IS NOT NULL
   AND a.r2_artifact_key <> ''
   AND split_part(a.r2_artifact_key, '/', 1) = 'artifacts'
   AND (a.job_id IS NULL OR EXISTS (
         SELECT 1 FROM ide_training_jobs j
          WHERE j.id = a.job_id AND j.project_id::text = split_part(a.r2_artifact_key, '/', 2)))
   AND split_part(a.r2_artifact_key, '/', 4) <> ''
   AND split_part(a.r2_artifact_key, '/', 5) = ''
   AND a.r2_artifact_key !~ '(^|/)\.{0,2}(/|$)'
   AND a.r2_artifact_key !~ '(^|/)[[:space:]]+(/|$)'
   AND a.r2_artifact_key !~ '[\\:[:cntrl:]]'
   AND p.id::text = split_part(a.r2_artifact_key, '/', 2)
   AND p.tenant_id = a.tenant_id
   AND ma.tenant_id = a.tenant_id
   AND ma.r2_prefix = 'ide/' || regexp_replace(a.r2_artifact_key, '/[^/]*$', '')
   AND tm.tenant_id = a.tenant_id
   AND tm.slug IN ('agent-' || lower(a.id), 'agent-' || lower(a.id) || '-adapter')
   AND tm.artifact_id = ma.id; -- never adopt an unrelated model that happened to own the slug

-- 3NF: the stored manifest holds only `files` (+ `backfilledBy`); id, tenant, format, base and provenance are derived from
-- the columns at read time by infrastructure/modelArtifacts/artifactManifestColumns.ts — never copied into the jsonb.

COMMENT ON COLUMN tenant_models.trained_model_ref IS 'DEPRECATED (1422): replaced by artifact_id; dropped in the contract push.';
COMMENT ON COLUMN tenant_models.live IS 'Own Model: true = a Project Evermind registration (one per project, project_id set).';
