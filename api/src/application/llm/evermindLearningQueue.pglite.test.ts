/**
 * The Evermind learning review queue against REAL Postgres (PGlite) running migrations 1240 + 1420
 * as written (MEM-07 / MEM-08 review findings):
 *   - a producer's candidate is ONE per key: a concurrent second insert hits the partial unique
 *     index, is answered `duplicate` and leaves no orphan run;
 *   - before 1420 a candidate insert with ON CONFLICT DO NOTHING still works (no index to conflict on);
 *   - producer runs do not count in the text-learn extraction key result;
 *   - the 90-day run sweep keeps producer runs (the replay tombstone) and still ages text learns out;
 *   - a transferred producer learning carries its retention, a text learn none.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { evermindLearningCandidates } from '../../infrastructure/database/schema/delivery';

const h = vi.hoisted(() => ({
  published: new Set<string>(),
  writes: [] as Array<Record<string, unknown>>,
}));
vi.mock('./projectEvermind', () => ({ getProjectEvermindHead: async () => ({ version: 4 }) }));
vi.mock('../knowledge/knowledgeStore', () => ({
  drizzleKnowledgeStore: () => ({ factAuthor: async (key: string) => (h.published.has(key) ? null : undefined) }),
}));
vi.mock('../knowledge/writeProjectFact', () => ({
  writeProjectFactResult: async (_ctx: unknown, fact: Record<string, unknown>) => {
    h.writes.push(fact);
    return { factsWritten: 1, relationsWritten: 0, staleMarked: 0 };
  },
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { learningQueueFor, queueLearningCandidate } from './evermindLearningQueue';
import { learningPipelineReport, recordLearningRun, reviewLearningCandidate, transferLearningCandidate } from './evermindLearningPipeline';
import { SWEPT_TABLES } from '../maintenance/sweptTables';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const migration = (file: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../migrations/${file}`, import.meta.url).href), 'utf8');
const REFERENCED = 'CREATE TABLE tenants (id serial PRIMARY KEY); CREATE TABLE projects (id serial PRIMARY KEY);'
  + ' INSERT INTO tenants DEFAULT VALUES; INSERT INTO projects DEFAULT VALUES;';
const env = {} as never;
const T = 1;
const P = 1;

async function database(migrations: string[]): Promise<{ pg: PGlite; db: Db }> {
  const pg = new PGlite();
  await pg.exec(REFERENCED);
  for (const file of migrations) await pg.exec(migration(file));
  return { pg, db: drizzle(pg) as unknown as Db };
}

let pg: PGlite;
let db: Db;
beforeAll(async () => { ({ pg, db } = await database(['1240_evermind_learning_pipeline.sql', '1420_evermind_learning_producer.sql'])); });
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  await pg.exec('DELETE FROM evermind_learning_candidates; DELETE FROM evermind_learning_runs;');
  h.published.clear();
  h.writes.length = 0;
});

const count = async (sql: string): Promise<number> => Number(((await pg.query<{ n: number }>(sql)).rows[0]!).n);

describe('queueLearningCandidate', () => {
  it('regression: a second insert under the same producer key is a duplicate and leaves no orphan run', async () => {
    const first = await queueLearningCandidate(env, db, T, P, 'incident', { statement: 'lesson', factKey: 'incident-learning:a' });
    const second = await queueLearningCandidate(env, db, T, P, 'incident', { statement: 'lesson again', factKey: 'incident-learning:a' });
    expect(first).toEqual({ candidateId: expect.any(Number), duplicate: false });
    expect(second).toEqual({ candidateId: null, duplicate: true });
    expect(await count('SELECT count(*)::int AS n FROM evermind_learning_candidates')).toBe(1);
    expect(await count("SELECT count(*)::int AS n FROM evermind_learning_runs WHERE producer = 'incident' AND head_version = 4")).toBe(1);
  });

  it('a text learn’s repeated slug key is untouched by the producer index', async () => {
    await pg.exec(`INSERT INTO evermind_learning_runs (tenant_id, project_id) VALUES (${T}, ${P}), (${T}, ${P});
      INSERT INTO evermind_learning_candidates (tenant_id, project_id, run_id, statement, fact_key)
        SELECT ${T}, ${P}, id, 'same', 'learn-1a2b3c4d' FROM evermind_learning_runs;`);
    expect(await count("SELECT count(*)::int AS n FROM evermind_learning_candidates WHERE fact_key = 'learn-1a2b3c4d'")).toBe(2);
  });

  it('regression: before 1420 a candidate insert with ON CONFLICT DO NOTHING still works', async () => {
    const before = await database(['1240_evermind_learning_pipeline.sql']);
    await before.pg.exec(`INSERT INTO evermind_learning_runs (tenant_id, project_id) VALUES (${T}, ${P});`);
    for (let i = 0; i < 2; i += 1) {
      const rows = await before.db.insert(evermindLearningCandidates)
        .values({ tenantId: T, projectId: P, runId: 1, statement: 's', factKey: 'incident-learning:a' })
        .onConflictDoNothing().returning({ id: evermindLearningCandidates.id });
      expect(rows).toHaveLength(1);
    }
    await before.pg.close();
  });
});

describe('learningQueueFor — the replay check', () => {
  it('regression: finds a REJECTED candidate, and a published fact whose candidate is gone', async () => {
    const queue = learningQueueFor(env, db, T, P, 'incident');
    const queued = await queue.enqueue({ statement: 'lesson', factKey: 'incident-learning:r' });
    await reviewLearningCandidate(db, T, P, queued.candidateId!, 'rejected', 'manager-1');
    expect(await queue.find('incident-learning:r')).toEqual({ id: queued.candidateId, status: 'rejected' });

    h.published.add('incident-learning:gone');
    expect(await queue.find('incident-learning:gone')).toEqual({ id: null, status: 'published' });
    expect(await queue.find('incident-learning:never')).toBeNull();
  });
});

describe('learningPipelineReport', () => {
  it('regression: producer runs are not text-learn extractions; their candidates are still pending review', async () => {
    await recordLearningRun(env, db, T, P, 'Decision: the billing worker retries with exponential backoff.');
    await queueLearningCandidate(env, db, T, P, 'incident', { statement: 'incident lesson', factKey: 'incident-learning:a' });
    await queueLearningCandidate(env, db, T, P, 'execution-failure', { statement: 'failure lesson', factKey: 'execution-failure:81' });
    const report = await learningPipelineReport(db, T, P);
    expect(report.metrics.runs).toBe(1);
    expect(report.pending.map((c) => c.factKey).sort()).toEqual(expect.arrayContaining(['execution-failure:81', 'incident-learning:a']));
  });
});

describe('the 90-day run sweep', () => {
  it('regression: keeps producer runs as replay tombstones — a rejected one too — and still ages text learns out', async () => {
    await pg.exec(`
      INSERT INTO evermind_learning_runs (id, tenant_id, project_id, produced, producer, created_at) VALUES
        (101, ${T}, ${P}, true, 'incident', now() - interval '400 days'),
        (102, ${T}, ${P}, false, 'text-learn', now() - interval '400 days'),
        (103, ${T}, ${P}, true, 'text-learn', now() - interval '400 days');
      INSERT INTO evermind_learning_candidates (tenant_id, project_id, run_id, statement, fact_key, status) VALUES
        (${T}, ${P}, 101, 'lesson', 'incident-learning:old', 'rejected'),
        (${T}, ${P}, 103, 'learned', 'learn-00000001', 'approved');`);
    const sweep = SWEPT_TABLES.find((t) => t.relation === 'evermind_learning_runs')!;
    await sweep.purge(db, new Date(Date.now() - 90 * 86_400_000));
    const left = (await pg.query<{ id: number }>('SELECT id FROM evermind_learning_runs ORDER BY id')).rows.map((r) => r.id);
    expect(left).toEqual([101]);
  });
});

describe('transferLearningCandidate', () => {
  it('regression: a producer learning is published with its retention; a text learn without one', async () => {
    const queued = await queueLearningCandidate(env, db, T, P, 'execution-failure', { statement: 'failure lesson', factKey: 'execution-failure:81' });
    await reviewLearningCandidate(db, T, P, queued.candidateId!, 'approved', 'manager-1');
    expect(await transferLearningCandidate(env, db, T, P, queued.candidateId!, {})).toEqual({ ok: true, id: queued.candidateId });
    const expiresAt = h.writes[0]!.expiresAt as Date;
    expect(Math.round((expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(365);

    await pg.exec(`INSERT INTO evermind_learning_runs (id, tenant_id, project_id) VALUES (200, ${T}, ${P});
      INSERT INTO evermind_learning_candidates (id, tenant_id, project_id, run_id, statement, fact_key, status) VALUES (900, ${T}, ${P}, 200, 'x', 'auth-flow', 'approved');`);
    await transferLearningCandidate(env, db, T, P, 900, {});
    expect(h.writes[1]).not.toHaveProperty('expiresAt');
  });
});
