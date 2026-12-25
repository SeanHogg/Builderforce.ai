/**
 * How the cost of READING artifacts, evals and routing candidates grows with a tenant's rows, at 100,
 * 1 000 and 10 000: the queries each read sends, and the rows Postgres reads to answer them
 * (`EXPLAIN ANALYZE` of the statement the repository really sent). A read whose answer is bounded must
 * read no more rows at 10 000 than at 1 000, and must be served by its index.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../database/connection';
import { __clearL1CacheForTests } from '../cache/readThroughCache';
import { listArtifacts } from '../../application/modelArtifacts/artifactReads';
import { TENANT_ROUTING_LIMIT, TENANT_ROUTING_MAX_PAGES, loadTenantRoutingRows } from '../../application/modelArtifacts/tenantRoutingCatalog';
import { ArtifactDbRepository } from './artifactDbRepository';
import { ModelEvalDbRepository } from './modelEvalDbRepository';
import { TenantRoutingCandidateDbReader } from './tenantRoutingBinding';
import { UploadSessionDbRepository } from './uploadSessionDbRepository';
import { ownModelDatabase, type RecordedQuery } from './ownModelDatabase.testUtil';

const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('../../application/observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/observability/caughtErrorReporter')>()),
  reportCaughtError: (_err: unknown, details: unknown) => void reported.push(details),
}));

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

const COUNTS = [100, 1_000, 10_000] as const;
const PAGE = 200;
const CACHE = {} as Env;
const HOUR = 60 * 60 * 1000;

let pg: PGlite;
let db: Db;
let queries: RecordedQuery[];
beforeAll(async () => { ({ pg, db, queries } = await ownModelDatabase()); });
afterAll(() => pg.close());
beforeEach(() => {
  __clearL1CacheForTests();
  reported.length = 0;
});

/** The uuid of row `n` (SQL). */
const uuid = (n: string) => `('00000000-0000-4000-8000-' || lpad((${n})::text, 12, '0'))::uuid`;

async function seed(...statements: string[]) {
  await pg.exec('TRUNCATE model_artifact_uploads, tenant_models, model_evals, model_artifacts, ide_datasets CASCADE');
  for (const sql of statements) await pg.exec(sql);
  await pg.exec('ANALYZE');
}
/** `n` artifacts of tenant 7, one minute apart, each on the dataset `ds` and with a manifest of 8 files (rows of a real width). */
const artifacts = (n: number) => `
  INSERT INTO ide_datasets (id) VALUES ('ds');
  INSERT INTO model_artifacts (id, tenant_id, format, r2_prefix, manifest, source_dataset_id, created_at)
  SELECT ${uuid('g')}, 7, 'gguf', 'models/7/' || g,
         (SELECT jsonb_build_object('files', jsonb_agg(jsonb_build_object('path', 'model-' || f || '.safetensors', 'sha256', md5(g || '.' || f) || md5(f || '.' || g), 'bytes', g * f))) FROM generate_series(1, 8) f), 'ds', now() - g * interval '1 minute' FROM generate_series(1, ${n}) g`;
/** `n` scored evals shared evenly by the newest `over` artifacts, each with 20 row samples. */
const evals = (n: number, over: number) => `
  INSERT INTO model_evals (tenant_id, artifact_id, dataset_id, engine, source, scored, rows, metrics, artifact_digest, created_at)
  SELECT 7, ${uuid(`1 + g % ${over}`)}, 'ds', 'bfi', 'client', true, 20, '{"rougeL":0.5,"rowScores":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]}', 'e' || g, now() - g * interval '1 second'
    FROM generate_series(1, ${n}) g`;
/** `n` role-opted models, model `g` serving artifact `g`; `age` (SQL over `g`) says how long ago it was updated. */
const opted = (n: number, age = `g * interval '1 minute'`) => `
  INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id, updated_at)
  SELECT 7, 'm' || g, 'm' || g, '{"roles":["code"]}', ${uuid('g')}, now() - ${age} FROM generate_series(1, ${n}) g`;

/** The slugs tenant 7's routing load answers. */
const routed = async () => (await loadTenantRoutingRows({ cache: CACHE, candidates: new TenantRoutingCandidateDbReader(db), evals: new ModelEvalDbRepository(db) }, 7)).map((row) => row.slug);

interface PlanNode {
  'Node Type': string; 'Index Name'?: string; 'Actual Rows': number; 'Actual Loops': number;
  'Rows Removed by Filter'?: number; Plans?: PlanNode[];
}
const nodesOf = (plan: PlanNode): PlanNode[] => [plan, ...(plan.Plans ?? []).flatMap(nodesOf)];

/** Rows read from tables, and the indexes used, by every statement `run` sends. */
async function costOf(run: () => Promise<unknown>) {
  queries.length = 0;
  await run();
  const sent = [...queries];
  let rowsRead = 0;
  const indexes = new Set<string>();
  for (const { text, params } of sent) {
    const { rows } = await pg.query<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(`EXPLAIN (ANALYZE, FORMAT JSON) ${text}`, params);
    for (const node of nodesOf(rows[0]!['QUERY PLAN'][0].Plan)) {
      if (node['Index Name']) indexes.add(node['Index Name']);
      if (/^(Seq|Index|Index Only|Bitmap Heap) Scan$/.test(node['Node Type'])) rowsRead += (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) * node['Actual Loops'];
    }
  }
  return { queries: sent.length, rowsRead, indexes };
}
type Cost = Awaited<ReturnType<typeof costOf>>;

/** The cost of `run` at each of {@link COUNTS}, `prepare` seeding that many rows. */
async function grown(prepare: (n: number) => string[], run: () => Promise<unknown>): Promise<[Cost, Cost, Cost]> {
  const costs: Cost[] = [];
  for (const n of COUNTS) {
    await seed(...prepare(n));
    __clearL1CacheForTests();
    costs.push(await costOf(run));
  }
  return costs as [Cost, Cost, Cost];
}

/** Ten times the rows, the same work: the same queries, and no more rows read. */
function expectBounded([, thousand, tenThousand]: [Cost, Cost, Cost], most: number, ...indexes: string[]) {
  expect(tenThousand.queries).toBe(thousand.queries);
  expect(tenThousand.rowsRead / thousand.rowsRead).toBeLessThanOrEqual(1.1);
  expect(tenThousand.rowsRead).toBeLessThanOrEqual(most);
  for (const index of indexes) expect([...tenThousand.indexes]).toContain(index);
}

describe('reads of a tenant with 100, 1 000 and 10 000 rows', () => {
  it('the artifact list: two queries, one page of rows, whatever the tenant holds', async () => {
    let listed = 0;
    const costs = await grown((n) => [artifacts(n), evals(n, Math.min(n, PAGE))], async () => {
      listed = (await listArtifacts(CACHE, new ArtifactDbRepository(db), 7, new ModelEvalDbRepository(db))).length;
    });
    expect(costs.map((c) => c.queries)).toEqual([2, 2, 2]);
    expect(listed).toBe(PAGE);
    // The page, then for each of its artifacts the newest eval and the artifact's format.
    expectBounded(costs, 3 * PAGE, 'idx_model_artifacts_tenant_created', 'idx_model_evals_latest');
  });

  it('regression: the newest eval of one pair is one index probe, however many evals the artifact has', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const costs = await grown((n) => [artifacts(1), evals(n, 1)], async () => {
      expect(await new ModelEvalDbRepository(db).latestFor(7, id, 'ds')).toMatchObject({ artifactDigest: 'e1', metrics: { rougeL: 0.5 } });
    });
    expectBounded(costs, 2, 'idx_model_evals_latest');
  });

  it('regression: a page of verdicts reads one eval per pair, and answers only the pairs asked', async () => {
    const pairs = Array.from({ length: PAGE }, (_, i) => ({ artifactId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, datasetId: 'ds' }));
    let answered = 0;
    const costs = await grown((n) => [artifacts(n), evals(n, Math.min(n, PAGE))], async () => {
      // Each pair asked twice, as two models serving one artifact do.
      answered = (await new ModelEvalDbRepository(db).latestForMany(7, [...pairs, ...pairs])).size;
    });
    expect(answered).toBe(PAGE);
    expect(costs.map((c) => c.queries)).toEqual([1, 1, 1]);
    expectBounded(costs, 2 * PAGE, 'idx_model_evals_latest');
  });

  it('regression: the routing catalog reads and answers at most TENANT_ROUTING_LIMIT models, the last updated first', async () => {
    let slugs: string[] = [];
    const costs = await grown((n) => [artifacts(n), evals(n, n), opted(n)], async () => { slugs = await routed(); });
    expect(costs.map((c) => c.queries)).toEqual([2, 2, 2]);
    expect(slugs).toEqual(Array.from({ length: TENANT_ROUTING_LIMIT }, (_, i) => `m${i + 1}`));
    // A model and its artifact (one more than the limit, to know it was cut), then per candidate its newest eval and the format.
    expectBounded(costs, 2 * (TENANT_ROUTING_LIMIT + 1) + 2 * TENANT_ROUTING_LIMIT, 'idx_tenant_models_routable', 'idx_model_evals_latest');
    // Each load past the limit says so once, with the tenant and the counts: here at 1 000 and at 10 000.
    const cut = { source: 'modelArtifacts/tenantRoutingCatalog.ts', operation: 'routingLimit', context: { tenantId: 7, pages: 1, kept: TENANT_ROUTING_LIMIT }, level: 'warning' };
    expect(reported).toEqual([cut, cut]);
  });

  it.each([
    ['unpromoted (their newest eval is not scored)', `UPDATE model_evals SET scored = false WHERE artifact_id <> ${uuid('251')}`],
    ['without a dataset', `UPDATE model_artifacts SET source_dataset_id = NULL WHERE id <> ${uuid('251')}`],
  ])('regression: 250 newer models %s take no place from an older promoted one', async (_why, spoil) => {
    await seed(artifacts(251), evals(251, 251), opted(251), spoil);
    expect(await routed()).toEqual(['m251']);
    expect(reported).toEqual([]);
  });

  it('regression: a tenant whose models are all unpromoted costs a bounded number of pages, and the cut is reported', async () => {
    const costs = await grown((n) => [artifacts(n), evals(n, n), opted(n), 'UPDATE model_evals SET scored = false'], async () => {
      expect(await routed()).toEqual([]);
    });
    // Per page the models and their artifacts, then the evals.
    expect(costs.map((c) => c.queries)).toEqual([2, 2 * TENANT_ROUTING_MAX_PAGES, 2 * TENANT_ROUTING_MAX_PAGES]);
    // Each page reads its models, one more, and the one the last page ended at; then per model its eval and the format.
    expectBounded(costs, TENANT_ROUTING_MAX_PAGES * (2 * (TENANT_ROUTING_LIMIT + 1) + 1 + 2 * TENANT_ROUTING_LIMIT), 'idx_tenant_models_routable', 'idx_model_evals_latest');
    // Not at 1 000: there, every model was judged.
    expect(reported).toEqual([{ source: 'modelArtifacts/tenantRoutingCatalog.ts', operation: 'routingLimit', context: { tenantId: 7, pages: TENANT_ROUTING_MAX_PAGES, kept: 0 }, level: 'warning' }]);
  });

  it('regression: pages neither skip nor repeat a model, also when many were updated at one time, and one whose artifact is not the tenant\'s ends no page early', async () => {
    // m1 is the newest; m2..m6 share one time, with microseconds; m7 is the oldest. m1 names another tenant's artifact.
    await seed(artifacts(7), opted(7, `(CASE WHEN g = 1 THEN interval '0' WHEN g = 7 THEN interval '2 hours' ELSE interval '1 hour 1 microsecond' END)`),
      `UPDATE model_artifacts SET tenant_id = 8 WHERE id = ${uuid('1')}`);
    const reader = new TenantRoutingCandidateDbReader(db);
    const slugs: string[] = [];
    let page = await reader.candidatesFor(7, 2);
    let pages = 1;
    for (; page.next && pages < 10; pages++) {
      slugs.push(...page.candidates.map((c) => c.slug));
      page = await reader.candidatesFor(7, 2, page.next);
    }
    slugs.push(...page.candidates.map((c) => c.slug));
    expect(pages).toBe(4);
    expect(slugs.at(-1)).toBe('m7');
    expect([...slugs].sort()).toEqual(['m2', 'm3', 'm4', 'm5', 'm6', 'm7']);
  });

  it('regression: a role-opted model updated before 10 000 others still routes, and reading it costs no row of theirs', async () => {
    await seed(artifacts(10_001), evals(10_001, 10_001),
      `INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id, updated_at)
       SELECT 7, 'm' || g, 'm' || g, CASE WHEN g = 10001 THEN '{"roles":["code"]}'::jsonb ELSE '{"temperature":1}'::jsonb END, ${uuid('g')}, now() - g * interval '1 minute' FROM generate_series(1, 10001) g`);
    const cost = await costOf(async () => { expect(await routed()).toEqual(['m10001']); });
    expect(cost.rowsRead).toBe(4);
    expect(reported).toEqual([]);
  });

  it('regression: during a rolling deploy the previous release\'s verdict query is served by the new index', async () => {
    await seed(artifacts(1_000), evals(10_000, 1_000));
    const { rows } = await pg.query<{ 'QUERY PLAN': string }>(`EXPLAIN SELECT DISTINCT ON (e.artifact_id, e.dataset_id) e.* FROM model_evals e
      JOIN model_artifacts a ON a.id = e.artifact_id WHERE e.tenant_id = 7 AND e.artifact_id IN (${uuid('5')}) AND e.dataset_id IN ('ds')
      ORDER BY e.artifact_id, e.dataset_id, e.created_at DESC`);
    expect(rows.map((r) => r['QUERY PLAN']).join('\n')).toContain('idx_model_evals_latest');
    // The cascade from model_artifacts asks by artifact alone: the new index's first column.
    const cascade = await pg.query<{ 'QUERY PLAN': string }>(`EXPLAIN DELETE FROM model_evals WHERE artifact_id = ${uuid('5')}`);
    expect(cascade.rows.map((r) => r['QUERY PLAN']).join('\n')).toContain('idx_model_evals_latest');
  });

  it('the candidates are the role-opted models, whichever way their params were stored', async () => {
    await seed(artifacts(3),
      `INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id) VALUES
        (7, 'a', 'no-roles', '{}', ${uuid('1')}), (7, 'b', 'no-artifact', '{"roles":["code"]}', NULL), (7, 'c', 'routes', '{"roles":["code"]}', ${uuid('3')})`,
      `INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id) VALUES (7, 'd', 'string-params', to_jsonb('{"roles":["code"]}'::text), ${uuid('3')})`);
    expect((await new TenantRoutingCandidateDbReader(db).candidatesFor(7, 10)).candidates.map((c) => c.slug).sort()).toEqual(['routes', 'string-params']);
  });

  it('regression: the stale sweep reads no session opened since the cutoff, however many are open', async () => {
    const sessions = (n: number) => `INSERT INTO model_artifact_uploads (tenant_id, artifact_id, format, files, created_at)
      SELECT 7, ${uuid('g')}, 'gguf', '[]', now() - (CASE WHEN g <= 5 THEN interval '3 days' ELSE interval '1 minute' END) FROM generate_series(1, ${n}) g`;
    const cutoffs = { idleBefore: new Date(Date.now() - 24 * HOUR), claimStaleBefore: new Date(Date.now() - HOUR) };
    const costs = await grown((n) => [sessions(n)], async () => {
      expect(await new UploadSessionDbRepository(db).listStale(7, cutoffs, 10)).toHaveLength(5);
    });
    expectBounded(costs, 5, 'idx_model_artifact_uploads_tenant_created');
  });
});
