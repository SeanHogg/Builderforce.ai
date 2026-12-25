-- One writer per R2 upload/file/part. A replacement hides the previous metadata
-- until its owner has persisted the corresponding ETag and digest.
SET LOCAL lock_timeout = '5s';
ALTER TABLE model_artifact_upload_parts ADD COLUMN IF NOT EXISTS writer_id uuid;
