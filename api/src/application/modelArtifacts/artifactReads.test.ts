import { beforeEach, describe, expect, it, vi } from 'vitest';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { getArtifact, listArtifacts, readArtifactFile } from './artifactReads';
import { storeArtifact } from './storeArtifact';
import { FakeArtifactRepository, FakeBlobStore, ggufBytes } from './modelArtifactFakes.testUtil';
import { evalPairKey, type EvalPair, type ModelEvalRecord } from './modelEvalRepository';

/** No KV: the read-through cache falls through to the loader (L1 is cleared per test). */
const NO_ENV = undefined as never;

/** A batched eval reader answering `latest` (or nothing) for every pair asked. */
function batchEvals(latest: Pick<ModelEvalRecord, 'scored' | 'metrics'> | null) {
  return {
    latestForMany: vi.fn(async (_tenantId: number, pairs: readonly EvalPair[]) =>
      new Map(latest ? pairs.map((p) => [evalPairKey(p), latest as ModelEvalRecord] as const) : [])),
  };
}

async function seeded() {
  const repo = new FakeArtifactRepository();
  const blobs = new FakeBlobStore();
  const r = await storeArtifact({ repo, blobs, newId: () => 'art-1' }, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] });
  if (!r.ok) throw new Error(r.reason);
  return { repo, blobs, artifact: r.artifact };
}

describe('artifactReads', () => {
  beforeEach(() => __clearL1CacheForTests());

  it('lists and reads an artifact for its tenant only', async () => {
    const { repo } = await seeded();
    expect((await listArtifacts(NO_ENV, repo, 7)).map((a) => a.id)).toEqual(['art-1']);
    expect((await getArtifact(NO_ENV, repo, 7, 'art-1'))?.format).toBe('gguf');
    expect(await getArtifact(NO_ENV, repo, 8, 'art-1')).toBeNull();
  });

  it('regression: each listed artifact carries its promotion verdict, read through the shared gate', async () => {
    const { repo } = await seeded();
    const record = (await repo.findById(7, 'art-1'))!;
    repo.rows.set('art-1', { ...record, sourceDatasetId: 'ds1' });
    const scored = batchEvals({ scored: true, metrics: { rowScores: [0.9] } });
    expect((await listArtifacts(NO_ENV, repo, 7, scored))[0]!.promoted).toBe(true);
    __clearL1CacheForTests();
    const unscored = batchEvals(null);
    expect((await listArtifacts(NO_ENV, repo, 7, unscored))[0]!.promoted).toBe(false);
  });

  it('regression: the listing reads every verdict with ONE batched eval query', async () => {
    const { repo } = await seeded();
    const record = (await repo.findById(7, 'art-1'))!;
    repo.rows.set('art-1', { ...record, sourceDatasetId: 'ds1' });
    repo.rows.set('art-2', { ...record, id: 'art-2', sourceDatasetId: 'ds2' });
    repo.rows.set('art-3', { ...record, id: 'art-3', sourceDatasetId: 'ds1' });
    const evals = batchEvals({ scored: true, metrics: { rowScores: [0.9] } });
    const listed = await listArtifacts(NO_ENV, repo, 7, evals);
    expect(listed.filter((a) => a.promoted)).toHaveLength(3);
    expect(evals.latestForMany).toHaveBeenCalledTimes(1);
    expect(evals.latestForMany.mock.calls[0]![1]).toHaveLength(3);
  });

  it('an artifact with no source dataset lists as unpromoted', async () => {
    const { repo } = await seeded();
    const evals = batchEvals({ scored: true, metrics: {} });
    expect((await listArtifacts(NO_ENV, repo, 7, evals))[0]!.promoted).toBe(false);
  });

  it('streams a manifest-listed file with its digest', async () => {
    const deps = await seeded();
    const read = await readArtifactFile(deps, 7, 'art-1', 'model.gguf');
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.sha256).toBe(deps.artifact.manifest.files[0]!.sha256);
  });

  it('regression: a file read names how its digest was computed (whole-file sha256 by default)', async () => {
    const deps = await seeded();
    const read = await readArtifactFile(deps, 7, 'art-1', 'model.gguf');
    expect(read.ok && read.digestAlg).toBe('sha256');
    const record = (await deps.repo.findById(7, 'art-1'))!;
    const files = record.manifest.files.map((f) => ({ ...f, digestAlg: 'sha256-parts-32MiB' as const }));
    deps.repo.rows.set('art-1', { ...record, manifest: { ...record.manifest, files } });
    const chunked = await readArtifactFile(deps, 7, 'art-1', 'model.gguf');
    expect(chunked.ok && chunked.digestAlg).toBe('sha256-parts-32MiB');
  });

  it('regression: a path the manifest does not list, an unsafe path, or another tenant reads as absent', async () => {
    const deps = await seeded();
    deps.blobs.objects.set('models/7/art-1/secret.bin', { bytes: new Uint8Array([1]), contentType: 'x' });
    expect(await readArtifactFile(deps, 7, 'art-1', 'secret.bin')).toEqual({ ok: false, code: 'not_found' });
    expect(await readArtifactFile(deps, 7, 'art-1', '../art-2/model.gguf')).toEqual({ ok: false, code: 'invalid_path' });
    expect(await readArtifactFile(deps, 8, 'art-1', 'model.gguf')).toEqual({ ok: false, code: 'not_found' });
  });
});
