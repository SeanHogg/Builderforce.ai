import { describe, expect, it, vi } from 'vitest';
import { FILE_FAN_OUT } from './fileFanOut';
import { FakeArtifactRepository, FakeBlobStore, jsonBytes, safetensorsBytes } from './modelArtifactFakes.testUtil';
import { storeArtifact } from './storeArtifact';

/** A small upload's R2 puts: a bounded few at a time, and nothing left behind when one fails. */
const FILES = ['config.json', 'tokenizer.json', ...Array.from({ length: 30 }, (_, i) => `model-${i}.safetensors`)]
  .map((path) => ({ path, bytes: path.endsWith('.json') ? jsonBytes({}) : safetensorsBytes() }));

/** A blob store whose puts take a turn; the put of `refuse` fails at once. */
function harness(refuse?: string) {
  const blobs = new FakeBlobStore();
  const repo = new FakeArtifactRepository();
  const seen = { puts: 0, peak: 0 };
  let inFlight = 0;
  const put = blobs.put.bind(blobs);
  vi.spyOn(blobs, 'put').mockImplementation(async (key, bytes, type) => {
    if (refuse && key.endsWith(refuse)) throw new Error('r2 put failed');
    seen.puts += 1;
    seen.peak = Math.max(seen.peak, ++inFlight);
    await new Promise<void>((resolve) => setImmediate(resolve));
    await put(key, bytes, type);
    inFlight -= 1;
  });
  return { blobs, repo, seen, store: () => storeArtifact({ repo, blobs }, { tenantId: 7, format: 'hf-bundle', files: FILES }) };
}

describe('storeArtifact — parallel puts', () => {
  it('regression: puts every file once, FILE_FAN_OUT at a time, the manifest in the uploaded order', async () => {
    const h = harness();
    const stored = await h.store();
    if (!stored.ok) throw new Error(stored.reason);
    expect(h.seen).toEqual({ puts: FILES.length, peak: FILE_FAN_OUT });
    expect(stored.artifact.manifest.files.map((f) => f.path)).toEqual(FILES.map((f) => f.path));
  });

  it('regression: one failed put removes the files put beside it, even those still in flight when it failed', async () => {
    const h = harness('model-0.safetensors');
    expect(await h.store()).toMatchObject({ ok: false, code: 'storage_failed' });
    // Some did land after the failure: the cleanup waited for them.
    expect(h.seen.puts).toBeGreaterThan(0);
    expect(h.seen.puts).toBeLessThan(FILES.length);
    expect(h.blobs.objects.size).toBe(0);
    expect(h.repo.rows.size).toBe(0);
  });
});
