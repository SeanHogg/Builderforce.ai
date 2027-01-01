/** Which rows the registry sweep registers, read off the statements it runs. */
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { projectRegistry } from './registryProjection';

/** Every `INSERT INTO objects` of one sweep, on a database that has every table and column asked about. */
async function registrations(): Promise<Array<{ text: string; kind: unknown }>> {
  const out: Array<{ text: string; kind: unknown }> = [];
  const db = {
    execute: async (query: SQL) => {
      const { sql, params } = new PgDialect().sqlToQuery(query);
      if (sql.includes('INSERT INTO objects')) out.push({ text: sql.replace(/\s+/g, ' '), kind: params[0] });
      return { rows: sql.includes('information_schema') ? [{ one: 1 }] : [], rowCount: 0 };
    },
  } as unknown as Db;
  await projectRegistry({} as Env, db);
  return out;
}

describe('projectRegistry', () => {
  it('regression: registers only top-level runs, titled by what ran rather than by a number', async () => {
    const runs = (await registrations()).filter((row) => row.kind === 'run');
    expect(runs).toHaveLength(1);
    expect(runs[0]!.text).toContain('FROM runs WHERE tenant_id IS NOT NULL AND (parent_run_id IS NULL)');
    expect(runs[0]!.text).toContain('COALESCE(kind::text');
  });

  it('a projection without a predicate still registers every row that has a workspace', async () => {
    const projects = (await registrations()).find((row) => row.kind === 'project')!;
    expect(projects.text).toContain('FROM projects WHERE tenant_id IS NOT NULL) AS src');
  });
});
