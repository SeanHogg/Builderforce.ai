import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { artifactDigest } from '@builderforce/model-artifact';
import type { HonoEnv } from '../../env';
import { sha256Bytes } from '../../domain/shared/hash';
import { FakeArtifactRepository, FakeBlobStore, ggufBytes } from '../../application/modelArtifacts/modelArtifactFakes.testUtil';
import { storeArtifact } from '../../application/modelArtifacts/storeArtifact';
import { artifactCreated } from './artifactHttp';

afterEach(() => vi.unstubAllGlobals());

describe('artifactCreated', () => {
  it('regression: the 201 is the inserted record itself: no cache or database read to answer an upload', async () => {
    const stored = await storeArtifact(
      { repo: new FakeArtifactRepository(), blobs: new FakeBlobStore() },
      { tenantId: 7, format: 'gguf', files: [{ path: 'm.gguf', bytes: ggufBytes('qwen3') }] },
    );
    if (!stored.ok) throw new Error(stored.reason);
    const { artifact } = stored;
    // Neon is reached by fetch, the cache by this binding: either would show here.
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const kv = { get: vi.fn(), put: vi.fn(), delete: vi.fn() };
    const app = new Hono<HonoEnv>();
    app.post('/', (c) => artifactCreated(c, artifact));
    const res = await app.request('/', { method: 'POST' }, { AUTH_CACHE_KV: kv, NEON_DATABASE_URL: 'postgres://u:p@db.invalid/x' } as never);
    expect(res.status).toBe(201);
    const body = await res.json() as { artifact: Record<string, unknown>; artifactDigest: string };
    expect(body.artifact).toMatchObject({ id: artifact.id, format: 'gguf', createdAt: artifact.createdAt.toISOString() });
    // The storage prefix stays internal, as in every other read of an artifact.
    expect(body.artifact).not.toHaveProperty('r2Prefix');
    expect(body.artifactDigest).toBe(await artifactDigest(artifact.manifest, sha256Bytes));
    expect(kv.get).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
