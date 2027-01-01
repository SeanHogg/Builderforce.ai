/**
 * The verdict query against REAL Postgres (PGlite): a page of verdicts (`latestForMany`) never
 * carries the per-row samples, the two-sample read (`latestFor`) does, and both answer the newest
 * promotable eval.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import { evalPairKey } from '../../application/modelArtifacts/modelEvalRepository';
import { ModelEvalDbRepository } from './modelEvalDbRepository';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const ARTIFACT = '00000000-0000-4000-8000-000000000001';
let pg: PGlite;
let repo: ModelEvalDbRepository;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE TABLE model_artifacts (id uuid PRIMARY KEY, format varchar(24) NOT NULL, manifest jsonb DEFAULT '{}');
    CREATE TABLE model_evals (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL, artifact_id uuid NOT NULL, dataset_id text,
      suite varchar(24) NOT NULL DEFAULT 'held-out', engine varchar(24) NOT NULL, source varchar(8), scored boolean NOT NULL,
      rows integer NOT NULL, metrics jsonb NOT NULL, artifact_digest text NOT NULL, transcript_digest text, trace_id varchar(32),
      record jsonb, created_at timestamp NOT NULL DEFAULT now());
    INSERT INTO model_artifacts VALUES ('${ARTIFACT}', 'gguf');
    INSERT INTO model_evals (tenant_id, artifact_id, dataset_id, engine, source, scored, rows, metrics, artifact_digest, created_at) VALUES
      (7, '${ARTIFACT}', 'ds', 'bfi', 'client', true, 2, '{"rougeL":0.1,"rowScores":[0.1,0.1]}', 'old', now() - interval '1 hour'),
      (7, '${ARTIFACT}', 'ds', 'bfi', 'client', true, 2, '{"rougeL":0.9,"rowScores":[0.8,1]}', 'new', now());`);
  repo = new ModelEvalDbRepository(drizzle(pg) as unknown as Db);
});
afterAll(() => pg.close());

it('regression: a page of verdicts leaves the row samples in the database; the two-sample read has them', async () => {
  const pair = { artifactId: ARTIFACT, datasetId: 'ds' };
  const many = (await repo.latestForMany(7, [pair])).get(evalPairKey(pair));
  expect(many).toMatchObject({ artifactDigest: 'new', scored: true });
  expect(many!.metrics).toEqual({ rougeL: 0.9 });
  const one = await repo.latestFor(7, ARTIFACT, 'ds');
  expect(one).toMatchObject({ artifactDigest: 'new', metrics: { rougeL: 0.9, rowScores: [0.8, 1] } });
  expect(await repo.latestFor(8, ARTIFACT, 'ds')).toBeNull();
});

it('round-trips a full EvaluationRecord on the single-eval read; the verdict page reads summaries only', async () => {
  const record = {
    version: 1,
    artifactId: ARTIFACT,
    artifactDigest: 'a'.repeat(64),
    template: 'chatml-v1',
    dataset: { id: 'ds-record', digest: 'd'.repeat(64), split: 'eval', seed: 'seed-1', evalRatio: 0.3, rows: 2 },
    engine: 'bfi',
    backend: 'cpu',
    engineVersion: 'bfi-2026.12',
    evaluatorVersion: 'eval-1.4.0',
    hardware: { backend: 'cpu' },
    arms: { candidate: { rows: 2, passes: 1, rougeL: 0.5, ttftMsP50: 40, ttftMsP95: 90, decodeTokensPerSec: 31, memoryBytes: 4096, loadMs: 120 } },
    counts: { functionalPasses: 1, lostPasses: 0, failures: 0 },
    decision: 'no-control',
    createdAt: '2026-12-23T00:00:00.000Z',
  } as const;
  const inserted = await repo.insert({
    tenantId: 7, artifactId: ARTIFACT, datasetId: 'ds-record', suite: 'held-out', engine: 'bfi', source: 'client',
    scored: true, rows: 2, metrics: { rougeL: 0.5 }, artifactDigest: 'a'.repeat(64), transcriptDigest: 't'.repeat(64), traceId: null,
    record,
  });
  expect(inserted.record).toEqual(record);
  const pair = { artifactId: ARTIFACT, datasetId: 'ds-record' };
  // The single-eval read keeps the detail; the page never selects it.
  expect((await repo.latestFor(7, ARTIFACT, 'ds-record'))?.record).toEqual(record);
  const verdict = (await repo.latestForMany(7, [pair])).get(evalPairKey(pair));
  expect(verdict).toMatchObject({ artifactDigest: 'a'.repeat(64), scored: true });
  expect(verdict).not.toHaveProperty('record');
  expect(verdict!.metrics).toEqual({ rougeL: 0.5 });
  // A legacy row (the beforeAll seed) has no record.
  expect((await repo.latestFor(7, ARTIFACT, 'ds'))?.record).toBeNull();
});

it('keeps an adapter veto across a later ordinary eval and a different dataset in both query shapes', async () => {
  const adapter = '00000000-0000-4000-8000-000000000002';
  await pg.exec(`
    INSERT INTO model_artifacts VALUES ('${adapter}', 'lora-adapter');
    INSERT INTO model_evals (tenant_id, artifact_id, dataset_id, engine, source, scored, rows, metrics, artifact_digest) VALUES
      (7, '${adapter}', 'ds', 'torch-notebook', 'client', true, 2, '{"optimizationVerdict":"tradeoff"}', 'digest'),
      (7, '${adapter}', 'other', 'torch-notebook', 'client', true, 2, '{"rougeL":1}', 'digest');`);
  expect(await repo.hasOptimizationVeto(7, adapter)).toBe(true);
  expect(await repo.hasOptimizationVeto(8, adapter)).toBe(false);
  expect(await repo.latestFor(7, adapter, 'other')).toBeNull();
  expect((await repo.latestForMany(7, [{ artifactId: adapter, datasetId: 'other' }])).size).toBe(0);
});

it('excludes ordinary scores for a pending comparison until the candidate clears review', async () => {
  const adapter = '00000000-0000-4000-8000-000000000003';
  const pair = { artifactId: adapter, datasetId: 'ds' };
  await pg.exec(`
    INSERT INTO model_artifacts VALUES ('${adapter}', 'lora-adapter', '{"optimization":true}');
    INSERT INTO model_evals (tenant_id, artifact_id, dataset_id, engine, source, scored, rows, metrics, artifact_digest) VALUES
      (7, '${adapter}', 'ds', 'torch-notebook', 'client', true, 40, '{"rougeL":1}', 'digest');`);
  expect(await repo.latestFor(7, adapter, 'ds')).toBeNull();
  expect((await repo.latestForMany(7, [pair])).size).toBe(0);
  await pg.exec(`UPDATE model_evals SET metrics = '{"optimizationVerdict":"review","rougeL":1}' WHERE artifact_id = '${adapter}'`);
  expect((await repo.latestForMany(7, [pair])).get(evalPairKey(pair))?.metrics.optimizationVerdict).toBe('review');
});
