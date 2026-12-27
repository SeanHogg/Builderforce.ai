import { describe, expect, it } from 'vitest';
import type { ArtifactFormat } from '@builderforce/model-artifact';
import type { ArtifactRecord } from './artifactRepository';
import { chunkedHarness, partBody } from './chunkedUpload/chunkedUploadFakes.testUtil';
import { completeUpload } from './chunkedUpload/completeUpload';
import { initUpload } from './chunkedUpload/initUpload';
import { uploadPart } from './chunkedUpload/uploadPart';
import { ModelArchitectureUnsupportedError, assertLocalEngineLoads } from './modelArchitectureRefusal';
import { FakeArtifactRepository, FakeBlobStore, evermindBytes, ggufBytes } from './modelArtifactFakes.testUtil';
import { registerExistingArtifact } from './registerExistingArtifact';
import { storeArtifact } from './storeArtifact';
import { storedArchitecture } from './validateArtifactFiles';

interface Upload {
  format: ArtifactFormat;
  path: string;
  bytes: Uint8Array;
  declared: string | null;
}
const TENANT = 7;

/** Every path that writes an artifact's architecture, from its bytes to its row. */
const PATHS: Record<string, (upload: Upload) => Promise<ArtifactRecord>> = {
  async 'a single-request upload'({ format, path, bytes, declared }) {
    const deps = { repo: new FakeArtifactRepository(), blobs: new FakeBlobStore() };
    const stored = await storeArtifact(deps, { tenantId: TENANT, format, files: [{ path, bytes }], architecture: declared });
    if (!stored.ok) throw new Error(stored.reason);
    return stored.artifact;
  },
  async 'a chunked upload'({ format, path, bytes, declared }) {
    const { deps } = chunkedHarness();
    const caller = { tenantId: TENANT, jobId: null };
    const opened = await initUpload(deps, { ...caller, createdBy: 'user-1', format, files: [{ path, bytes: bytes.byteLength }], architecture: declared });
    if (!opened.ok) throw new Error(opened.reason);
    const sent = await uploadPart(deps, { ...caller, uploadId: opened.uploadId, path, partNumber: 1, ...partBody(bytes) });
    if (!sent.ok) throw new Error(sent.reason);
    const done = await completeUpload(deps, { ...caller, uploadId: opened.uploadId });
    if (!done.ok) throw new Error(done.reason);
    return done.artifact;
  },
  async 'files already in storage'({ format, path, bytes, declared }) {
    const blobs = new FakeBlobStore();
    const r2Prefix = `models/${TENANT}/existing`;
    await blobs.put(`${r2Prefix}/${path}`, bytes, 'application/octet-stream');
    const stored = await registerExistingArtifact({ repo: new FakeArtifactRepository(), blobs }, { tenantId: TENANT, format, r2Prefix, paths: [path], architecture: declared });
    if (!stored.ok) throw new Error(stored.reason);
    return stored.artifact;
  },
};

const gguf = (header: string, declared: string | null): Upload => ({ format: 'gguf', path: 'model.gguf', bytes: ggufBytes(header), declared });
const evermind = (declared: string | null): Upload => ({ format: 'evermind', path: 'model.evermind', bytes: evermindBytes(), declared });
const refusalOf = (artifact: ArtifactRecord) => () =>
  assertLocalEngineLoads('bot', { artifactId: artifact.id, format: artifact.format, architecture: artifact.architecture ?? undefined });

describe.each(Object.entries(PATHS))('the stored architecture of %s', (_name, store) => {
  it('regression: declared "Qwen3" over a qwen3 header stores qwen3, in the row and the manifest, and is not refused', async () => {
    const artifact = await store(gguf('qwen3', 'Qwen3'));
    expect(artifact.architecture).toBe('qwen3');
    expect(artifact.manifest.architecture).toBe('qwen3');
    expect(refusalOf(artifact)).not.toThrow();
  });

  it('regression: a supported llama header overrides an unsupported declared family', async () => {
    const artifact = await store(gguf('llama', 'gemma2'));
    expect(artifact.architecture).toBe('llama');
    expect(artifact.manifest.architecture).toBe('llama');
    expect(refusalOf(artifact)).not.toThrow();
  });

  it('regression: declared "qwen3" over a gemma2 header stores gemma2 and is refused', async () => {
    const artifact = await store(gguf('gemma2', 'qwen3'));
    expect(artifact.architecture).toBe('gemma2');
    expect(refusalOf(artifact)).toThrow(ModelArchitectureUnsupportedError);
  });

  it('regression: a file whose header names none uses the declared one, or null', async () => {
    expect((await store(evermind(' text '))).architecture).toBe('text');
    expect((await store(evermind(null))).architecture).toBeNull();
  });
});

describe('storedArchitecture', () => {
  it('regression: no header value uses the declared one; neither is blank', () => {
    expect(storedArchitecture(null, ' qwen3 ')).toBe('qwen3');
    expect(storedArchitecture('  ', 'qwen3')).toBe('qwen3');
    expect(storedArchitecture(null, null)).toBe('');
    expect(storedArchitecture(null, '  ')).toBe('');
  });
});
