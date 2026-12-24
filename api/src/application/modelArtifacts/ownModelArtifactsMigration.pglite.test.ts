/**
 * Migration 1422's backfills against REAL Postgres (PGlite). A `model_artifacts` row is proof of
 * ownership (`ownModelRefScope.owns`), so the backfills must adopt a legacy ref only when its
 * layout names the row's OWN tenant — never another tenant's prefix (H1).
 *
 * The prerequisite tables are the minimal shapes 1422 reads and alters (their real migrations pull
 * in most of the schema); 1422 itself runs unchanged from the file.
 */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

let pg: PGlite;

const PREREQUISITES = `
  CREATE TABLE tenants (id integer PRIMARY KEY);
  CREATE TABLE users (id varchar(36) PRIMARY KEY);
  CREATE TABLE projects (id bigint PRIMARY KEY, tenant_id integer NOT NULL REFERENCES tenants(id));
  CREATE TABLE ide_datasets (id text PRIMARY KEY);
  CREATE TABLE ide_training_jobs (
    id text PRIMARY KEY, project_id bigint REFERENCES projects(id), dataset_id text, base_model text,
    r2_artifact_key text, created_at timestamp NOT NULL DEFAULT now());
  CREATE TABLE telemetry_spans (id bigserial PRIMARY KEY);
  CREATE TABLE tenant_models (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL REFERENCES tenants(id),
    name varchar(255) NOT NULL, slug varchar(255) NOT NULL, base_model text, trained_model_ref text,
    visibility varchar(16) NOT NULL DEFAULT 'tenant', created_by varchar(36), created_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT uq_tenant_models_slug UNIQUE (tenant_id, slug));
  CREATE TABLE ide_agents (
    id text PRIMARY KEY, tenant_id integer NOT NULL REFERENCES tenants(id), name text NOT NULL, base_model text,
    job_id text, r2_artifact_key text, created_at timestamp NOT NULL DEFAULT now());
  CREATE TABLE project_evermind (
    tenant_id integer NOT NULL, project_id integer NOT NULL, name text NOT NULL DEFAULT 'Project Evermind',
    version integer NOT NULL DEFAULT 0);
  INSERT INTO tenants (id) VALUES (1), (2), (12);
  INSERT INTO projects (id, tenant_id) VALUES (10, 1), (11, 1), (20, 2);
`;

/** Tenant 1's legacy rows: one own and several foreign or unsafe refs/keys. */
const SEED = `
  INSERT INTO tenant_models (tenant_id, name, slug, trained_model_ref) VALUES
    (1, 'own',            'own',            'evermind-models/1/aaa'),
    (1, 'own-project',    'own-project',    'evermind/project/1/10/v3'),
    (1, 'foreign',        'foreign',        'evermind-models/2/bbb'),
    (1, 'foreign-prefix', 'foreign-prefix', 'evermind-models/12/ccc'),
    (1, 'climb',          'climb',          'evermind-models/1/../2/bbb'),
    (1, 'no-tenant',      'no-tenant',      'some/other/path');
  INSERT INTO ide_agents (id, tenant_id, name, r2_artifact_key) VALUES
    ('AGENT-OWN',     1, 'own',     'artifacts/10/job-a/adapter.bin'),
    ('AGENT-FOREIGN', 1, 'foreign', 'artifacts/20/job-b/adapter.bin'),
    ('AGENT-CLIMB',   1, 'climb',   'artifacts/10/../../artifacts/20/job-b/adapter.bin'),
    ('AGENT-LOCAL',   1, 'local',   'local://adapter.bin'),
    ('AGENT-SHORT',   1, 'short',   'artifacts/10/adapter.bin'),
    ('AGENT-DEEP',    1, 'deep',    'artifacts/10/job-d/sub/adapter.bin');
  INSERT INTO ide_training_jobs (id, project_id, r2_artifact_key) VALUES
    ('JOB-OWN',     10, 'artifacts/10/job-own/adapter.bin'),
    ('JOB-FOREIGN', 10, 'artifacts/20/job-b/adapter.bin'),
    ('JOB-CLIMB',   10, 'artifacts/10/../20/job-b/adapter.bin'),
    ('JOB-BLANK',   10, 'artifacts/10/ /adapter.bin'),
    ('JOB-SHORT',   10, 'artifacts/10/adapter.bin'),
    ('JOB-DEEP',    10, 'artifacts/10/job-e/sub/adapter.bin');
  INSERT INTO ide_agents (id, tenant_id, name, job_id, r2_artifact_key) VALUES
    ('AGENT-WRONG-PROJECT', 1, 'mismatch', 'JOB-OWN', 'artifacts/11/other/adapter.bin');
`;

const migration = readFileSync(new URL('../../../migrations/1422_own_model_artifacts.sql', import.meta.url), 'utf8')
  // PGlite runs the file outside a transaction block; the lock timeout is a production guard only.
  .replace(/^SET LOCAL lock_timeout[^\n]*\n/m, '');

const artifactPrefixes = async (tenantId: number) =>
  (await pg.query<{ r2_prefix: string }>(`SELECT r2_prefix FROM model_artifacts WHERE tenant_id = $1 ORDER BY r2_prefix`, [tenantId])).rows.map((r) => r.r2_prefix);
const modelArtifact = async (slug: string) =>
  (await pg.query<{ artifact_id: string | null }>(`SELECT artifact_id FROM tenant_models WHERE tenant_id = 1 AND slug = $1`, [slug])).rows[0]?.artifact_id ?? null;
const agentModel = async (id: string) =>
  (await pg.query<{ tenant_model_id: string | null }>(`SELECT tenant_model_id FROM ide_agents WHERE id = $1`, [id])).rows[0]?.tenant_model_id ?? null;
const jobArtifact = async (id: string) =>
  (await pg.query<{ output_artifact_id: string | null }>(`SELECT output_artifact_id FROM ide_training_jobs WHERE id = $1`, [id])).rows[0]?.output_artifact_id ?? null;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(PREREQUISITES);
  await pg.exec(SEED);
  await pg.exec(migration);
});

afterAll(async () => {
  await pg.close();
});

describe('1422 backfills adopt only the row\'s own tenant\'s refs (H1)', () => {
  it('regression: a trained_model_ref under the tenant\'s own layout still gets an artifact', async () => {
    expect(await modelArtifact('own')).not.toBeNull();
    expect(await modelArtifact('own-project')).not.toBeNull();
    expect(await artifactPrefixes(1)).toEqual(expect.arrayContaining(['evermind-models/1/aaa', 'evermind/project/1/10/v3']));
  });

  it.each(['foreign', 'foreign-prefix', 'climb', 'no-tenant'])(
    'regression: a trained_model_ref outside the tenant\'s layout (%s) gets no artifact',
    async (slug) => {
      expect(await modelArtifact(slug)).toBeNull();
    },
  );

  it('regression: no artifact row is written under a foreign or unsafe prefix', async () => {
    const prefixes = await artifactPrefixes(1);
    for (const p of prefixes) {
      expect(p).not.toMatch(/(^|\/)\.\.(\/|$)/);
      expect(p).not.toMatch(/^evermind-models\/(2|12)\//);
      expect(p).not.toMatch(/^ide\/artifacts\/20\//);
    }
    expect(prefixes).not.toContain('some/other/path');
  });

  it('regression: an agent key under the tenant\'s own project is registered and attached', async () => {
    expect(await artifactPrefixes(1)).toContain('ide/artifacts/10/job-a');
    expect(await agentModel('AGENT-OWN')).not.toBeNull();
  });

  it.each(['AGENT-FOREIGN', 'AGENT-CLIMB', 'AGENT-LOCAL'])(
    'regression: an agent key outside the tenant\'s projects (%s) is not registered or attached',
    async (id) => {
      expect(await agentModel(id)).toBeNull();
      const slug = `agent-${id.toLowerCase()}`;
      const rows = await pg.query(`SELECT 1 FROM tenant_models WHERE tenant_id = 1 AND slug = $1`, [slug]);
      expect(rows.rows).toHaveLength(0);
    },
  );

  it('regression: a job key under the job\'s own project is adopted', async () => {
    expect(await artifactPrefixes(1)).toContain('ide/artifacts/10/job-own');
    expect(await jobArtifact('JOB-OWN')).not.toBeNull();
  });

  it.each(['JOB-FOREIGN', 'JOB-CLIMB', 'JOB-BLANK'])(
    'regression: a job key naming another tenant\'s project, a `..` or a blank segment (%s) is not adopted',
    async (id) => {
      expect(await jobArtifact(id)).toBeNull();
    },
  );

  it.each([
    ['AGENT-SHORT', 'agent'], ['AGENT-DEEP', 'agent'], ['JOB-SHORT', 'job'], ['JOB-DEEP', 'job'],
  ])('regression (L-1): a key that is not exactly artifacts/<p>/<job>/<file> (%s) is not adopted', async (id, kind) => {
    if (kind === 'agent') {
      expect(await agentModel(id)).toBeNull();
      const rows = await pg.query(`SELECT 1 FROM tenant_models WHERE tenant_id = 1 AND slug = $1`, [`agent-${id.toLowerCase()}`]);
      expect(rows.rows).toHaveLength(0);
    } else {
      expect(await jobArtifact(id)).toBeNull();
    }
  });

  it('regression (L-1): no artifact prefix is written for a too-short or too-deep key', async () => {
    const prefixes = await artifactPrefixes(1);
    // Too short: `artifacts/10/adapter.bin` would have become the prefix `ide/artifacts/10`.
    expect(prefixes).not.toContain('ide/artifacts/10');
    expect(prefixes).not.toContain('ide/artifacts/10/job-d/sub');
    expect(prefixes).not.toContain('ide/artifacts/10/job-e/sub');
  });

  it('regression: no tenant is handed another tenant\'s adapter prefix by a job key', async () => {
    expect(await artifactPrefixes(1)).not.toContain('ide/artifacts/20/job-b');
    expect(await artifactPrefixes(1)).not.toContain('ide/artifacts/10/ ');
  });

  it('regression: an associated job must own the key project even within one tenant', async () => {
    expect(await agentModel('AGENT-WRONG-PROJECT')).toBeNull();
    expect(await artifactPrefixes(1)).not.toContain('ide/artifacts/11/other');
  });

  it('is idempotent: a second run adds nothing', async () => {
    const before = (await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM model_artifacts')).rows[0]!.n;
    await pg.exec(migration);
    const after = (await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM model_artifacts')).rows[0]!.n;
    expect(after).toBe(before);
  });
});
