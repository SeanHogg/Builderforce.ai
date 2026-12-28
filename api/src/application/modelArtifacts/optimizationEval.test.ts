import { describe, expect, it, vi } from 'vitest';
import { splitOf, toDatasetJsonl } from '@builderforce/model-artifact';
import { getCacheVersion } from '../../infrastructure/cache/readThroughCache';
import { artifactsVersionKey } from './artifactReads';
import { MAX_EVAL_ROWS } from './evaluateArtifact';
import { promotedArtifactIds } from './artifactPromotion';
import {
  artifactDigest, EVAL_FILES, EVAL_RATIO, EVAL_SEED, EVAL_SPLIT_ROWS, seedEvalArtifact, seedEvalDataset, TRAIN_SPLIT_ROWS,
} from './evalFixtures.testUtil';
import { FakeArtifactRepository, FakeModelEvals, FakeTenantModels } from './modelArtifactFakes.testUtil';
import { optimizationRowsDigest } from './optimizationEval';
import { decidePromotion, evaluatePromotion } from './promotionGate';
import { recordClientEval, type RecordClientEvalInput } from './recordClientEval';
import { registerArtifact } from './registerArtifact';

async function fixture() {
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'adapter', 'lora-adapter');
  const baseRepo = 'org/model';
  const baseRevision = 'a'.repeat(40);
  Object.assign(artifacts.rows.get('adapter')!, {
    baseHfRepo: baseRepo, baseRevision, sourceJobId: 'job', sourceDatasetId: 'ds-1',
  });
  const evals = new FakeModelEvals();
  evals.formats.set('adapter', 'lora-adapter');
  const deps = { artifacts, evals, datasets: await seedEvalDataset(), models: new FakeTenantModels() };
  const measurements = { loadMs: 10, latencyMs: 50, peakBytes: 123, tokensPerSec: 20, rougeL: 0.5 };
  const digest = await artifactDigest({ files: EVAL_FILES });
  const report = {
    version: 1, jobId: 'job', datasetId: 'ds-1', baseRepo, baseRevision, artifactId: 'adapter', artifactDigest: digest,
    trainRows: TRAIN_SPLIT_ROWS.length, evalRows: EVAL_SPLIT_ROWS.length, device: 'cpu', memoryKind: 'rss',
    knowledgeDigest: await optimizationRowsDigest(TRAIN_SPLIT_ROWS), evalDigest: await optimizationRowsDigest(EVAL_SPLIT_ROWS),
    baseline: measurements, retrieval: measurements, candidate: measurements,
  };
  const input: RecordClientEvalInput = {
    tenantId: 7, artifactId: report.artifactId, datasetId: report.datasetId, transcriptDigest: 'c'.repeat(64),
    summary: { suite: 'held-out', engine: 'torch-notebook', scored: true, rows: report.evalRows, artifactDigest: digest, metrics: { rougeL: 0.5 } },
    rowScores: EVAL_SPLIT_ROWS.map(() => 0.5), optimization: report,
  };
  return { deps, input, report };
}

describe('optimization evidence on a client eval', () => {
  it('binds all three arms to the artifact, job, base, training rows and scored holdout', async () => {
    const { deps, input, report } = await fixture();
    for (const mismatch of [
      { jobId: 'another' }, { artifactId: 'other' }, { artifactDigest: 'd'.repeat(64) }, { datasetId: 'other' },
      { baseRepo: 'other/model' }, { baseRevision: 'f'.repeat(40) }, { trainRows: report.trainRows + 1 },
      { evalRows: report.evalRows - 1 }, { knowledgeDigest: report.evalDigest }, { evalDigest: report.knowledgeDigest },
      { retrieval: null }, { candidate: { ...report.candidate, rougeL: 0.8 } }, { baseline: { ...report.baseline, peakBytes: 0 } },
    ]) {
      const result = await recordClientEval(deps, { ...input, optimization: { ...report, ...mismatch } });
      expect(result).toMatchObject({ ok: false, code: 'invalid_eval' });
    }
    expect((await recordClientEval(deps, { ...input, rowScores: [] })).ok).toBe(false);
    expect(deps.evals.rows).toHaveLength(0);
  });

  it('records the score but blocks first registration, re-pointing, routing and later plain evaluations', async () => {
    const { deps, input } = await fixture();
    expect((await recordClientEval(deps, input)).ok).toBe(true);
    const evalRow = deps.evals.rows[0]!;
    expect(evalRow).toMatchObject({ scored: true, metrics: { rougeL: 0.5, optimizationVerdict: 'qualityDrop' } });
    const ids = { candidateArtifactId: 'adapter', incumbentArtifactId: null };
    expect(decidePromotion(evalRow, 'none', ids).promote).toBe(false);
    const { optimization: _report, ...ordinary } = input;
    expect((await recordClientEval(deps, ordinary)).ok).toBe(true);
    expect((await evaluatePromotion(deps, { ...ids, tenantId: 7, datasetId: 'ds-1' })).promote).toBe(false);
    expect(await promotedArtifactIds(deps.evals, 7, [{ id: 'adapter', datasetId: 'ds-1' }])).toEqual(new Set());
    for (const change of [{ name: 'New' }, { slug: 'existing' }]) {
      expect(await registerArtifact(deps, { tenantId: 7, artifactId: 'adapter', promotionPassed: true, ...change }))
        .toMatchObject({ ok: false, code: 'optimization_veto' });
    }
    expect(deps.models.rows.size).toBe(0);
    expect(await deps.evals.hasOptimizationVeto(8, 'adapter')).toBe(false);
  });

  it('keeps a marked adapter pending until a valid comparison, using one snapshot and refreshing cached routing', async () => {
    const { deps, input, report } = await fixture();
    deps.artifacts.rows.get('adapter')!.manifest.provenance.optimization = true;
    const registration = { tenantId: 7, artifactId: 'adapter', name: 'Candidate', promotionPassed: true };
    expect(await registerArtifact(deps, registration)).toMatchObject({ ok: false, code: 'optimization_veto' });
    expect(await recordClientEval(deps, { ...input, optimization: undefined })).toMatchObject({ ok: false, code: 'invalid_eval' });
    const pair = [{ id: 'adapter', datasetId: 'ds-1' }];
    expect(await promotedArtifactIds(deps.evals, 7, pair)).toEqual(new Set());

    const rows = Array.from({ length: 500 }, (_, i) => ({ instruction: 'question ' + i, output: 'answer ' + i }));
    const train = rows.filter(row => splitOf(row, EVAL_SEED, EVAL_RATIO) === 'train');
    const held = rows.filter(row => splitOf(row, EVAL_SEED, EVAL_RATIO) === 'eval').slice(0, MAX_EVAL_ROWS);
    const key = 'datasets/3/ds-1.jsonl';
    await deps.datasets.blobs.putText(key, toDatasetJsonl(rows), 'application/jsonl');
    const reads = vi.spyOn(deps.datasets.blobs, 'getText');
    const before = await getCacheVersion({}, artifactsVersionKey(7));
    const result = await recordClientEval({ ...deps, cache: {} }, {
      ...input, summary: { ...input.summary, rows: held.length }, rowScores: held.map(() => 0.5),
      optimization: {
        ...report, trainRows: train.length, evalRows: held.length,
        knowledgeDigest: await optimizationRowsDigest(train), evalDigest: await optimizationRowsDigest(held),
        baseline: { ...report.baseline, rougeL: 0.4 }, retrieval: { ...report.retrieval, rougeL: 0.4 },
      },
    });
    expect(result.ok).toBe(true);
    expect(reads.mock.calls.filter(([path]) => path === key)).toHaveLength(1);
    expect(await getCacheVersion({}, artifactsVersionKey(7))).not.toBe(before);
    expect(await promotedArtifactIds(deps.evals, 7, pair)).toEqual(new Set(['adapter']));
    expect((await registerArtifact(deps, registration)).ok).toBe(true);
  });

  it('preserves ordinary notebook registration', async () => {
    const { deps, input } = await fixture();
    const { optimization: _report, ...ordinary } = input;
    expect((await recordClientEval(deps, ordinary)).ok).toBe(true);
    expect((await registerArtifact(deps, { tenantId: 7, artifactId: 'adapter', name: 'Normal' })).ok).toBe(true);
  });
});
