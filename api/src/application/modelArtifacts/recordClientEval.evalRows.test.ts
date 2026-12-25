/**
 * What a client eval reads of its dataset to check `rows`: the manifest's `evalRows`, never the JSONL, at 10, 100 and
 * 1 000 rows; and the count from the split itself for a manifest written before that field.
 */
import { describe, expect, it } from 'vitest';
import { buildDataset } from '../dataset/buildDataset';
import { FakeDatasetBlobs, FakeDatasetRepository, fakeSourcePorts } from '../dataset/datasetFakes.testUtil';
import { datasetJsonlKey, datasetManifestKey } from '../dataset/datasetLayout';
import type { DatasetManifest } from '../dataset/datasetPorts';
import { DatasetSplitCache } from '../dataset/datasetSplitCache';
import { recordClientEval, type RecordClientEvalDeps } from './recordClientEval';
import { EVAL_FILES, artifactDigest, seedEvalArtifact } from './evalFixtures.testUtil';
import { FakeArtifactRepository, FakeModelEvals } from './modelArtifactFakes.testUtil';

class CountingBlobs extends FakeDatasetBlobs {
  readonly read: string[] = [];
  override async getText(key: string): Promise<string | null> {
    this.read.push(key);
    return super.getText(key);
  }
}

const JSONL = datasetJsonlKey(3, 'ds-1');
const MANIFEST = datasetManifestKey(JSONL);

/** A dataset of `n` rows made by the real build, and a client's post of `rows` scored rows against it. */
async function built(n: number, method: 'lora' | 'cpt' = 'lora') {
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  const blobs = new CountingBlobs();
  const examples = Array.from({ length: n }, (_, i) => ({ instruction: `q${i}`, output: `a${i}` }));
  const made = await buildDataset({ datasets, blobs, sources: fakeSourcePorts().ports, newId: () => 'ds-1' }, {
    tenantId: 7, projectId: 3, source: 'canvas-import', method, evalRatio: 0.3, options: { examples },
  });
  if (!made.ok) throw new Error(made.error);
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'gguf-1', 'gguf');
  const digest = await artifactDigest({ files: EVAL_FILES });
  const deps: RecordClientEvalDeps = { artifacts, datasets: { datasets, blobs, splits: new DatasetSplitCache() }, evals: new FakeModelEvals() };
  const post = (rows: number) => recordClientEval(deps, {
    tenantId: 7, artifactId: 'gguf-1', datasetId: 'ds-1', transcriptDigest: 'f'.repeat(64),
    summary: { suite: 'held-out', rows, metrics: { rougeL: 0.5 }, scored: true, engine: 'bfi', artifactDigest: digest },
  });
  const rewriteManifest = async (edit: (m: Partial<DatasetManifest>) => void) => {
    const manifest = JSON.parse(blobs.objects.get(MANIFEST)!.text) as Partial<DatasetManifest>;
    edit(manifest);
    await blobs.putText(MANIFEST, JSON.stringify(manifest), 'application/json');
  };
  return { evalRows: made.manifest.evalRows, blobs, post, rewriteManifest };
}

describe('recordClientEval: the eval split is counted from the manifest', () => {
  it.each([10, 100, 1_000])('regression: a dataset of %i rows costs its manifest, never its JSONL, and is still bounded', async (n) => {
    const { evalRows, blobs, post } = await built(n);
    expect(evalRows).toBeGreaterThan(0);
    expect(await post(evalRows)).toMatchObject({ ok: true });
    expect(await post(evalRows + 1)).toMatchObject({ ok: false, code: 'invalid_eval', reason: `rows (${evalRows + 1}) exceeds the eval split (${evalRows})` });
    expect(blobs.read).toEqual([MANIFEST, MANIFEST]);
  });

  it.each(['lora', 'cpt'] as const)('a %s manifest without evalRows is counted from the split: the same bound, one JSONL read', async (method) => {
    const { evalRows, blobs, post, rewriteManifest } = await built(100, method);
    await rewriteManifest((m) => { delete m.evalRows; });
    expect(await post(evalRows)).toMatchObject({ ok: true });
    expect(await post(evalRows + 1)).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(blobs.read).toEqual([MANIFEST, JSONL]);
  });

  it('regression: a dataset whose JSONL is gone is refused though its manifest is there, without reading a body', async () => {
    const { evalRows, blobs, post } = await built(100);
    blobs.objects.delete(JSONL);
    expect(await post(evalRows)).toMatchObject({ ok: false, code: 'dataset_not_found', reason: 'dataset ds-1: dataset file missing' });
    expect(blobs.read).toEqual([MANIFEST]);
  });

  it('an evalRows that is not a count is not believed', async () => {
    const { evalRows, post, rewriteManifest } = await built(100);
    await rewriteManifest((m) => { m.evalRows = -1; });
    expect(await post(evalRows)).toMatchObject({ ok: true });
    expect(await post(evalRows + 1)).toMatchObject({ ok: false, code: 'invalid_eval' });
  });
});
