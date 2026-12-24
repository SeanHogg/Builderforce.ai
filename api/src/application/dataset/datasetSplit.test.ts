import { describe, expect, it } from 'vitest';
import { splitOf, toDatasetJsonl, type DatasetRow } from '@builderforce/model-artifact';
import { readDatasetSplit } from './datasetSplit';
import { DEFAULT_EVAL_RATIO, datasetManifestKey } from './datasetLayout';
import { FakeDatasetBlobs, FakeDatasetRepository } from './datasetFakes.testUtil';

const rows: DatasetRow[] = Array.from({ length: 60 }, (_, i) => ({ instruction: `q${i}`, output: `a${i}` }));

function harness(manifest: Record<string, unknown> | null, status = 'ready') {
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  const blobs = new FakeDatasetBlobs();
  const r2Key = 'datasets/3/ds-1.jsonl';
  void datasets.insert({
    id: 'ds-1', projectId: 3, name: 'd', description: null, capabilityPrompt: 'c', r2Key, exampleCount: rows.length, status,
    classifications: null, usePolicy: null, sourceSessionId: null, sourceObjectId: null, traceId: null,
  });
  void blobs.putText(r2Key, toDatasetJsonl(rows), 'application/jsonl');
  if (manifest) void blobs.putText(datasetManifestKey(r2Key), JSON.stringify(manifest), 'application/json');
  return { datasets, blobs };
}

describe('readDatasetSplit', () => {
  it('regression: returns ONLY the eval side, recomputed from the stored seed and ratio', async () => {
    const deps = harness({ version: 1, seed: 'pinned', evalRatio: 0.3 });
    const read = await readDatasetSplit(deps, 7, 'ds-1', 'eval');
    if (!read.ok) throw new Error(read.code);
    expect(read.rows).toEqual(rows.filter((r) => splitOf(r, 'pinned', 0.3) === 'eval'));
    expect(read.rows.length).toBeGreaterThan(0);
    expect(read.rows.length).toBeLessThan(rows.length);
    const train = await readDatasetSplit(deps, 7, 'ds-1', 'train');
    if (!train.ok) throw new Error(train.code);
    expect(train.rows.length + read.rows.length).toBe(rows.length);
  });

  it('splits a dataset with no manifest on the dataset id and the default ratio', async () => {
    const read = await readDatasetSplit(harness(null), 7, 'ds-1', 'eval');
    expect(read.ok && read.seed).toBe('ds-1');
    expect(read.ok && read.evalRatio).toBe(DEFAULT_EVAL_RATIO);
  });

  it('is tenant-scoped and refuses a dataset that is not ready', async () => {
    expect(await readDatasetSplit(harness(null), 8, 'ds-1', 'eval')).toEqual({ ok: false, code: 'dataset_not_found' });
    expect(await readDatasetSplit(harness(null, 'generating'), 7, 'ds-1', 'eval')).toEqual({ ok: false, code: 'dataset_not_ready' });
  });
});
