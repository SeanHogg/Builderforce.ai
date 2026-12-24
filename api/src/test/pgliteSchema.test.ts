/** THE full-schema PGlite harness: the bootstrap statement list applies whole, once per process. */
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';
import { applyStatements, configuredSchema, configuredSchemaFiles, fullSchemaDatabase, fullSchemaStatements } from './pgliteSchema';
import { liveMigrationForeignKeys } from '../../scripts/lib/migrationOnlyForeignKeys.mjs';
import { fileURLToPath } from 'node:url';

vi.setConfig({ hookTimeout: 180_000, testTimeout: 180_000 });

const API_ROOT = fileURLToPath(new URL('../../', import.meta.url).href);

/**
 * Live migration keys a fresh schema legitimately CANNOT hold, as `<table>.<constraint name>` — each
 * one is Drizzle drift (a column type or a missing unique key) and carries its reason here. Empty:
 * every key the migrations leave live is applied to a bootstrapped database. A key that cannot be
 * applied fails the check above until it is fixed in the schema or listed with its reason.
 */
const KNOWN_UNAPPLIED_FOREIGN_KEYS: ReadonlySet<string> = new Set();

describe('fullSchemaDatabase', () => {
  it('builds every table a cloud run writes, on one database', async () => {
    const { pg } = await fullSchemaDatabase();
    const { rows } = await pg.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1)",
      [['tenants', 'projects', 'tasks', 'executions', 'tool_audit_events', 'tool_intents', 'run_delta_findings']],
    );
    expect(rows.map((r) => r.table_name).sort()).toEqual(
      ['executions', 'projects', 'run_delta_findings', 'tasks', 'tenants', 'tool_audit_events', 'tool_intents'],
    );
  });

  it('regression: the schema is applied once per process; every caller shares the cached database', async () => {
    const [a, b] = await Promise.all([fullSchemaDatabase(), fullSchemaDatabase()]);
    expect(a).toBe(b);
    expect(await fullSchemaDatabase()).toBe(a);
  });

  it('regression: every foreign key the migrations leave live exists on the bootstrapped schema, unless listed as unappliable', async () => {
    const { pg } = await fullSchemaDatabase();
    const { rows: fks } = await pg.query<{ t: string; r: string; cols: string }>(
      `SELECT c.conrelid::regclass::text AS t, c.confrelid::regclass::text AS r,
              (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                 FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                 JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS cols
         FROM pg_constraint c WHERE c.contype = 'f'`,
    );
    const present = new Set(fks.map((f) => `${f.t}|${f.cols}|${f.r}`));
    const { rows: cols } = await pg.query<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'",
    );
    const columnsOf = new Map<string, Set<string>>();
    for (const c of cols) columnsOf.set(c.table_name, (columnsOf.get(c.table_name) ?? new Set()).add(c.column_name));

    const { foreignKeys } = liveMigrationForeignKeys(API_ROOT);
    expect(foreignKeys.length).toBeGreaterThan(0);
    const missing = foreignKeys
      // A key whose table, column or target this schema does not have is not part of it (a retired table).
      .filter((fk) => fk.columns.every((c) => columnsOf.get(fk.table)?.has(c)) && fk.refColumns.every((c) => columnsOf.get(fk.refTable)?.has(c)))
      .filter((fk) => !present.has(`${fk.table}|${fk.columns.join(',')}|${fk.refTable}`))
      .filter((fk) => !KNOWN_UNAPPLIED_FOREIGN_KEYS.has(`${fk.table}.${fk.name}`))
      .map((fk) => `${fk.table}.${fk.name} (${fk.columns.join(',')} → ${fk.refTable}) from ${fk.file}`);
    expect(missing).toEqual([]);
  });

  it('regression: the plain-id references of PRD 20 §3 are enforced on a bootstrapped schema, under their migration names', async () => {
    const { pg } = await fullSchemaDatabase();
    const names = [
      'proposal_evaluations_job_id_fkey', // 0293
      'fk_objects_tenant', // 0418
      'tenant_models_persona_id_fkey', // 0211
      'tenant_models_project_id_fkey', // 1422
      'ide_agents_tenant_model_id_fkey', // 1422
      'model_artifact_uploads_job_id_fkey', // 1425
    ];
    const { rows } = await pg.query<{ conname: string }>("SELECT conname FROM pg_constraint WHERE contype = 'f' AND conname = ANY($1)", [names]);
    expect(rows.map((r) => r.conname).sort()).toEqual([...names].sort());
  });

  it('regression: deleting a project cascades to its tenant_models rows (1422) on a bootstrapped schema', async () => {
    const { pg } = await fullSchemaDatabase();
    const { rows } = await pg.query<{ target: string; on_delete: string }>(
      `SELECT confrelid::regclass::text AS target, confdeltype AS on_delete
         FROM pg_constraint WHERE conname = 'tenant_models_project_id_fkey' AND conrelid = 'tenant_models'::regclass`,
    );
    expect(rows).toEqual([{ target: 'projects', on_delete: 'c' }]);
  });

  it('regression: no vector type or vector-only index reaches PGlite', async () => {
    const statements = await fullSchemaStatements();
    expect(statements.length).toBeGreaterThan(0);
    expect(statements.some((s) => /\bvector\(\d+\)|USING\s+"?(hnsw|ivfflat)/i.test(s))).toBe(false);
  });
});

describe('the configured schema', () => {
  it('regression: the harness reads the schema files drizzle.config.ts lists, as drizzle-kit does', () => {
    const files = configuredSchemaFiles().map((f) => f.split('\\').join('/'));
    expect(files).toEqual([expect.stringMatching(/\/api\/src\/infrastructure\/database\/schema\.ts$/)]);
    // One path or several: every listed file is read, relative to the api root.
    expect(configuredSchemaFiles({ schema: ['./a.ts', './b/c.ts'] }).map((f) => f.split('\\').join('/')))
      .toEqual([expect.stringMatching(/\/api\/a\.ts$/), expect.stringMatching(/\/api\/b\/c\.ts$/)]);
  });

  it('regression: a config with no schema is refused, never an empty database', () => {
    expect(() => configuredSchemaFiles({})).toThrow(/lists no schema/);
  });

  it('merges every configured module into one schema object holding the tables', async () => {
    const schema = await configuredSchema();
    expect(schema).toHaveProperty('tenants');
    expect(schema).toHaveProperty('executions');
  });
});

describe('applyStatements', () => {
  it('regression: a statement PGlite refuses throws with its position and text, never skipped', async () => {
    const pg = new PGlite();
    try {
      await expect(applyStatements(pg, ['CREATE TABLE ok (id integer)', 'CREATE TABLE bad (id no_such_type)']))
        .rejects.toThrow(/statement 2\/2 failed on PGlite[\s\S]*CREATE TABLE bad/);
    } finally {
      await pg.close();
    }
  });
});
