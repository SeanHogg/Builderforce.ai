/**
 * What happens AFTER an artifact's row is committed may fail, but it never costs the artifact its files,
 * and the caller still learns it was registered: a cache that cannot be bumped is reported by both upload
 * doors, and a chunked complete whose insert answered an error finds the artifact it registered, so
 * a job's upload still names the job's output.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { FakeArtifactRepository, FakeBlobStore, ggufBytes, safetensorsBytes } from './modelArtifactFakes.testUtil';
import { chunkedHarness, partBody } from './chunkedUpload/chunkedUploadFakes.testUtil';
import { completeUpload } from './chunkedUpload/completeUpload';
import { initUpload } from './chunkedUpload/initUpload';
import { uploadPart } from './chunkedUpload/uploadPart';
import { storeArtifact } from './storeArtifact';

const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (_err: unknown, details: { operation?: unknown }) => void reported.push(details.operation),
}));
beforeEach(() => {
  reported.length = 0;
  cacheFailures = 0;
});

/** A cache whose every use throws, counted. (Its report goes through the cache module, which the test setup loads before the mock above.) */
let cacheFailures = 0;
const BROKEN_CACHE = { get AUTH_CACHE_KV(): never { cacheFailures += 1; throw new Error('kv binding failed'); } } as unknown as CacheEnv;
const JOB = { tenantId: 7, jobId: 'job-1' };

/** A job's safetensors upload with its one part sent. */
async function jobUpload(h: ReturnType<typeof chunkedHarness>) {
  h.jobs.seed({ executor: 'notebook', method: 'cpt', baseModel: 'Qwen/Qwen3-0.6B', outputFormat: 'safetensors', status: 'running' });
  const weights = safetensorsBytes();
  const opened = await initUpload(h.deps, { ...JOB, createdBy: null, format: 'safetensors', files: [{ path: 'model.safetensors', bytes: weights.byteLength }] });
  if (!opened.ok) throw new Error(opened.reason);
  expect(await uploadPart(h.deps, { ...JOB, uploadId: opened.uploadId, path: 'model.safetensors', partNumber: 1, ...partBody(weights) })).toMatchObject({ ok: true });
  return opened;
}

describe('an artifact whose row is committed', () => {
  it('regression: a small upload keeps its files when the cache cannot be bumped', async () => {
    const deps = { repo: new FakeArtifactRepository(), blobs: new FakeBlobStore(), cache: BROKEN_CACHE };
    expect(await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] })).toMatchObject({ ok: true });
    expect([deps.repo.rows.size, deps.blobs.objects.size]).toEqual([1, 1]);
    expect(cacheFailures).toBeGreaterThan(0);
  });

  it('regression: a chunked complete succeeds when the cache cannot be bumped', async () => {
    const h = chunkedHarness();
    const opened = await jobUpload(h);
    h.deps.store.cache = BROKEN_CACHE;
    expect(await completeUpload(h.deps, { ...JOB, uploadId: opened.uploadId })).toMatchObject({ ok: true, artifact: { id: opened.artifactId } });
    expect(h.jobs.rows.get('job-1')?.outputArtifactId).toBe(opened.artifactId);
    expect(h.blobs.objects.size).toBe(1);
    expect(cacheFailures).toBeGreaterThan(0);
  });

  it('regression: a job\'s complete whose insert committed but answered an error succeeds, names the job\'s output and records no failure span', async () => {
    const h = chunkedHarness();
    const opened = await jobUpload(h);
    const register = h.sessions.registerArtifact.bind(h.sessions);
    h.sessions.registerArtifact = async (...args) => { await register(...args); throw new Error('connection lost'); };
    expect(await completeUpload(h.deps, { ...JOB, uploadId: opened.uploadId })).toMatchObject({ ok: true, artifact: { id: opened.artifactId } });
    expect(h.jobs.rows.get('job-1')?.outputArtifactId).toBe(opened.artifactId);
    expect([h.repo.rows.size, h.blobs.objects.size, h.sessions.rows.size]).toEqual([1, 1, 0]);
    expect(h.spans.spans.map((s) => s.span.error).filter(Boolean)).toEqual([]);
    expect(reported).toEqual(['registerAnswerLost']);
  });
});
