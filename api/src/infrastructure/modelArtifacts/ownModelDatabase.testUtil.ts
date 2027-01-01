/**
 * The Own Model tables on PGlite, from the migrations' own DDL (0211, 1422, 1425, 1426, 1430, 1431, 1438), with
 * every statement the code under test sends recorded, and one uploaded-but-not-completed chunked
 * upload over the real repositories. For tests that count queries or read plans.
 */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { ArtifactFormat } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { chunkedHarness, partBody } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadFakes.testUtil';
import { initUpload } from '../../application/modelArtifacts/chunkedUpload/initUpload';
import { uploadPart } from '../../application/modelArtifacts/chunkedUpload/uploadPart';
import { ArtifactDbRepository } from './artifactDbRepository';
import { UploadSessionDbRepository } from './uploadSessionDbRepository';

const migration = (name: string) => readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), 'utf8');

/** The statement of `text` that starts with `from`, up to its semicolon. */
function statement(text: string, from: string): string {
  const start = text.indexOf(from);
  if (start < 0) throw new Error(`no "${from}" in the migration`);
  // A semicolon inside a `--` comment does not end the statement.
  const ddl = text.slice(start).replace(/--.*$/gm, '');
  return ddl.slice(0, ddl.indexOf(';') + 1);
}

export interface RecordedQuery {
  text: string;
  params: unknown[];
}

export async function ownModelDatabase() {
  const pg = new PGlite();
  const registry = migration('1422_own_model_artifacts.sql');
  await pg.exec(`
    SET TIME ZONE 'UTC';
    CREATE TABLE tenants (id integer PRIMARY KEY); INSERT INTO tenants (id) VALUES (7), (8);
    CREATE TABLE users (id varchar(36) PRIMARY KEY);
    CREATE TABLE marketplace_personas (id uuid PRIMARY KEY);
    CREATE TABLE projects (id bigint PRIMARY KEY);
    CREATE TABLE ide_training_jobs (id text PRIMARY KEY);
    CREATE TABLE ide_datasets (id text PRIMARY KEY);`);
  await pg.exec(statement(migration('0211_designer_repo_and_tenant_models.sql'), 'CREATE TABLE IF NOT EXISTS tenant_models'));
  for (const ddl of [
    'CREATE TABLE IF NOT EXISTS model_artifacts',
    'CREATE INDEX IF NOT EXISTS idx_model_artifacts_tenant_created',
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_model_artifacts_prefix',
    'CREATE TABLE IF NOT EXISTS model_evals',
    'CREATE INDEX IF NOT EXISTS idx_model_evals_artifact',
    'ALTER TABLE tenant_models',
  ]) await pg.exec(statement(registry, ddl));
  for (const file of ['1425_ide_training_jobs_output_format.sql', '1426_own_model_upload_claim_eval_source.sql', '1430_own_model_part_writer.sql', '1431_own_model_latest_indexes.sql', '1438_own_model_eval_record.sql']) {
    await pg.exec(`BEGIN; ${migration(file)} COMMIT;`);
  }
  const queries: RecordedQuery[] = [];
  const db = drizzle(pg, { logger: { logQuery: (text, params) => void queries.push({ text, params }) } }) as unknown as Db;
  return { pg, db, queries };
}

/** A chunked upload of `files` with every part sent: the real repositories over `db`, the fake R2. */
export async function uploadedOver(db: Db, now: Date, format: ArtifactFormat, files: ReadonlyArray<{ path: string; data: Uint8Array }>) {
  const h = chunkedHarness(now);
  const sessions = new UploadSessionDbRepository(db);
  const deps = { ...h.deps, sessions, store: { ...h.deps.store, repo: new ArtifactDbRepository(db) } };
  const caller = { tenantId: 7, jobId: null };
  const opened = await initUpload(deps, { ...caller, createdBy: null, format, files: files.map((f) => ({ path: f.path, bytes: f.data.byteLength })), traceId: 'c'.repeat(32) });
  if (!opened.ok) throw new Error(opened.reason);
  for (const f of files) {
    const sent = await uploadPart(deps, { ...caller, uploadId: opened.uploadId, path: f.path, partNumber: 1, ...partBody(f.data) });
    if (!sent.ok) throw new Error(sent.reason);
  }
  return { ...h, deps, sessions, opened, ask: { ...caller, uploadId: opened.uploadId }, keys: opened.files.map((f) => f.key) };
}
