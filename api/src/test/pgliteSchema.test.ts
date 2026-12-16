/** THE full-schema PGlite harness: the bootstrap statement list applies whole, once per process. */
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';
import { applyStatements, configuredSchema, configuredSchemaFiles, fullSchemaDatabase, fullSchemaStatements } from './pgliteSchema';

vi.setConfig({ hookTimeout: 180_000, testTimeout: 180_000 });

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
