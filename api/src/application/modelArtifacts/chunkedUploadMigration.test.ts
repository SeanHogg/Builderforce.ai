import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repo = resolve(__dirname, '..', '..', '..', '..');
/** Reading throws if the migration is missing, so these assertions never silently skip. */
const sql = readFileSync(resolve(repo, 'api/migrations', '1425_ide_training_jobs_output_format.sql'), 'utf8')
  .replace(/--[^\n]*/g, ''); // assert on SQL, not on the prose describing it

/** 1425: the job records its output format; chunked uploads get their session tables (own-model.md §3, §4). */
describe('1425 — training job output format + chunked upload sessions (expand only)', () => {
  it('adds ide_training_jobs.output_format, nullable, with IF NOT EXISTS', () => {
    const alters = sql.match(/ALTER\s+TABLE\s+ide_training_jobs\b[^;]*;/gi)?.join('\n') ?? '';
    expect(alters).toMatch(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+output_format\s+varchar\(24\)\s*;/i);
    expect(alters).not.toMatch(/NOT NULL/i);
  });

  it('creates the upload session and part tables idempotently, parts keyed per file and part number', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS model_artifact_uploads\b/);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS model_artifact_upload_parts\b/);
    expect(sql).toMatch(/PRIMARY KEY \(upload_id, file_path, part_number\)/);
    expect(sql).toMatch(/upload_id\s+uuid NOT NULL REFERENCES model_artifact_uploads\(id\) ON DELETE CASCADE/);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS idx_model_artifact_uploads_tenant_created ON model_artifact_uploads \(tenant_id, created_at\)/);
  });

  it('is expand-only: drops nothing', () => {
    expect(sql).not.toMatch(/DROP\s+(COLUMN|TABLE)/i);
  });
});
