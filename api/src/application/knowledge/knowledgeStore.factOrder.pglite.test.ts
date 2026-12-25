/** Which facts a bounded read keeps when a batch write stamped them all with one time: the same ones, however they lie on disk. */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { MAX_SCOPE_FACTS, drizzleKnowledgeStore } from './knowledgeStore';

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`CREATE TABLE project_facts (tenant_id integer, project_id bigint, key varchar(255), content text, source text, importance real DEFAULT 0.5,
    file_anchors jsonb, updated_at timestamp, created_by text, origin text, superseded_by bigint, expires_at timestamp, UNIQUE (tenant_id, project_id, key));`);
});
afterAll(() => pg.close());

const OVER = 40;
const keyOf = (i: number): string => `claim:${String(i).padStart(5, '0')}`;

/** The keys one read keeps after `MAX_SCOPE_FACTS + OVER` facts of one instant, and one newer fact, are inserted in `order`. */
async function keptAfter(order: string): Promise<string[]> {
  await pg.exec(`TRUNCATE project_facts;
    INSERT INTO project_facts (tenant_id, project_id, key, content, source, file_anchors, updated_at)
      SELECT 1, 1, 'claim:' || lpad(g::text, 5, '0'), 'fact', 'review', '[{"path":"docs/a.md"}]', '2026-01-01' FROM generate_series(1, ${MAX_SCOPE_FACTS + OVER}) g ORDER BY ${order};
    INSERT INTO project_facts (tenant_id, project_id, key, content, source, file_anchors, updated_at) VALUES (1, 1, 'claim:newest', 'fact', 'review', '[{"path":"docs/a.md"}]', '2026-01-02');`);
  return (await drizzleKnowledgeStore(drizzle(pg) as unknown as Db, 1, 1).facts(new Set(['docs/a.md']))).map((f) => f.key);
}

it('regression: facts of one instant cut at the limit are the same ones in the same order, whatever order they were written in', async () => {
  // The newest first; the tie is then cut by key.
  const expected = ['claim:newest', ...Array.from({ length: MAX_SCOPE_FACTS - 1 }, (_, i) => keyOf(i + 1))];
  for (const order of ['g', 'g DESC', 'md5(g::text)']) expect(await keptAfter(order)).toEqual(expected);
});
