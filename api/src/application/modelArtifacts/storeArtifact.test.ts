import { describe, expect, it } from 'vitest';
import { sha256HexBytes } from '../../domain/shared/hash';
import { discardArtifact, storeArtifact, type StoreArtifactDeps } from './storeArtifact';
import {
  FakeArtifactRepository,
  FakeBlobStore,
  FakeSpanSink,
  evermindBytes,
  ggufBytes,
  jsonBytes,
  loraAdapterFiles,
  safetensorsBytes,
  steppingClock,
} from './modelArtifactFakes.testUtil';

const TRACE = '0123456789abcdef0123456789abcdef';

function harness(overrides: Partial<StoreArtifactDeps> = {}) {
  const repo = new FakeArtifactRepository();
  const blobs = new FakeBlobStore();
  const spans = new FakeSpanSink();
  let n = 0;
  const deps: StoreArtifactDeps = { repo, blobs, spans, clock: steppingClock(), newId: () => `art-${++n}`, ...overrides };
  return { repo, blobs, spans, deps };
}

describe('storeArtifact', () => {
  it('stores a GGUF under models/<tenant>/<id>/, records its architecture, digests and the trace id', async () => {
    const { repo, blobs, deps } = harness();
    const bytes = ggufBytes('qwen3');
    const result = await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes }], traceId: TRACE });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.artifact.r2Prefix).toBe('models/7/art-1');
    expect(result.artifact.architecture).toBe('qwen3');
    expect(result.artifact.traceId).toBe(TRACE);
    expect(result.artifact.manifest.files).toEqual([{ path: 'model.gguf', sha256: await sha256HexBytes(bytes), bytes: bytes.byteLength }]);
    expect(blobs.objects.has('models/7/art-1/model.gguf')).toBe(true);
    expect(repo.rows.size).toBe(1);
  });

  it('accepts an Evermind model with its tokenizer.json sidecar (the Studio publish shape)', async () => {
    const { blobs, deps } = harness();
    const result = await storeArtifact(deps, {
      tenantId: 7,
      format: 'evermind',
      files: [{ path: 'model.evermind', bytes: evermindBytes() }, { path: 'tokenizer.json', bytes: jsonBytes({ vocab: {}, merges: [] }) }],
    });
    expect(result.ok).toBe(true);
    expect([...blobs.objects.keys()].sort()).toEqual(['models/7/art-1/model.evermind', 'models/7/art-1/tokenizer.json']);
  });

  it('mints a 32-hex trace id when the caller has none', async () => {
    const { deps } = harness();
    const result = await storeArtifact(deps, { tenantId: 7, format: 'safetensors', files: [{ path: 'w.safetensors', bytes: safetensorsBytes() }] });
    expect(result.ok && result.artifact.traceId).toMatch(/^[0-9a-f]{32}$/);
  });

  it('regression: a file failing its magic writes NOTHING and returns a typed failure', async () => {
    const { repo, blobs, deps } = harness();
    const result = await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: new Uint8Array([1, 2, 3, 4]) }] });
    expect(result).toMatchObject({ ok: false, code: 'invalid_files', path: 'model.gguf' });
    expect(blobs.objects.size).toBe(0);
    expect(repo.rows.size).toBe(0);
  });

  it('regression: a GGUF without general.architecture is refused up front', async () => {
    const { deps } = harness();
    const result = await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes(null) }] });
    expect(result).toMatchObject({ ok: false, code: 'invalid_files' });
  });

  it('refuses a LoRA bundle missing a required file, and an unsafe path', async () => {
    const { deps } = harness();
    const missing = await storeArtifact(deps, { tenantId: 7, format: 'lora-adapter', files: [{ path: 'adapter_model.safetensors', bytes: safetensorsBytes() }] });
    expect(missing).toMatchObject({ ok: false, code: 'invalid_files' });
    const unsafe = await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: '../escape.gguf', bytes: ggufBytes('qwen3') }] });
    expect(unsafe).toMatchObject({ ok: false, code: 'invalid_files', path: '../escape.gguf' });
  });

  it('refuses an adapter over an artifact the tenant does not own', async () => {
    const { repo, deps } = harness();
    await repo.insert({ ...(await baseRecord()), id: 'other', tenantId: 8 });
    const result = await storeArtifact(deps, {
      tenantId: 7,
      format: 'lora-adapter',
      adapterOf: 'other',
      files: [{ path: 'adapter_config.json', bytes: loraAdapterFiles().config }, { path: 'adapter_model.safetensors', bytes: loraAdapterFiles().weights }],
    });
    expect(result).toMatchObject({ ok: false, code: 'invalid_reference' });
  });

  it('regression: a failed R2 write removes the files already put and inserts no row', async () => {
    const { repo, blobs, deps } = harness();
    blobs.failOnPut = 2;
    const result = await storeArtifact(deps, {
      tenantId: 7,
      format: 'lora-adapter',
      files: [{ path: 'adapter_config.json', bytes: loraAdapterFiles().config }, { path: 'adapter_model.safetensors', bytes: loraAdapterFiles().weights }],
    });
    expect(result).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(blobs.objects.size).toBe(0);
    expect(repo.rows.size).toBe(0);
  });

  it('regression: an insert the database refused removes every stored file', async () => {
    const { repo, blobs, deps } = harness();
    repo.failInsert = Object.assign(new Error('violates foreign key constraint'), { code: '23503' });
    const result = await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] });
    expect(result).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(blobs.objects.size).toBe(0);
  });

  it('discardArtifact removes the row and its files', async () => {
    const { repo, blobs, deps } = harness();
    const result = await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] });
    if (!result.ok) throw new Error('expected a stored artifact');
    await discardArtifact(deps, result.artifact);
    expect(repo.rows.size).toBe(0);
    expect(blobs.objects.size).toBe(0);
  });
});

describe('storeArtifact — own_model.artifact span (§4a)', () => {
  it('regression: emits ONE span with every required metric on success, on the artifact trace', async () => {
    const { spans, deps } = harness();
    const bytes = ggufBytes('qwen3');
    await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes }], traceId: TRACE });

    expect(spans.spans).toHaveLength(1);
    const [{ tenantId, span }] = spans.spans as [(typeof spans.spans)[number]];
    expect(tenantId).toBe(7);
    expect(span.kind).toBe('own_model.artifact');
    expect(span.traceId).toBe(TRACE);
    expect(span.error).toBeUndefined();
    expect(span.attributes).toMatchObject({ format: 'gguf', files: 1, bytes: bytes.byteLength });
    for (const key of ['validateMs', 'digestMs', 'uploadMs']) expect(typeof span.attributes[key]).toBe('number');
    expect(span.attributes.missingMetrics).toBeUndefined();
  });

  it('regression: emits its span with error set when validation refuses', async () => {
    const { spans, deps } = harness();
    await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: new Uint8Array([9]) }], traceId: TRACE });
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.error).toMatch(/^invalid_files/);
    expect(spans.spans[0]!.span.traceId).toBe(TRACE);
  });

  it('regression: emits its span with error set when storage fails', async () => {
    const { blobs, spans, deps } = harness();
    blobs.failOnPut = 1;
    await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] });
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.error).toMatch(/^storage_failed/);
  });

  it('a failing span sink never fails the store', async () => {
    const { deps } = harness({ spans: { write: async () => { throw new Error('sink down'); } } });
    const result = await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] });
    expect(result.ok).toBe(true);
  });
});

async function baseRecord() {
  return {
    id: 'x',
    tenantId: 7,
    format: 'gguf' as const,
    architecture: 'qwen3',
    baseArtifactId: null,
    baseHfRepo: null,
    baseRevision: null,
    baseFingerprint: null,
    adapterOf: null,
    r2Prefix: 'models/8/other',
    manifest: { id: 'x', tenantId: 8, format: 'gguf' as const, architecture: 'qwen3', files: [], license: '', provenance: {} },
    license: null,
    sourceJobId: null,
    sourceDatasetId: null,
    datasetDigest: null,
    traceId: null,
    createdBy: null,
  };
}
