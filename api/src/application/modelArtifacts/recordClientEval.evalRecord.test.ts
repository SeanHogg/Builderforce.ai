/**
 * The optional full `EvaluationRecord` on `POST /api/models/artifacts/:id/evals` (own-model.md §4):
 * validated against the shared contract, bound to the artifact and dataset the summary already
 * names, stored verbatim on the eval row, and absent on a legacy summary-only post.
 */
import { describe, expect, it } from 'vitest';
import type { EvaluationRecord } from '@builderforce/model-artifact';
import { recordClientEval, type RecordClientEvalDeps, type RecordClientEvalInput } from './recordClientEval';
import { artifactDigest } from './evalFixtures.testUtil';
import { FakeArtifactRepository, FakeModelEvals, FakeSpanSink, steppingClock } from './modelArtifactFakes.testUtil';
import { EVAL_FILES, EVAL_RATIO, EVAL_SEED, EVAL_SPLIT_ROWS, seedEvalArtifact, seedEvalDataset } from './evalFixtures.testUtil';

const DATASET_DIGEST = 'd'.repeat(64);

async function harness() {
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'gguf-1', 'gguf');
  const { datasets, blobs } = await seedEvalDataset();
  const evals = new FakeModelEvals();
  const spans = new FakeSpanSink();
  const deps: RecordClientEvalDeps = { artifacts, datasets: { datasets, blobs }, evals, spans, clock: steppingClock() };
  const digest = await artifactDigest({ files: EVAL_FILES });
  const rows = EVAL_SPLIT_ROWS.length;
  /** A record the shared validator accepts: the counts are the candidate arm's own account. */
  const record = (over: Record<string, unknown> = {}): EvaluationRecord => ({
    version: 1,
    artifactId: 'gguf-1',
    artifactDigest: digest,
    template: 'chatml-v1',
    dataset: { id: 'ds-1', digest: DATASET_DIGEST, split: 'eval', seed: EVAL_SEED, evalRatio: EVAL_RATIO, rows },
    engine: 'bfi',
    backend: 'cpu',
    engineVersion: 'bfi-2026.12',
    evaluatorVersion: 'eval-1.4.0',
    hardware: { backend: 'cpu', deviceMemoryBytes: 16 * 1024 ** 3 },
    arms: {
      candidate: { rows, passes: rows - 1, rougeL: 0.75, ttftMsP50: 40, ttftMsP95: 90, decodeTokensPerSec: 31, memoryBytes: 4 * 1024 ** 3, loadMs: 120 },
    },
    counts: { functionalPasses: rows - 1, lostPasses: 0, failures: 0 },
    decision: 'no-control',
    createdAt: '2026-12-23T00:00:00.000Z',
    ...over,
  });
  const input = (extra: Partial<RecordClientEvalInput> = {}): RecordClientEvalInput => ({
    tenantId: 7,
    artifactId: 'gguf-1',
    datasetId: 'ds-1',
    summary: { suite: 'held-out', rows, metrics: { rougeL: 0.75 }, scored: true, engine: 'bfi', artifactDigest: digest },
    transcriptDigest: 'f'.repeat(64),
    ...extra,
  });
  return { deps, evals, input, record, digest };
}

describe('recordClientEval — the full EvaluationRecord (§4)', () => {
  it('stores the posted record verbatim on the eval row', async () => {
    const { deps, evals, input, record } = await harness();
    const posted = record();
    const result = await recordClientEval(deps, input({ record: posted }));
    expect(result).toMatchObject({ ok: true });
    expect(evals.rows).toHaveLength(1);
    expect(evals.rows[0]!.record).toEqual(posted);
  });

  it('refuses a record the shared contract rejects, and stores nothing', async () => {
    const { deps, evals, input, record } = await harness();
    const result = await recordClientEval(deps, input({ record: record({ version: 2 }) }));
    expect(result).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(result.ok === false && result.reason).toMatch(/^record: /);
    expect(evals.rows).toHaveLength(0);
  });

  it('refuses a record whose digests or ids name other bytes, another artifact or another dataset', async () => {
    const { deps, evals, input, record } = await harness();
    expect(await recordClientEval(deps, input({ record: record({ artifactDigest: '0'.repeat(64) }) }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ record: record({ artifactId: 'gguf-2' }) }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ record: { ...record(), dataset: { ...record().dataset, id: 'ds-2' } } }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(0);
  });

  it('another tenant\'s artifact is refused before the record is even read', async () => {
    const { deps, evals, input, record } = await harness();
    const result = await recordClientEval(deps, input({ tenantId: 8, record: record() }));
    expect(result).toMatchObject({ ok: false, code: 'artifact_not_found' });
    expect(evals.rows).toHaveLength(0);
  });

  it('regression: a summary-only post still records, with no record on the row', async () => {
    const { deps, evals, input } = await harness();
    const result = await recordClientEval(deps, input());
    expect(result).toMatchObject({ ok: true });
    expect(evals.rows[0]!.record).toBeNull();
  });
});
