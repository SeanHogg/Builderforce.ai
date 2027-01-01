/**
 * The optional full `EvaluationRecord` on `POST /api/models/artifacts/:id/evals` (own-model.md §4):
 * validated against the shared contract (strict shape, a decision the arms must recompute to),
 * bound to the artifact, its base/adapter by digest, the dataset's manifest (digest, seed, ratio)
 * and the summary's engine/rows/scores; stored verbatim on the eval row; absent on a legacy
 * summary-only post.
 */
import { describe, expect, it } from 'vitest';
import type { EvaluationRecord } from '@builderforce/model-artifact';
import { recordClientEval, type RecordClientEvalDeps, type RecordClientEvalInput } from './recordClientEval';
import { artifactDigest } from './evalFixtures.testUtil';
import { FakeArtifactRepository, FakeModelEvals, FakeSpanSink, steppingClock } from './modelArtifactFakes.testUtil';
import { datasetManifestKey } from '../dataset/datasetLayout';
import { EVAL_FILES, EVAL_RATIO, EVAL_SEED, EVAL_SPLIT_ROWS, EVAL_TRACE, seedEvalArtifact, seedEvalDataset } from './evalFixtures.testUtil';

const BASE_FILES = [{ path: 'base.gguf', sha256: 'bb', bytes: 8 }];

async function harness() {
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'gguf-1', 'gguf');
  const { datasets, blobs, digest: datasetDigest } = await seedEvalDataset();
  const evals = new FakeModelEvals();
  const spans = new FakeSpanSink();
  const deps: RecordClientEvalDeps = { artifacts, datasets: { datasets, blobs }, evals, spans, clock: steppingClock() };
  const digest = await artifactDigest({ files: EVAL_FILES });
  const rows = EVAL_SPLIT_ROWS.length;
  /** A record the shared validator accepts, bound to the seeded artifact and dataset. */
  const record = (over: Record<string, unknown> = {}): EvaluationRecord => ({
    version: 1,
    artifactId: 'gguf-1',
    artifactDigest: digest,
    template: 'chatml-v1',
    dataset: { id: 'ds-1', digest: datasetDigest, split: 'eval', seed: EVAL_SEED, evalRatio: EVAL_RATIO, rows },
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
  const input = (extra: Partial<RecordClientEvalInput> = {}, summary: Record<string, unknown> = {}): RecordClientEvalInput => ({
    tenantId: 7,
    artifactId: 'gguf-1',
    datasetId: 'ds-1',
    summary: { suite: 'held-out', rows, metrics: { rougeL: 0.75 }, scored: true, engine: 'bfi', artifactDigest: digest, ...summary },
    transcriptDigest: 'f'.repeat(64),
    ...extra,
  });
  /** A lora-adapter 'adapter-1' over base 'base-1' (distinct bytes), for the identity binding. */
  const seedAdapter = async (baseTenant = 7) => {
    await artifacts.insert({
      id: 'base-1', tenantId: baseTenant, format: 'gguf', architecture: null, baseArtifactId: null, baseHfRepo: null, baseRevision: null,
      baseFingerprint: null, adapterOf: null, r2Prefix: `models/${baseTenant}/base-1`,
      manifest: { id: 'base-1', tenantId: baseTenant, format: 'gguf', architecture: '', files: BASE_FILES, license: '', provenance: {} },
      license: null, sourceJobId: null, sourceDatasetId: null, datasetDigest: null, traceId: EVAL_TRACE, createdBy: null,
    });
    await artifacts.insert({
      id: 'adapter-1', tenantId: 7, format: 'lora-adapter', architecture: null, baseArtifactId: null, baseHfRepo: null, baseRevision: null,
      baseFingerprint: null, adapterOf: 'base-1', r2Prefix: 'models/7/adapter-1',
      manifest: { id: 'adapter-1', tenantId: 7, format: 'lora-adapter', architecture: '', files: EVAL_FILES, license: '', provenance: {} },
      license: null, sourceJobId: null, sourceDatasetId: null, datasetDigest: null, traceId: EVAL_TRACE, createdBy: null,
    });
    const baseDigest = await artifactDigest({ files: BASE_FILES });
    const adapterRecord = record({
      artifactId: 'adapter-1',
      baseArtifactId: 'base-1',
      baseDigest,
      adapterArtifactId: 'adapter-1',
      adapterDigest: digest,
    });
    return { baseDigest, adapterRecord };
  };
  return { deps, evals, input, record, digest, datasetDigest, rows, seedAdapter };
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

  it('regression: the manifest is read through deps.datasets.blobs, the split deps store', async () => {
    const { deps, evals, input, record } = await harness();
    const reads: string[] = [];
    const nested = deps.datasets.blobs;
    const realGetText = nested.getText.bind(nested);
    nested.getText = (key: string) => {
      reads.push(key);
      return realGetText(key);
    };
    // A decoy top-level `blobs`: `RecordClientEvalDeps` has no such field, and the use case must
    // never read one — `deps.blobs` is undefined at runtime, so the old call crashed here.
    const decoyDeps = {
      ...deps,
      blobs: { getText: () => Promise.reject(new Error('wrong blob store')), exists: () => Promise.resolve(false) },
    } as RecordClientEvalDeps;
    const posted = record();
    const result = await recordClientEval(decoyDeps, input({ record: posted }));
    expect(result).toMatchObject({ ok: true });
    expect(reads).toContain(datasetManifestKey('datasets/3/ds-1.jsonl'));
    expect(evals.rows[0]!.record).toEqual(posted);
  });

  it('refuses a record the shared contract rejects, and stores nothing', async () => {
    const { deps, evals, input, record } = await harness();
    const result = await recordClientEval(deps, input({ record: record({ version: 2 }) }));
    expect(result).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(result.ok === false && result.reason).toMatch(/^record: /);
    expect(evals.rows).toHaveLength(0);
  });

  it('is strict: an unknown key or an oversize record is refused', async () => {
    const { deps, evals, input, record } = await harness();
    const unknown = await recordClientEval(deps, input({ record: { ...record(), note: 'trust me' } }));
    expect(unknown).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(unknown.ok === false && unknown.reason).toContain('unknown key note');
    const big = await recordClientEval(deps, input({ record: record({ template: 't'.repeat(40 * 1024) }) }));
    expect(big).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(0);
  });

  it('refuses a decision that contradicts the arms — including a win claim without a retrieval arm', async () => {
    const { deps, evals, input, record, rows } = await harness();
    // Candidate-only arms cannot support beats-controls (no controls at all).
    const inflated = await recordClientEval(deps, input({ record: record({ decision: 'beats-controls' }) }));
    expect(inflated).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(inflated.ok === false && inflated.reason).toContain('contradicts the per-arm metrics');

    // Base and candidate clear the margin on full rows, but the retrieval control is MISSING:
    // it cannot count as beaten, so the only honest decision is does-not-beat-controls.
    const arm = { rows, passes: rows - 1, rougeL: 0.75, ttftMsP50: 40, ttftMsP95: 90, decodeTokensPerSec: 31, memoryBytes: 4096, loadMs: 120 };
    const noRetrieval = record({
      arms: { base: { ...arm, rougeL: 0.5 }, candidate: arm },
      decision: 'beats-controls',
    });
    const refused = await recordClientEval(deps, input({ record: noRetrieval }));
    expect(refused).toMatchObject({ ok: false, code: 'invalid_eval' });
    const honest = await recordClientEval(deps, input({ record: record({
      arms: { base: { ...arm, rougeL: 0.5 }, candidate: arm },
      decision: 'does-not-beat-controls',
    }) }));
    expect(honest).toMatchObject({ ok: true });
    expect(evals.rows).toHaveLength(1);
  });

  it('refuses a record whose engine, rows or scores are not the summary\'s', async () => {
    const { deps, evals, input, record, rows } = await harness();
    expect(await recordClientEval(deps, input({ record: record({ engine: 'onnx-web' }) }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    // Contract-valid, but the summary scores a different number of rows than the record ran.
    expect(await recordClientEval(deps, input({ record: record() }, { rows: rows - 1 }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ record: record() }, { metrics: { rougeL: 0.5 } }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(0);
  });

  it('refuses a record whose digests or ids name other bytes, another artifact or another dataset', async () => {
    const { deps, evals, input, record } = await harness();
    expect(await recordClientEval(deps, input({ record: record({ artifactDigest: '0'.repeat(64) }) }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ record: record({ artifactId: 'gguf-2' }) }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ record: { ...record(), dataset: { ...record().dataset, id: 'ds-2' } } }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(0);
  });

  it('refuses a record whose split or dataset digest is not the dataset manifest\'s', async () => {
    const { deps, evals, input, record } = await harness();
    const badSeed = record();
    badSeed.dataset = { ...badSeed.dataset, seed: 'some-other-seed' };
    expect(await recordClientEval(deps, input({ record: badSeed }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    const badRatio = record();
    badRatio.dataset = { ...badRatio.dataset, evalRatio: 0.5 };
    expect(await recordClientEval(deps, input({ record: badRatio }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    const badDigest = record();
    badDigest.dataset = { ...badDigest.dataset, digest: '0'.repeat(64) };
    expect(await recordClientEval(deps, input({ record: badDigest }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(0);
  });

  it('binds the base and adapter identities, by digest, to the posted artifact', async () => {
    const { deps, evals, input, seedAdapter } = await harness();
    const { adapterRecord } = await seedAdapter();
    const ok = await recordClientEval(deps, input({ artifactId: 'adapter-1', record: adapterRecord }));
    expect(ok).toMatchObject({ ok: true });
    expect(evals.rows[0]!.record).toEqual(adapterRecord);

    const wrongBase = { ...adapterRecord, baseArtifactId: 'base-2' };
    expect(await recordClientEval(deps, input({ artifactId: 'adapter-1', record: wrongBase }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    const wrongBaseDigest = { ...adapterRecord, baseDigest: '0'.repeat(64) };
    expect(await recordClientEval(deps, input({ artifactId: 'adapter-1', record: wrongBaseDigest }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    const wrongAdapterDigest = { ...adapterRecord, adapterDigest: '0'.repeat(64) };
    expect(await recordClientEval(deps, input({ artifactId: 'adapter-1', record: wrongAdapterDigest }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(1);
  });

  it('refuses a base that is not an artifact of this tenant, and an adapter claim on a plain artifact', async () => {
    const { deps, input, record, seedAdapter } = await harness();
    const { adapterRecord } = await seedAdapter(8); // the base is tenant 8's
    const cross = await recordClientEval(deps, input({ artifactId: 'adapter-1', record: adapterRecord }));
    expect(cross).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(cross.ok === false && cross.reason).toContain('not an artifact of this tenant');

    // gguf-1 is no adapter: a record claiming adapter identity over it is refused.
    const claimed = record({ adapterArtifactId: 'gguf-1', adapterDigest: record().artifactDigest });
    expect(await recordClientEval(deps, input({ record: claimed }))).toMatchObject({ ok: false, code: 'invalid_eval' });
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
