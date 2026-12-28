import { describe, expect, it, vi } from 'vitest';
import { manifestFromColumns, storedManifestOf } from './artifactManifestColumns';
import { ArtifactDbRepository } from './artifactDbRepository';

const row = (over: Record<string, unknown> = {}) => ({
  id: '7d1f0c1e-3b2a-4c5d-9e8f-0123456789ab',
  tenantId: 7,
  format: 'lora-adapter',
  architecture: 'qwen3',
  baseArtifactId: null,
  baseHfRepo: 'Qwen/Qwen3-0.6B',
  baseRevision: 'main',
  baseFingerprint: null,
  adapterOf: null,
  r2Prefix: 'models/7/x',
  manifest: { files: [{ path: 'adapter_model.safetensors', sha256: 'ab', bytes: 3 }], format: 'STALE', license: 'STALE' },
  license: 'apache-2.0',
  sourceJobId: 'job-1',
  sourceDatasetId: null,
  datasetDigest: 'dd',
  traceId: null,
  createdBy: null,
  createdAt: new Date(),
  ...over,
});

describe('artifact manifest ⇄ columns (3NF)', () => {
  it('round-trips the comparison requirement without duplicating job or dataset columns', () => {
    const manifest = storedManifestOf({ files: [], provenance: { jobId: 'job-1', optimization: true } });
    expect(manifest).toEqual({ files: [], optimization: true });
    expect(manifestFromColumns(row({ manifest }) as never).provenance).toEqual({
      jobId: 'job-1', datasetDigest: 'dd', optimization: true,
    });
  });

  it('regression: the stored jsonb holds only the file list', () => {
    const files = [{ path: 'm.gguf', sha256: 'aa', bytes: 1 }];
    expect(storedManifestOf({ id: 'x', tenantId: 1, format: 'gguf', architecture: 'qwen3', files, license: 'mit', provenance: { jobId: 'j' } } as never))
      .toEqual({ files });
  });

  it('regression: a read derives every other field from the columns, never from stale jsonb', () => {
    expect(manifestFromColumns(row() as never)).toEqual({
      id: '7d1f0c1e-3b2a-4c5d-9e8f-0123456789ab',
      tenantId: 7,
      format: 'lora-adapter',
      architecture: 'qwen3',
      base: { hfRepo: 'Qwen/Qwen3-0.6B', revision: 'main', fingerprint: '' },
      files: [{ path: 'adapter_model.safetensors', sha256: 'ab', bytes: 3 }],
      license: 'apache-2.0',
      provenance: { jobId: 'job-1', datasetDigest: 'dd' },
    });
  });

  it('a row with no files or base reads as an empty list and no base', () => {
    const m = manifestFromColumns(row({ manifest: {}, baseHfRepo: null, baseRevision: null }) as never);
    expect(m.files).toEqual([]);
    expect(m.base).toBeUndefined();
  });
});

describe('ArtifactDbRepository — non-uuid ids', () => {
  it('regression: findById / delete answer absent for a non-uuid id without querying (never a 500)', async () => {
    const db = { select: vi.fn(), delete: vi.fn() };
    const repo = new ArtifactDbRepository(db as never);
    expect(await repo.findById(7, 'art-1')).toBeNull();
    expect(await repo.findById(7, "1' or '1'='1")).toBeNull();
    expect(await repo.delete(7, 'nope')).toBe(false);
    expect(db.select).not.toHaveBeenCalled();
    expect(db.delete).not.toHaveBeenCalled();
  });
});
