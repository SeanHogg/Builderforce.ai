import { describe, expect, it } from 'vitest';
import { checkReferences, intakeArtifact } from './artifactIntake';
import { storeArtifact } from './storeArtifact';
import { FakeArtifactRepository, FakeBlobStore, FakeSpanSink, ggufBytes, steppingClock } from './modelArtifactFakes.testUtil';

const BASE = '11111111-2222-4333-8444-555555555555';

describe('checkReferences', () => {
  it('passes when every reference is the tenant\'s, refuses one that is not', async () => {
    const repo = { findById: async (_t: number, id: string) => (id === BASE ? ({ id } as never) : null) };
    expect(await checkReferences(repo, { tenantId: 7, adapterOf: BASE, base: null })).toEqual({ ok: true });
    expect(await checkReferences(repo, { tenantId: 7, adapterOf: null, base: { artifactId: 'other' } as never })).toEqual({
      ok: false, code: 'invalid_reference', reason: 'artifact other not found',
    });
    expect(await checkReferences(repo, { tenantId: 7 })).toEqual({ ok: true });
  });

  it('a lookup that throws is a typed storage_failed, never a thrown error', async () => {
    const repo = { findById: async () => { throw new Error('db down'); } };
    expect(await checkReferences(repo, { tenantId: 7, adapterOf: BASE })).toMatchObject({ ok: false, code: 'storage_failed' });
  });
});

describe('intakeArtifact — the reference lookup', () => {
  it('regression: a throwing reference lookup emits the own_model.artifact span and writes nothing', async () => {
    const repo = new FakeArtifactRepository();
    repo.findById = async () => { throw new Error('db down'); };
    const blobs = new FakeBlobStore();
    const spans = new FakeSpanSink();
    const result = await storeArtifact(
      { repo, blobs, spans, clock: steppingClock(), newId: () => 'art-1' },
      { tenantId: 7, format: 'gguf', adapterOf: BASE, files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] },
    );
    expect(result).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.kind).toBe('own_model.artifact');
    expect(spans.spans[0]!.span.error).toMatch(/^storage_failed/);
    expect(blobs.objects.size).toBe(0);
    expect(repo.rows.size).toBe(0);
  });
});

describe('intakeArtifact — the header read', () => {
  it('regression: a header read that THROWS is a typed storage_failed with its span; nothing is written', async () => {
    const repo = new FakeArtifactRepository();
    const blobs = new FakeBlobStore();
    const spans = new FakeSpanSink();
    const result = await intakeArtifact(
      { repo, blobs, spans, clock: steppingClock(), newId: () => 'art-1' },
      {
        tenantId: 7,
        format: 'gguf',
        files: [{ path: 'model.gguf', size: 10 }],
        maxFileBytes: 100,
        readHeader: async () => { throw new Error('db down'); },
      },
      { write: async () => { throw new Error('must not write'); } },
    );
    expect(result).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.error).toMatch(/^storage_failed/);
    expect(blobs.objects.size).toBe(0);
    expect(repo.rows.size).toBe(0);
  });
});
