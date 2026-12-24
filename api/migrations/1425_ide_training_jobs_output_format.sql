-- 1425 · Own Model (docs/specs/own-model.md §3, §4) — expand only, idempotent.
--
--   ide_training_jobs.output_format   the PRIMARY artifact format the job was created to write (`ArtifactFormat`,
--                                     @builderforce/model-artifact registry data, so a plain varchar with no CHECK). Nullable:
--                                     a job created before this column reads as "not recorded" and the API falls back to the
--                                     registry default for its executor and method (`jobOutputFormat`). No backfill: that
--                                     fallback IS the value a backfill would write.
--
--   model_artifact_uploads            one in-flight CHUNKED artifact upload. The Worker request body limit stops a multi-GB
--   model_artifact_upload_parts       GGUF or safetensors file in one request, so a large file arrives as an R2 multipart
--                                     upload: one per file, under the R2 prefix of the artifact id chosen when the upload
--                                     opens. A part row is written per uploaded part (its etag, its own sha256 and size; part 1
--                                     also keeps the file's first bytes for the format validator), so parts uploaded in
--                                     parallel never race on one row. The session and its parts are deleted when the upload
--                                     completes (it becomes a model_artifacts row through the same registration path as a
--                                     small upload) or is aborted. A table, not KV: the api binds no KV namespace and
--                                     completing needs every part, read consistently. The kept header is base64 text
--                                     (ARTIFACT_HEADER_BYTES, 1 MiB, at most; read one file at a time at complete), so
--                                     reading it back needs no driver-specific bytea decoding.
--
-- Nothing is dropped here.
SET LOCAL lock_timeout = '5s';

ALTER TABLE ide_training_jobs
  ADD COLUMN IF NOT EXISTS output_format varchar(24);

CREATE TABLE IF NOT EXISTS model_artifact_uploads (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         integer NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  artifact_id       uuid NOT NULL,
  format            varchar(24) NOT NULL,
  job_id            text REFERENCES ide_training_jobs(id) ON DELETE CASCADE,
  files             jsonb NOT NULL,
  architecture      text,
  license           text,
  adapter_of        uuid,
  base_artifact_id  uuid,
  base_hf_repo      text,
  base_revision     text,
  base_fingerprint  text,
  trace_id          varchar(32),
  created_by        varchar(36) REFERENCES users(id) ON DELETE SET NULL,
  created_at        timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_model_artifact_uploads_tenant_created ON model_artifact_uploads (tenant_id, created_at);

CREATE TABLE IF NOT EXISTS model_artifact_upload_parts (
  upload_id    uuid NOT NULL REFERENCES model_artifact_uploads(id) ON DELETE CASCADE,
  file_path    text NOT NULL,
  part_number  integer NOT NULL,
  etag         text NOT NULL,
  sha256       varchar(64) NOT NULL,
  bytes        bigint NOT NULL,
  header_b64   text,
  created_at   timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (upload_id, file_path, part_number)
);
