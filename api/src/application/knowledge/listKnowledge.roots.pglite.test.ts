/**
 * The facts of MANY roots (a `knowledge-pack` dataset build) over the real store and ledger on Postgres (PGlite) and an
 * in-memory R2: the statements sent and the rows one of them answers must stay bounded, and the answer must be exactly what
 * one read per root gives. `project_facts` carries the columns the store selects; the ledger is migration 1300's.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { r2AnalysisSnapshots, r2ExtractedCache } from './knowledgeBlobs';
import { drizzleKnowledgeStore } from './knowledgeStore';
import { drizzleLedger } from './knowledgeLedger';
import type { KnowledgeGraphDeps } from './getKnowledgeGraph';
import { ROOTS_PER_QUERY, ROWS_PER_QUERY, rootBatches } from './knowledgeRootBatches';
import { listKnowledgeFacts, listKnowledgeFactsOfRoots } from './listKnowledge';

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

const migration = (name: string): string => readFileSync(fileURLToPath(new URL(`../../../migrations/${name}`, import.meta.url).href), 'utf8');

let pg: PGlite;
let db: Db;
/** What was sent: statements, rows answered, the most rows one statement answered, and the hashes each index lookup asked for. */
const sent = { queries: 0, rows: 0, peak: 0, located: [] as number[] };
const reset = () => Object.assign(sent, { queries: 0, rows: 0, peak: 0, located: [] });

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`CREATE TABLE tenants (id serial PRIMARY KEY); CREATE TABLE projects (id serial PRIMARY KEY);
    INSERT INTO tenants SELECT FROM generate_series(1, 2); INSERT INTO projects SELECT FROM generate_series(1, 2);
    CREATE TABLE project_facts (tenant_id integer, project_id bigint, key text, content text, source text, importance real DEFAULT 0.5,
      file_anchors jsonb, updated_at timestamp, created_by text, origin text, superseded_by bigint, expires_at timestamp);`);
  await pg.exec(/CREATE TABLE IF NOT EXISTS knowledge_scopes \([\s\S]*?\n\);/.exec(migration('1278_knowledge_relations.sql'))![0]);
  for (const m of [
    '1279_knowledge_scope_previous_digest.sql', '1294_knowledge_scope_provenance.sql', '1343_knowledge_scope_measured_with.sql', '1367_knowledge_scope_commit_sha.sql',
  ]) await pg.exec(migration(m));
  await pg.exec(`BEGIN; ${migration('1300_knowledge_extracted_index_and_sources.sql')} COMMIT;`);
  db = drizzle(pg) as unknown as Db;
  const query = pg.query.bind(pg);
  pg.query = (async (...args: Parameters<typeof query>) => {
    const result = await query(...args);
    sent.queries += 1;
    sent.rows += result.rows.length;
    sent.peak = Math.max(sent.peak, result.rows.length);
    return result;
  }) as typeof pg.query;
});
afterAll(() => pg.close());
const truncate = () => pg.exec('TRUNCATE project_facts, knowledge_scopes, knowledge_sources, knowledge_extracted_index');
beforeEach(truncate);

/**
 * `n` reviewed roots `r1..rn` of tenant 1; root `g` holds `docs/g.md`, the shared `docs/all.md` and `extra` files no fact
 * names; each own file has one fact, the shared file one.
 */
const seed = (n: number, extra = 0) => pg.exec(`
  INSERT INTO knowledge_scopes (tenant_id, project_id, root_id, title, packs, last_digest) SELECT 1, 1, 'r' || g, 'Root ' || g, ARRAY['docs'], 'd' || g FROM generate_series(1, ${n}) g;
  INSERT INTO knowledge_sources (tenant_id, project_id, root_id, source_id, path, hash)
    SELECT 1, 1, 'r' || g, p, p, 'h-' || g || '-' || p FROM generate_series(1, ${n}) g,
      LATERAL (SELECT 'docs/' || g || '.md' UNION ALL SELECT 'docs/all.md' UNION ALL SELECT 'extra/' || i || '.md' FROM generate_series(1, ${extra}) i) v(p);
  INSERT INTO project_facts (tenant_id, project_id, key, content, source, file_anchors, updated_at)
    SELECT 1, 1, 'claim:' || g, 'fact ' || g, 'review', jsonb_build_array(jsonb_build_object('path', CASE WHEN g = 0 THEN 'docs/all.md' ELSE 'Docs/' || g || '.md' END)), now() - g * interval '1 minute'
    FROM generate_series(0, ${n}) g;`);

const FOREIGN_BUNDLE = 'foreign-bundle';
const foreignBody = JSON.stringify([{ sourceRef: 'src:none::none.md', sourceHash: 'x', nodes: [], edges: [], keys: [] }]);

/**
 * The SAME root ids for tenant 2 (its own project) and for tenant 1's other project. Each root names its NEIGHBOUR's file, and
 * each body of tenant 1 is also indexed there, as a body that names nothing: a read that lost its scope answers other facts.
 */
const seedForeign = async (n: number) => {
  for (const [tenant, project] of [[2, 2], [1, 2], [2, 1]]) await pg.exec(`
    INSERT INTO knowledge_scopes (tenant_id, project_id, root_id, title, packs, last_digest) SELECT ${tenant}, ${project}, 'r' || g, 'Foreign ' || g, ARRAY['docs'], 'f' || g FROM generate_series(1, ${n}) g;
    INSERT INTO knowledge_sources (tenant_id, project_id, root_id, source_id, path, hash)
      SELECT ${tenant}, ${project}, 'r' || g, p, p, 'h-' || g || '-' || p FROM generate_series(1, ${n}) g, LATERAL (VALUES ('docs/' || (g % ${n} + 1) || '.md')) v(p);
    INSERT INTO knowledge_extracted_index (tenant_id, project_id, hash, bundle_key, byte_offset, byte_length)
      SELECT ${tenant}, ${project}, 'h-' || g || '-docs/' || g || '.md', '${FOREIGN_BUNDLE}', 0, ${foreignBody.length} FROM generate_series(1, ${n}) g;
    INSERT INTO project_facts (tenant_id, project_id, key, content, source, file_anchors, updated_at)
      SELECT ${tenant}, ${project}, 'claim:' || g, 'foreign ' || g, 'review', jsonb_build_array(jsonb_build_object('path', 'docs/' || g || '.md')), now() FROM generate_series(1, ${n}) g;`);
};

/** R2 whose per-hash body `h-<g>-<path>` exists for every seeded source of tenant 1; none of those is indexed, so each needs one lookup. */
function bucket(): R2Bucket {
  const put = new Map<string, string>();
  return {
    get: async (key: string) => {
      const hash = /extracted\/(h-.+)\.json$/.exec(decodeURIComponent(key))?.[1];
      const [, g, path] = /^h-(\d+)-(.+)$/.exec(hash ?? '') ?? [];
      const own = path ? JSON.stringify([{ sourceRef: `src:r${g}::${path}`, sourceHash: hash, nodes: [], edges: [], keys: [] }]) : undefined;
      const body = put.get(key) ?? (key === FOREIGN_BUNDLE ? foreignBody : own);
      return body === undefined ? null : { json: async () => JSON.parse(body) as unknown, arrayBuffer: async () => new TextEncoder().encode(body).buffer };
    },
    put: async (key: string, body: string) => void put.set(key, body),
    list: async () => ({ objects: [], truncated: false }),
  } as unknown as R2Bucket;
}

function deps(uploads = bucket()): KnowledgeGraphDeps {
  const env = { UPLOADS: uploads };
  const ledger = drizzleLedger(db, 1, 1);
  const { locate } = ledger.index;
  ledger.index.locate = (hashes) => {
    if (hashes.length > 0) sent.located.push(hashes.length);
    return locate(hashes);
  };
  return {
    cacheEnv: undefined, tenantId: 1, projectId: 1,
    store: drizzleKnowledgeStore(db, 1, 1),
    extracted: r2ExtractedCache(env, 1, 1, ledger),
    analysis: r2AnalysisSnapshots(env, 1, 1),
    repo: { linked: async () => null },
    version: async () => 'v1',
  };
}

const roots = (n: number): string[] => Array.from({ length: n }, (_, i) => `r${i + 1}`);

async function costOf(run: () => Promise<unknown>) {
  __clearL1CacheForTests();
  reset();
  await run();
  return { ...sent };
}

describe('listKnowledgeFactsOfRoots', () => {
  it('regression: 10, 100 and 1 000 roots take a query per ROOTS_PER_QUERY roots, never one per root', async () => {
    const costs = [];
    for (const n of [10, 100, 1_000]) {
      await truncate();
      await seed(n);
      costs.push(await costOf(async () => expect((await listKnowledgeFactsOfRoots(deps(), roots(n))).size).toBe(n)));
    }
    // The scopes, the row counts and the facts once each; then per batch its source rows and its body index.
    expect(costs.map((c) => c.queries)).toEqual([10, 100, 1_000].map((n) => 3 + 2 * Math.ceil(n / ROOTS_PER_QUERY)));
    // Per root its scope, its row count, its two source rows and its fact; plus the one shared fact.
    expect(costs.map((c) => c.rows)).toEqual([10, 100, 1_000].map((n) => 5 * n + 1));
  });

  it('regression: no query answers more than ROWS_PER_QUERY rows, however many files the roots hold', async () => {
    await seed(60, 198); // 60 roots of 200 files: 12 000 source rows, one batch by the number of roots alone
    const cost = await costOf(async () => expect((await listKnowledgeFactsOfRoots(deps(), roots(60))).get('r60')!.map((f) => f.key)).toEqual(['claim:0', 'claim:60']));
    expect(cost.peak).toBe(ROWS_PER_QUERY);
    expect(Math.max(...cost.located)).toBeLessThanOrEqual(ROWS_PER_QUERY);
    expect(cost.queries).toBe(3 + 2 * 3);
  });

  it('regression: one missing body looks up one hash, not those of every root in the batch', async () => {
    await seed(20);
    const uploads = bucket();
    await listKnowledgeFactsOfRoots(deps(uploads), roots(20)); // writes every root's bundle
    await pg.exec(`INSERT INTO knowledge_sources (tenant_id, project_id, root_id, source_id, path, hash) VALUES (1, 1, 'r7', 'docs/8.md', 'docs/8.md', 'h-7-docs/8.md')`);
    let facts = new Map<string, Array<{ key: string }>>();
    const cost = await costOf(async () => { facts = await listKnowledgeFactsOfRoots(deps(uploads), roots(20)); });
    expect(cost.located).toEqual([1]);
    expect(facts.get('r7')!.map((f) => f.key)).toEqual(['claim:0', 'claim:7', 'claim:8']);
  });

  it('answers what one read per root answers, in the same order, across batches, and an unknown root is absent', async () => {
    const n = ROOTS_PER_QUERY + 30;
    await seed(n);
    const together = await listKnowledgeFactsOfRoots(deps(), [...roots(n), 'nope', 'r1']);
    __clearL1CacheForTests();
    const single = deps();
    for (const id of roots(n)) expect(together.get(id)).toEqual(await listKnowledgeFacts(single, id));
    // By content as well, so a fault both reads share cannot hide.
    for (const [i, id] of roots(n).entries()) expect(together.get(id)!.map((f) => f.content)).toEqual(['fact 0', `fact ${i + 1}`]);
    expect([...together.keys()].sort()).toEqual(roots(n).sort());
  });

  it('regression: the same root ids of another tenant or project add, hide and change nothing', async () => {
    await seed(12);
    const alone = await listKnowledgeFactsOfRoots(deps(), roots(12));
    __clearL1CacheForTests();
    await seedForeign(12);
    const beside = await listKnowledgeFactsOfRoots(deps(), roots(12));
    expect(beside).toEqual(alone);
    expect(beside.get('r3')!.map((f) => f.content)).toEqual(['fact 0', 'fact 3']);
    expect(await drizzleLedger(db, 1, 1).sources.counts(roots(12))).toEqual(new Map(roots(12).map((id) => [id, 2])));
  });

  it('shares its cache entries with the single read, both ways', async () => {
    await seed(3);
    const d = deps();
    await listKnowledgeFactsOfRoots(d, ['r1', 'r2']);
    reset();
    await listKnowledgeFactsOfRoots(d, ['r1', 'r2']);
    expect(sent.queries).toBe(0);
    await listKnowledgeFacts(d, 'r1');
    // Only its scope: the facts were kept by the read of many.
    expect(sent.queries).toBe(1);
  });
});

describe('rootBatches', () => {
  it('cuts by rows and by roots, keeps the order, and reads a root over the bound alone', () => {
    const sizes = new Map([['a', 3_000], ['b', 2_000], ['c', 1], ['big', ROWS_PER_QUERY + 1], ['d', 1]]);
    expect(rootBatches(['a', 'b', 'c', 'big', 'd', 'empty'], sizes)).toEqual([['a', 'b'], ['c'], ['big'], ['d', 'empty']]);
    expect(rootBatches(roots(ROOTS_PER_QUERY * 2 + 1), new Map()).map((b) => b.length)).toEqual([ROOTS_PER_QUERY, ROOTS_PER_QUERY, 1]);
    expect(rootBatches([], sizes)).toEqual([]);
  });
});
