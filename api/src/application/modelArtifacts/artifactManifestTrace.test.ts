import { beforeEach, describe, expect, it } from 'vitest';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { insertArtifactRecord } from './artifactIntake';
import { artifactView, getArtifact } from './artifactReads';
import { registerExistingArtifact } from './registerExistingArtifact';
import { storeArtifact } from './storeArtifact';
import { FakeArtifactRepository, FakeBlobStore, ggufBytes } from './modelArtifactFakes.testUtil';

/**
 * The journey trace rides IN the §2 manifest (own-model spec §4a): the manifest a host writes as
 * `tenant/<id>/manifest.json` names the trace, so a row rebuilt from disk keeps the journey.
 */
const TRACE = 'fedcba9876543210fedcba9876543210';
const NO_ENV = undefined as never;

describe('the artifact manifest carries its journey trace', () => {
  beforeEach(() => __clearL1CacheForTests());

  it('insertArtifactRecord stamps the registration trace into the manifest it stores', async () => {
    const repo = new FakeArtifactRepository();
    const record = await insertArtifactRecord({ repo }, {
      id: 'art-1',
      tenantId: 7,
      format: 'gguf',
      r2Prefix: 'models/7/art-1',
      files: [{ path: 'model.gguf', sha256: 'a'.repeat(64), bytes: 4 }],
      architecture: 'qwen3',
      traceId: TRACE,
    });
    expect(record.traceId).toBe(TRACE);
    expect(record.manifest.traceId).toBe(TRACE);
  });

  it('regression: an upload carrying the job/dataset trace stores it on the row AND in the manifest (no second trace)', async () => {
    const repo = new FakeArtifactRepository();
    const result = await storeArtifact({ repo, blobs: new FakeBlobStore(), newId: () => 'art-1' }, {
      tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }], traceId: TRACE,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.artifact.manifest.traceId).toBe(TRACE);
    expect((await getArtifact(NO_ENV, repo, 7, 'art-1'))?.manifest.traceId).toBe(TRACE);
  });

  it('regression: an upload with no trace mints ONE, used by both the row and the manifest', async () => {
    const result = await storeArtifact({ repo: new FakeArtifactRepository(), blobs: new FakeBlobStore(), newId: () => 'art-1' }, {
      tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.artifact.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(result.artifact.manifest.traceId).toBe(result.artifact.traceId);
  });

  it('regression: an existing-bytes registration (Project Evermind) stamps its trace too', async () => {
    const repo = new FakeArtifactRepository();
    const blobs = new FakeBlobStore();
    await blobs.put('models/7/pe/model.gguf', ggufBytes('qwen3'), 'application/octet-stream');
    const result = await registerExistingArtifact({ repo, blobs, newId: () => 'art-9' }, {
      tenantId: 7, format: 'gguf', r2Prefix: 'models/7/pe', paths: ['model.gguf'], traceId: TRACE,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.artifact.manifest.traceId).toBe(TRACE);
  });

  it('regression: a legacy row (trace column set, manifest without one) reads with the row trace in its manifest', async () => {
    const repo = new FakeArtifactRepository();
    const stored = await storeArtifact({ repo, blobs: new FakeBlobStore(), newId: () => 'art-1' }, {
      tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }], traceId: TRACE,
    });
    if (!stored.ok) throw new Error(stored.reason);
    const { traceId: _dropped, ...legacyManifest } = stored.artifact.manifest;
    const legacy = { ...stored.artifact, manifest: legacyManifest };
    expect(artifactView(legacy).manifest.traceId).toBe(TRACE);
    // A row with no trace at all leaves the manifest as it was stored.
    expect(artifactView({ ...legacy, traceId: null }).manifest.traceId).toBeUndefined();
  });
});
