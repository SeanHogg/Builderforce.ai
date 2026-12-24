import { describe, expect, it } from 'vitest';
import { parseCorpusJsonl, splitOf, toCorpusJsonl, type CorpusRow } from '@builderforce/model-artifact';
import { readJobDataset } from './readJobDataset';
import { readDatasetSplit } from '../dataset/datasetSplit';
import { FakeTrainingJobs } from './trainingFakes.testUtil';
import { FakeDatasetBlobs, FakeDatasetRepository } from '../dataset/datasetFakes.testUtil';
import { datasetManifestKey } from '../dataset/datasetLayout';

const CORPUS: CorpusRow[] = Array.from({ length: 30 }, (_, i) => ({ text: `passage ${i}` }));

async function harness() {
  const jobs = new FakeTrainingJobs();
  jobs.seed({ method: 'cpt' });
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  const blobs = new FakeDatasetBlobs();
  const key = 'datasets/3/ds-1.jsonl';
  await datasets.insert({
    id: 'ds-1', projectId: 3, name: 'd', description: null, capabilityPrompt: 'c', r2Key: key, exampleCount: CORPUS.length,
    status: 'ready', classifications: null, usePolicy: null, sourceSessionId: null, sourceObjectId: null, traceId: null,
  });
  await blobs.putText(key, toCorpusJsonl(CORPUS), 'application/jsonl');
  await blobs.putText(datasetManifestKey(key), JSON.stringify({ version: 1, shape: 'corpus', seed: 'S', evalRatio: 0.3 }), 'application/json');
  return { deps: { jobs, datasets: { datasets, blobs } } };
}

describe('readJobDataset', () => {
  it('serves one side of the split the API computes, so the notebook never reimplements splitOf', async () => {
    const { deps } = await harness();
    const train = await readJobDataset(deps, 7, 'job-1', 'train');
    const held = await readJobDataset(deps, 7, 'job-1', 'eval');
    if (!train.ok || !held.ok) throw new Error('read failed');
    const trainRows = parseCorpusJsonl(train.jsonl).rows;
    const evalRows = parseCorpusJsonl(held.jsonl).rows;
    expect(evalRows).toEqual(CORPUS.filter((r) => splitOf(r, 'S', 0.3) === 'eval'));
    expect(trainRows.length + evalRows.length).toBe(CORPUS.length);
  });

  it('serves the whole JSONL without a split, and is tenant-scoped', async () => {
    const { deps } = await harness();
    expect(await readJobDataset(deps, 7, 'job-1')).toMatchObject({ ok: true, jsonl: toCorpusJsonl(CORPUS) });
    expect(await readJobDataset(deps, 8, 'job-1', 'train')).toEqual({ ok: false, code: 'job_not_found' });
  });
});

describe('readDatasetSplit on a corpus dataset', () => {
  it('regression: a corpus manifest is read as CorpusRows (not dropped as invalid DatasetRows)', async () => {
    const { deps } = await harness();
    const read = await readDatasetSplit(deps.datasets, 7, 'ds-1', 'eval');
    if (!read.ok) throw new Error(read.code);
    expect(read.shape).toBe('corpus');
    expect(read.rows).toEqual([]);
    expect(read.invalidLines).toBe(0);
    expect(read.corpus.length).toBeGreaterThan(0);
  });
});
