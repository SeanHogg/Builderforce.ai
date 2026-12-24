-- 1429 · Own Model — forward correction for a database that ran the FIRST pushed text of 1422, 1424 or 1426. Expand-safe,
-- idempotent, and a no-op on a database that ran their current text (a fresh database, which includes production).
--
-- DECISION (2026-12-24, final review M1): 1422 and 1426 were edited in place after their first version shipped in commit
-- 784072a71, and 1424 is edited in place in this change. Production never ran any of the three, so their CURRENT text stays
-- the one a fresh database applies (the safe version). A dev or staging database that already ran the earlier text records
-- them as applied and will never re-run them; this migration brings such a database to the same end state:
--
--   a. model_artifact_uploads.last_part_at — added to 1426 after its first push. Kept in 1426 too: IF NOT EXISTS makes the
--      second ADD harmless, and a fresh database gets the column from 1426 where its prose lives.
--
--   b. SECP-G020 — the first 1422 ran backfill 2 (job adapter keys) with NO layout guard and backfill 4 (agent keys) without
--      the exact-depth and whitespace rules. A model_artifacts row is proof of ownership (`ownModelRefScope.owns`), so a
--      foreign key (`artifacts/<another tenant's project>/…`), a `..` climb or a too-short key (`artifacts/<p>/<file>` →
--      the whole project's prefix) adopted bytes the tenant does not own. A row is UNPROVEN when it was written by those
--      backfills (`backfilledBy` = '1422', format `lora-adapter`) and either
--        - its prefix breaks the layout every guarded backfill writes — exactly `ide/artifacts/<a project of the row's
--          tenant>/<one safe segment>`, no blank, `.`, `..`, whitespace-only segment, `\`, `:` or control character; or
--        - a key it was adopted from fails today's guard and no key that passes the guard maps to it.
--      The guards are 1422's own predicate text, verbatim, in the two `*_key_ok` functions below (a test holds the text
--      equal). An unproven row is detached — its `agent-<id>` registration removed and the agent's link cleared, every
--      training job's output_artifact_id cleared — and then DELETED: model_artifacts has no status column, and every
--      reference to it is ON DELETE SET NULL (jobs, tenant_models, base/adapter-of) or CASCADE (its model_evals).
--
--   c. L4 — the first 1424 joined `ide_agents` on tenant only, and `ide_agents.project_id` was client-supplied, so a chunk
--      could be copied into another tenant's project. Its facts (source `agent-knowledge`, origin `agent`, key `agent:…`)
--      whose project belongs to a different tenant than the row are deleted. 1424 is fixed in place too.
--
--   d. L3 — backfill 4 had no slug fallback: an agent whose `agent-<id>` slug the tenant already owned for an unrelated
--      model was left unregistered. Those agents are registered as `agent-<id>-adapter` (backfill 3's `<slug>-<what is
--      registered>` convention) and attached. 1422 backfill 4 carries the same fallback in place.
--
-- KNOWN LIMITATION (L2, GAP-REGISTER OWN-G018 — documented, not fixed): two training jobs of the SAME tenant whose keys share
-- a directory map to one prefix, so backfill 2 gives both jobs the same backfilled row. That is the tenant's own bytes
-- either way (no cross-tenant exposure), but the row's source_job_id / source_dataset_id name only the first job.
--
-- The helper functions exist only for the duration of this file and are dropped at its end.
SET LOCAL lock_timeout = '5s';

-- ── a. last_part_at (first added to 1426 after its first push) ──────────────────────────────────────────────────────────

ALTER TABLE model_artifact_uploads
  ADD COLUMN IF NOT EXISTS last_part_at timestamp;

COMMENT ON COLUMN model_artifact_uploads.last_part_at IS 'Own Model (1426): when the newest part landed (same statement as the part); the stale sweep reads coalesce(last_part_at, created_at).';

-- ── b. Detach and delete artifact rows the unguarded backfills adopted (SECP-G020) ──────────────────────────────────────

-- 1422 backfill 2's guard, verbatim: the key is exactly artifacts/<the job's own project>/<one safe segment>/<file>.
CREATE OR REPLACE FUNCTION own_model_1429_job_key_ok(j ide_training_jobs) RETURNS boolean LANGUAGE sql STABLE AS $fn$
  SELECT coalesce((
       j.r2_artifact_key IS NOT NULL
   AND j.r2_artifact_key <> ''
   AND split_part(j.r2_artifact_key, '/', 1) = 'artifacts'
   AND split_part(j.r2_artifact_key, '/', 2) = j.project_id::text
   AND split_part(j.r2_artifact_key, '/', 4) <> ''
   AND split_part(j.r2_artifact_key, '/', 5) = ''
   AND j.r2_artifact_key !~ '(^|/)\.{0,2}(/|$)'
   AND j.r2_artifact_key !~ '(^|/)[[:space:]]+(/|$)'
   AND j.r2_artifact_key !~ '[\\:[:cntrl:]]'
  ), false)
$fn$;

-- 1422 backfill 4's guard, verbatim, with its `projects` join: the key's project is one of the agent's tenant's.
CREATE OR REPLACE FUNCTION own_model_1429_agent_key_ok(a ide_agents) RETURNS boolean LANGUAGE sql STABLE AS $fn$
  SELECT coalesce((
       a.r2_artifact_key IS NOT NULL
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
   AND EXISTS (SELECT 1 FROM projects p
                WHERE p.id::text = split_part(a.r2_artifact_key, '/', 2)
                  AND p.tenant_id = a.tenant_id)
  ), false)
$fn$;

-- An artifact row backfill 2 or 4 wrote that today's guards cannot prove the tenant owns (see the header).
CREATE OR REPLACE FUNCTION own_model_1429_unproven(ma model_artifacts) RETURNS boolean LANGUAGE sql STABLE AS $fn$
  WITH sources AS (
    SELECT own_model_1429_job_key_ok(j) AS ok
      FROM ide_training_jobs j
      JOIN projects p ON p.id = j.project_id
     WHERE j.r2_artifact_key IS NOT NULL
       AND j.r2_artifact_key <> ''
       AND p.tenant_id = ma.tenant_id
       AND ma.r2_prefix = 'ide/' || regexp_replace(j.r2_artifact_key, '/[^/]*$', '')
    UNION ALL
    SELECT own_model_1429_agent_key_ok(a) AS ok
      FROM ide_agents a
     WHERE a.r2_artifact_key IS NOT NULL
       AND a.r2_artifact_key <> ''
       AND a.tenant_id = ma.tenant_id
       AND ma.r2_prefix = 'ide/' || regexp_replace(a.r2_artifact_key, '/[^/]*$', '')
  )
  SELECT coalesce(ma.manifest->>'backfilledBy', '') = '1422'
     AND ma.format = 'lora-adapter'
     AND (
           NOT coalesce((
                 split_part(ma.r2_prefix, '/', 1) = 'ide'
             AND split_part(ma.r2_prefix, '/', 2) = 'artifacts'
             AND split_part(ma.r2_prefix, '/', 4) <> ''
             AND split_part(ma.r2_prefix, '/', 5) = ''
             AND ma.r2_prefix !~ '(^|/)\.{0,2}(/|$)'
             AND ma.r2_prefix !~ '(^|/)[[:space:]]+(/|$)'
             AND ma.r2_prefix !~ '[\\:[:cntrl:]]'
             AND EXISTS (SELECT 1 FROM projects p
                          WHERE p.id::text = split_part(ma.r2_prefix, '/', 3)
                            AND p.tenant_id = ma.tenant_id)
           ), false)
        OR (EXISTS (SELECT 1 FROM sources WHERE NOT sources.ok)
            AND NOT EXISTS (SELECT 1 FROM sources WHERE sources.ok))
         )
$fn$;

-- Agents: clear the link to a registration of an unproven row, and remove the `agent-<id>` registration backfill 4 made.
WITH detached AS (
  UPDATE ide_agents a
     SET tenant_model_id = NULL
    FROM tenant_models tm, model_artifacts ma
   WHERE a.tenant_model_id = tm.id
     AND tm.artifact_id = ma.id
     AND own_model_1429_unproven(ma)
  RETURNING a.id AS agent_id, tm.id AS tenant_model_id
)
DELETE FROM tenant_models tm
 USING detached d
 WHERE tm.id = d.tenant_model_id
   AND tm.slug IN ('agent-' || lower(d.agent_id), 'agent-' || lower(d.agent_id) || '-adapter');

-- Training jobs: clear every output link to an unproven row.
UPDATE ide_training_jobs j
   SET output_artifact_id = NULL
  FROM model_artifacts ma
 WHERE j.output_artifact_id = ma.id
   AND own_model_1429_unproven(ma);

DELETE FROM model_artifacts ma
 WHERE own_model_1429_unproven(ma);

-- ── c. Agent knowledge copied into another tenant's project (L4) ────────────────────────────────────────────────────────

DELETE FROM project_facts f
 USING projects p
 WHERE p.id = f.project_id
   AND p.tenant_id <> f.tenant_id
   AND f.source = 'agent-knowledge'
   AND f.origin = 'agent'
   AND f.key LIKE 'agent:%';

-- ── d. Register agents whose `agent-<id>` slug was taken (L3) ───────────────────────────────────────────────────────────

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
  JOIN model_artifacts ma
    ON ma.tenant_id = a.tenant_id
   AND ma.r2_prefix = 'ide/' || regexp_replace(a.r2_artifact_key, '/[^/]*$', '')
 WHERE a.tenant_model_id IS NULL
   AND own_model_1429_agent_key_ok(a)
ON CONFLICT DO NOTHING;

UPDATE ide_agents a
   SET tenant_model_id = tm.id
  FROM tenant_models tm, model_artifacts ma
 WHERE a.tenant_model_id IS NULL
   AND own_model_1429_agent_key_ok(a)
   AND ma.tenant_id = a.tenant_id
   AND ma.r2_prefix = 'ide/' || regexp_replace(a.r2_artifact_key, '/[^/]*$', '')
   AND tm.tenant_id = a.tenant_id
   AND tm.slug IN ('agent-' || lower(a.id), 'agent-' || lower(a.id) || '-adapter')
   AND tm.artifact_id = ma.id; -- never adopt an unrelated model that happened to own the slug

DROP FUNCTION IF EXISTS own_model_1429_unproven(model_artifacts);
DROP FUNCTION IF EXISTS own_model_1429_agent_key_ok(ide_agents);
DROP FUNCTION IF EXISTS own_model_1429_job_key_ok(ide_training_jobs);
