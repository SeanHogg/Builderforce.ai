/**
 * Migration 1429 against REAL Postgres (PGlite): the forward correction for a database that ran the FIRST pushed text
 * of 1422, 1424 and 1426 (commit 784072a71 — the fixtures in `__fixtures__/` are that text, from `git show`).
 *
 *  - OLD database: the earlier text ran, so backfill 2 adopted foreign / unsafe job keys, backfill 4 adopted too-short
 *    and too-deep agent keys and skipped a taken slug, 1424 copied a chunk into another tenant's project, and 1426 never
 *    added last_part_at. 1429 must detach and remove exactly those rows and leave every legitimate row untouched.
 *  - FRESH database: the current text ran, so 1429 changes nothing.
 *
 * The prerequisite tables are the minimal shapes these migrations read and alter (see ownModelArtifactsMigration.pglite).
 */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const read = (relative: string) =>
  readFileSync(new URL(relative, import.meta.url), 'utf8')
    // PGlite runs the file outside a transaction block; the lock timeout is a production guard only.
    .replace(/^SET LOCAL lock_timeout[^\n]*\n/m, '');

const OLD = {
  m1422: read('./__fixtures__/1422_own_model_artifacts.at-784072a71.sql.txt'),
  m1424: read('./__fixtures__/1424_agent_knowledge_bfkp_scope.at-784072a71.sql.txt'),
  m1426: read('./__fixtures__/1426_own_model_upload_claim_eval_source.at-784072a71.sql.txt'),
};
const CURRENT = {
  m1422: read('../../../migrations/1422_own_model_artifacts.sql'),
  m1424: read('../../../migrations/1424_agent_knowledge_bfkp_scope.sql'),
  m1426: read('../../../migrations/1426_own_model_upload_claim_eval_source.sql'),
};
const m1429 = read('../../../migrations/1429_own_model_backfill_correction.sql');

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
    id text PRIMARY KEY, tenant_id integer NOT NULL REFERENCES tenants(id), project_id bigint, name text NOT NULL,
    base_model text, job_id text, r2_artifact_key text, created_at timestamp NOT NULL DEFAULT now());
  CREATE TABLE project_evermind (
    tenant_id integer NOT NULL, project_id integer NOT NULL, name text NOT NULL DEFAULT 'Project Evermind',
    version integer NOT NULL DEFAULT 0);
  CREATE TABLE agent_knowledge_chunks (
    id text PRIMARY KEY, tenant_id integer NOT NULL, agent_id text NOT NULL, ordinal integer NOT NULL,
    chunk_text text NOT NULL, expires_at timestamp, created_at timestamp NOT NULL DEFAULT now());
  CREATE TABLE project_facts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL, project_id bigint NOT NULL,
    key varchar(255) NOT NULL, content text NOT NULL, source varchar(64) NOT NULL DEFAULT 'agent', origin varchar(16),
    expires_at timestamp, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT uq_project_facts UNIQUE (tenant_id, project_id, key));
  CREATE TABLE model_artifact_uploads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL, created_at timestamp NOT NULL DEFAULT now());
  INSERT INTO tenants (id) VALUES (1), (2);
  INSERT INTO projects (id, tenant_id) VALUES (10, 1), (11, 1), (20, 2);
`;

/** Tenant 1's legacy rows: legitimate ones, and every shape the unguarded text adopted. */
const SEED = `
  INSERT INTO tenant_models (tenant_id, name, slug, trained_model_ref) VALUES
    (1, 'own',        'own',               'evermind-models/1/aaa'),
    (1, 'hand-made',  'agent-agent-taken', NULL);
  INSERT INTO ide_training_jobs (id, project_id, r2_artifact_key) VALUES
    ('JOB-OWN',     10, 'artifacts/10/job-own/adapter.bin'),
    ('JOB-FOREIGN', 10, 'artifacts/20/job-b/adapter.bin'),
    ('JOB-CLIMB',   10, 'artifacts/10/../20/job-b/adapter.bin'),
    ('JOB-SHORT',   10, 'artifacts/10/adapter.bin'),
    ('JOB-SIBLING', 10, 'artifacts/11/job-s/adapter.bin');
  INSERT INTO ide_agents (id, tenant_id, project_id, name, r2_artifact_key) VALUES
    ('AGENT-OWN',   1, 10,   'own',   'artifacts/10/job-a/adapter.bin'),
    ('AGENT-SHORT', 1, NULL, 'short', 'artifacts/10/adapter.bin'),
    ('AGENT-DEEP',  1, NULL, 'deep',  'artifacts/10/job-d/sub/adapter.bin'),
    ('AGENT-TAKEN', 1, NULL, 'taken', 'artifacts/10/job-t/adapter.bin'),
    ('AGENT-CROSS', 1, 20,   'cross', NULL);
  INSERT INTO agent_knowledge_chunks (id, tenant_id, agent_id, ordinal, chunk_text) VALUES
    ('C-OWN',   1, 'AGENT-OWN',   0, 'own knowledge'),
    ('C-CROSS', 1, 'AGENT-CROSS', 0, 'lands in tenant 2''s project under the old 1424');
  INSERT INTO project_facts (tenant_id, project_id, key, content, source) VALUES
    (2, 20, 'tenant-2-own', 'tenant 2''s own fact', 'agent');
`;

const prefixes = async (pg: PGlite) =>
  (await pg.query<{ r2_prefix: string }>(`SELECT r2_prefix FROM model_artifacts WHERE tenant_id = 1 ORDER BY r2_prefix`)).rows.map((r) => r.r2_prefix);
const jobArtifact = async (pg: PGlite, id: string) =>
  (await pg.query<{ output_artifact_id: string | null }>(`SELECT output_artifact_id FROM ide_training_jobs WHERE id = $1`, [id])).rows[0]?.output_artifact_id ?? null;
const agentModel = async (pg: PGlite, id: string) =>
  (await pg.query<{ slug: string | null; r2_prefix: string | null }>(
    `SELECT tm.slug, ma.r2_prefix FROM ide_agents a
       LEFT JOIN tenant_models tm ON tm.id = a.tenant_model_id
       LEFT JOIN model_artifacts ma ON ma.id = tm.artifact_id
      WHERE a.id = $1`, [id])).rows[0] ?? null;
const slugs = async (pg: PGlite) =>
  (await pg.query<{ slug: string }>(`SELECT slug FROM tenant_models WHERE tenant_id = 1 ORDER BY slug`)).rows.map((r) => r.slug);
const facts = async (pg: PGlite) =>
  (await pg.query<{ fact: string }>(`SELECT tenant_id || ':' || project_id || ':' || key AS fact FROM project_facts ORDER BY 1`)).rows.map((r) => r.fact);

/** Every row 1429 could touch, as one comparable value. */
const snapshot = async (pg: PGlite) => ({
  artifacts: (await pg.query(`SELECT tenant_id, format, r2_prefix FROM model_artifacts ORDER BY tenant_id, r2_prefix`)).rows,
  models: (await pg.query(`SELECT tm.tenant_id, tm.slug, ma.r2_prefix FROM tenant_models tm LEFT JOIN model_artifacts ma ON ma.id = tm.artifact_id ORDER BY tm.tenant_id, tm.slug`)).rows,
  agents: (await pg.query(`SELECT a.id, tm.slug FROM ide_agents a LEFT JOIN tenant_models tm ON tm.id = a.tenant_model_id ORDER BY a.id`)).rows,
  jobs: (await pg.query(`SELECT j.id, ma.r2_prefix FROM ide_training_jobs j LEFT JOIN model_artifacts ma ON ma.id = j.output_artifact_id ORDER BY j.id`)).rows,
  facts: await facts(pg),
});

const fresh = async () => {
  const pg = new PGlite();
  await pg.exec(PREREQUISITES);
  await pg.exec(SEED);
  return pg;
};

describe('1429 corrects a database that ran the 784072a71 text of 1422 / 1424 / 1426', () => {
  let pg: PGlite;

  beforeAll(async () => {
    pg = await fresh();
    await pg.exec(OLD.m1422);
    await pg.exec(OLD.m1424);
    await pg.exec(OLD.m1426);
  });

  afterAll(async () => {
    await pg.close();
  });

  it('precondition: the old text adopted the foreign and unsafe keys and left the column out', async () => {
    expect(await prefixes(pg)).toEqual(expect.arrayContaining([
      'ide/artifacts/20/job-b', 'ide/artifacts/10/../20/job-b', 'ide/artifacts/10', 'ide/artifacts/11/job-s', 'ide/artifacts/10/job-d/sub',
    ]));
    expect(await jobArtifact(pg, 'JOB-FOREIGN')).not.toBeNull();
    expect((await agentModel(pg, 'AGENT-SHORT'))?.slug).toBe('agent-agent-short');
    expect((await agentModel(pg, 'AGENT-TAKEN'))?.slug).toBeNull();
    expect(await facts(pg)).toContain('1:20:agent:AGENT-CROSS#000000');
    const column = await pg.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'model_artifact_uploads' AND column_name = 'last_part_at'`);
    expect(column.rows).toHaveLength(0);

    await pg.exec(m1429);
  });

  it('regression: adds model_artifact_uploads.last_part_at, nullable timestamp, with its comment', async () => {
    const column = await pg.query<{ data_type: string; is_nullable: string }>(
      `SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name = 'model_artifact_uploads' AND column_name = 'last_part_at'`);
    expect(column.rows).toEqual([{ data_type: 'timestamp without time zone', is_nullable: 'YES' }]);
    const comment = await pg.query<{ c: string | null }>(`SELECT col_description('model_artifact_uploads'::regclass, attnum) AS c FROM pg_attribute WHERE attrelid = 'model_artifact_uploads'::regclass AND attname = 'last_part_at'`);
    expect(comment.rows[0]?.c).toMatch(/^Own Model \(1426\)/);
  });

  it('regression (SECP-G020): every row a foreign, climbing, too-short, too-deep or other-project key adopted is removed', async () => {
    const left = await prefixes(pg);
    for (const p of ['ide/artifacts/20/job-b', 'ide/artifacts/10/../20/job-b', 'ide/artifacts/10', 'ide/artifacts/11/job-s', 'ide/artifacts/10/job-d/sub']) {
      expect(left).not.toContain(p);
    }
  });

  it.each(['JOB-FOREIGN', 'JOB-CLIMB', 'JOB-SHORT', 'JOB-SIBLING'])(
    'regression (SECP-G020): job %s is detached from the removed row', async (id) => {
      expect(await jobArtifact(pg, id)).toBeNull();
    },
  );

  it.each(['AGENT-SHORT', 'AGENT-DEEP'])(
    'regression (SECP-G020): agent %s is detached and its backfilled registration removed', async (id) => {
      expect((await agentModel(pg, id))?.slug).toBeNull();
      expect(await slugs(pg)).not.toContain(`agent-${id.toLowerCase()}`);
    },
  );

  it('regression: legitimate rows are untouched', async () => {
    const left = await prefixes(pg);
    expect(left).toEqual(expect.arrayContaining(['evermind-models/1/aaa', 'ide/artifacts/10/job-own', 'ide/artifacts/10/job-a', 'ide/artifacts/10/job-t']));
    expect(await jobArtifact(pg, 'JOB-OWN')).not.toBeNull();
    expect(await agentModel(pg, 'AGENT-OWN')).toEqual({ slug: 'agent-agent-own', r2_prefix: 'ide/artifacts/10/job-a' });
    const own = await pg.query<{ r2_prefix: string | null }>(`SELECT ma.r2_prefix FROM tenant_models tm LEFT JOIN model_artifacts ma ON ma.id = tm.artifact_id WHERE tm.slug = 'own'`);
    expect(own.rows[0]?.r2_prefix).toBe('evermind-models/1/aaa');
  });

  it('regression (L3): an agent whose agent-<id> slug was taken is registered as agent-<id>-adapter; the hand-made model is untouched', async () => {
    expect(await agentModel(pg, 'AGENT-TAKEN')).toEqual({ slug: 'agent-agent-taken-adapter', r2_prefix: 'ide/artifacts/10/job-t' });
    const handMade = await pg.query<{ name: string; artifact_id: string | null }>(`SELECT name, artifact_id FROM tenant_models WHERE tenant_id = 1 AND slug = 'agent-agent-taken'`);
    expect(handMade.rows).toEqual([{ name: 'hand-made', artifact_id: null }]);
  });

  it('regression (L4): agent knowledge copied into another tenant\'s project is deleted; own facts are kept', async () => {
    const left = await facts(pg);
    expect(left).not.toContain('1:20:agent:AGENT-CROSS#000000');
    expect(left).toContain('1:10:agent:AGENT-OWN#000000');
    expect(left).toContain('2:20:tenant-2-own');
  });

  it('regression: drops its helper functions', async () => {
    const fns = await pg.query(`SELECT proname FROM pg_proc WHERE proname LIKE 'own_model_1429_%'`);
    expect(fns.rows).toHaveLength(0);
  });

  it('is idempotent: a second run changes nothing', async () => {
    const before = await snapshot(pg);
    await pg.exec(m1429);
    expect(await snapshot(pg)).toEqual(before);
  });
});

describe('1429 on a database that ran the CURRENT 1422 / 1424 / 1426', () => {
  it('regression: is a no-op', async () => {
    const pg = await fresh();
    try {
      await pg.exec(CURRENT.m1422);
      await pg.exec(CURRENT.m1424);
      await pg.exec(CURRENT.m1426);
      const before = await snapshot(pg);
      // The current text already registers the taken-slug agent and never copies the cross-tenant chunk.
      expect(before.agents).toContainEqual({ id: 'AGENT-TAKEN', slug: 'agent-agent-taken-adapter' });
      expect(before.facts).not.toContain('1:20:agent:AGENT-CROSS#000000');
      await pg.exec(m1429);
      expect(await snapshot(pg)).toEqual(before);
    } finally {
      await pg.close();
    }
  });
});

/** The guard lines of one statement, keyword-stripped, so a predicate is compared by its text and not its position. */
const guardLines = (statement: string, alias: 'j' | 'a') =>
  statement.split('\n')
    .map((l) => l.trim().replace(/^(AND|ON|WHERE)\s+/, ''))
    .filter((l) => l.includes(`${alias}.r2_artifact_key`) && !l.startsWith('SELECT') && !l.includes('regexp_replace') && !l.startsWith('FROM'))
    .sort();

describe('1429 re-uses 1422\'s guard text verbatim (the two cannot drift)', () => {
  const s1422 = CURRENT.m1422.replace(/--[^\n]*/g, '');
  const s1429 = m1429.replace(/--[^\n]*/g, '');

  it('regression: the job-key guard is backfill 2\'s', () => {
    const backfill2 = s1422.match(/INSERT INTO model_artifacts[^;]*FROM ide_training_jobs j[^;]*;/)?.[0] ?? '';
    const helper = s1429.match(/FUNCTION own_model_1429_job_key_ok[\s\S]*?\$fn\$;/)?.[0] ?? '';
    expect(guardLines(backfill2, 'j').length).toBeGreaterThanOrEqual(8);
    expect(guardLines(helper, 'j')).toEqual(guardLines(backfill2, 'j'));
  });

  it('regression: the agent-key guard (and its projects join) is backfill 4\'s', () => {
    const backfill4 = s1422.match(/INSERT INTO model_artifacts[^;]*FROM ide_agents a[^;]*;/)?.[0] ?? '';
    const helper = s1429.match(/FUNCTION own_model_1429_agent_key_ok[\s\S]*?\$fn\$;/)?.[0] ?? '';
    expect(guardLines(backfill4, 'a').length).toBeGreaterThanOrEqual(9);
    expect(guardLines(helper, 'a')).toEqual(guardLines(backfill4, 'a'));
    expect(backfill4).toMatch(/p\.tenant_id = a\.tenant_id/);
    expect(helper).toMatch(/p\.tenant_id = a\.tenant_id/);
  });

  it('is expand-safe: drops no column or table', () => {
    expect(s1429).not.toMatch(/DROP\s+(COLUMN|TABLE)/i);
  });
});
