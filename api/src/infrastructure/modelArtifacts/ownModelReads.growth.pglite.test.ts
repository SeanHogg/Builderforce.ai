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
import { TENANT_ROUTING_LIMIT, loadTenantRoutingRows } from '../../application/modelArtifacts/tenantRoutingCatalog';
import { ArtifactDbRepository } from './artifactDbRepository';
import { ModelEvalDbRepository } from './modelEvalDbRepository';
import { TenantRoutingCandidateDbReader } from './tenantRoutingBinding';
import { UploadSessionDbRepository } from './uploadSessionDbRepository';
import { ownModelDatabase, type RecordedQuery } from './ownModelDatabase.testUtil';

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
beforeEach(() => __clearL1CacheForTests());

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
    const models = (n: number) => `INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id, updated_at)
      SELECT 7, 'm' || g, 'm' || g, '{"roles":["code"]}', ${uuid('g')}, now() - g * interval '1 minute' FROM generate_series(1, ${n}) g`;
    const ports = { cache: CACHE, candidates: new TenantRoutingCandidateDbReader(db), evals: new ModelEvalDbRepository(db) };
    let slugs: string[] = [];
    const costs = await grown((n) => [artifacts(n), evals(n, n), models(n)], async () => {
      slugs = (await loadTenantRoutingRows(ports, 7)).map((row) => row.slug);
    });
    expect(costs.map((c) => c.queries)).toEqual([2, 2, 2]);
    expect(slugs).toEqual(Array.from({ length: TENANT_ROUTING_LIMIT }, (_, i) => `m${i + 1}`));
    // At most 1 000 recent models and their artifacts, then per candidate its newest eval and the format.
    expectBounded(costs, 2 * 1_000 + 2 * TENANT_ROUTING_LIMIT, 'idx_tenant_models_artifact_updated', 'idx_model_evals_latest');
  });

  it('a model with no roles, or whose artifact has no dataset, takes no place in the routing limit', async () => {
    await seed(artifacts(3), `UPDATE model_artifacts SET source_dataset_id = NULL WHERE r2_prefix = 'models/7/2'`,
      `INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id) VALUES
        (7, 'a', 'no-roles', '{}', ${uuid('1')}), (7, 'b', 'no-dataset', '{"roles":["code"]}', ${uuid('2')}), (7, 'c', 'routes', '{"roles":["code"]}', ${uuid('3')})`,
      `INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id) VALUES (7, 'd', 'string-params', to_jsonb('{"roles":["code"]}'::text), ${uuid('3')})`);
    expect((await new TenantRoutingCandidateDbReader(db).candidatesFor(7, 10)).map((c) => c.slug).sort()).toEqual(['routes', 'string-params']);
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
