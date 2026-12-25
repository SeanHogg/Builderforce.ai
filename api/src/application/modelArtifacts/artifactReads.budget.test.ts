import { beforeEach, describe, expect, it, vi } from 'vitest';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { discardArtifact, storeArtifact } from './storeArtifact';
import { readArtifactFile } from './artifactReads';
import { FakeArtifactRepository, FakeBlobStore, jsonBytes, safetensorsBytes } from './modelArtifactFakes.testUtil';

/** Database reads per bundle download: every file used to look its artifact's row up again. */
describe('readArtifactFile — round-trip budget', () => {
  beforeEach(() => __clearL1CacheForTests());

  it('regression: downloading every file of a 64-file bundle reads its row once, and a discarded one reads absent', async () => {
    const repo = new FakeArtifactRepository();
    const deps = { repo, blobs: new FakeBlobStore(), cache: {} };
    const paths = ['config.json', 'tokenizer.json', ...Array.from({ length: 62 }, (_, i) => `model-${i}.safetensors`)];
    const stored = await storeArtifact(deps, {
      tenantId: 7,
      format: 'hf-bundle',
      files: paths.map((path) => ({ path, bytes: path.endsWith('.json') ? jsonBytes({}) : safetensorsBytes() })),
    });
    if (!stored.ok) throw new Error(stored.reason);
    const findById = vi.spyOn(repo, 'findById');
    for (const path of paths) expect((await readArtifactFile(deps, 7, stored.artifact.id, path)).ok).toBe(true);
    expect(findById).toHaveBeenCalledTimes(1);
    expect(await readArtifactFile(deps, 8, stored.artifact.id, paths[0]!)).toEqual({ ok: false, code: 'not_found' });

    await discardArtifact(deps, stored.artifact);
    expect(await readArtifactFile(deps, 7, stored.artifact.id, paths[0]!)).toEqual({ ok: false, code: 'not_found' });
  });
});
