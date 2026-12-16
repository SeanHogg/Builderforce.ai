/** THE shared PGlite rewrite: vector types, the vector extension and vector-only indexes, and nothing else. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';
import { pgliteCompatibleSql } from './pgliteCompatibleSql';

vi.setConfig({ testTimeout: 60_000 });

const migration = (file: string): string =>
  readFileSync(fileURLToPath(new URL(`../../migrations/${file}`, import.meta.url).href), 'utf8');

describe('pgliteCompatibleSql', () => {
  it('turns the vector extension into a no-op and every vector(N) column into text', () => {
    const out = pgliteCompatibleSql('CREATE EXTENSION IF NOT EXISTS vector;\nALTER TABLE m ADD COLUMN e vector(1536);\nALTER TABLE m ADD COLUMN f vector(1024);');
    expect(out).not.toMatch(/EXTENSION/);
    expect(out).toContain('ADD COLUMN e text;');
    expect(out).toContain('ADD COLUMN f text;');
  });

  it('drops hnsw and ivfflat indexes but keeps every other index', () => {
    const sql = [
      'CREATE INDEX IF NOT EXISTS m_hnsw\n  ON m USING hnsw (e vector_cosine_ops);',
      'CREATE INDEX m_ivf ON m USING ivfflat (e vector_l2_ops) WITH (lists = 100);',
      'CREATE INDEX IF NOT EXISTS m_tenant ON m (tenant_id);',
      'CREATE UNIQUE INDEX m_uq ON m USING btree (a);',
    ].join('\n');
    const out = pgliteCompatibleSql(sql);
    expect(out).not.toMatch(/hnsw|ivfflat/);
    expect(out).toContain('CREATE INDEX IF NOT EXISTS m_tenant ON m (tenant_id);');
    expect(out).toContain('CREATE UNIQUE INDEX m_uq ON m USING btree (a);');
  });

  it('regression: leaves tsvector and to_tsvector alone', () => {
    const sql = "ALTER TABLE d ADD COLUMN s tsvector;\nCREATE INDEX d_s ON d USING gin (to_tsvector('english', body));";
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });

  it('regression: schema-qualified vector(N) columns become text, whole', () => {
    const out = pgliteCompatibleSql('CREATE TABLE m ("e" "public"."vector"(1536), "f" public.vector(3) NOT NULL);');
    expect(out).toBe('CREATE TABLE m ("e" text, "f" text NOT NULL);');
  });

  it('regression: halfvec(N) columns become text', () => {
    expect(pgliteCompatibleSql('ALTER TABLE m ADD COLUMN h halfvec(1024);')).toBe('ALTER TABLE m ADD COLUMN h text;');
  });

  it('regression: a bare dimensionless vector or halfvec in a type position becomes text', () => {
    const out = pgliteCompatibleSql('CREATE TABLE m (a vector, b public.vector DEFAULT NULL, c halfvec[],\n d vector\n);');
    expect(out).toBe('CREATE TABLE m (a text, b text DEFAULT NULL, c text[],\n d text\n);');
  });

  it('regression: a quoted "vector" identifier and vector operator classes are left alone', () => {
    const sql = 'CREATE TABLE m ("vector" text);\nCREATE INDEX m_e ON m USING gist (e vector_cosine_ops);';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });

  it('regression: every pgvector migration applies on PGlite once rewritten', async () => {
    const pg = new PGlite();
    try {
      // The tables these migrations ALTER or reference, with only the columns they name.
      await pg.exec(`CREATE TABLE tenants (id integer PRIMARY KEY);
        CREATE TABLE agent_memory (id serial PRIMARY KEY, tenant_id integer, updated_at timestamptz);
        CREATE TABLE project_facts (id serial PRIMARY KEY, tenant_id integer, updated_at timestamptz);`);
      for (const file of ['1134_memory_semantic_recall.sql', '1256_memory_embedding_1024.sql', '1344_run_deltas.sql']) {
        await expect(pg.exec(pgliteCompatibleSql(migration(file))), file).resolves.toBeDefined();
      }
    } finally {
      await pg.close();
    }
  });
});
