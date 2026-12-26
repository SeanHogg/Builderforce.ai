import { describe, expect, it, vi } from 'vitest';
import { LOCAL_MODEL_CATALOG, isLocalChatModel, localCatalogFor, localCatalogModel, localPickerView } from './index.js';
import { createHfModelStore, createMemoryModelStore, downloadModel, hfResolveUrl, hubFileOf } from './modelStore/index.js';

/** The row of the knowledge index's next embedder: one pinned file, and no chat model on any surface. */
const REF = 'local/bfi/qwen3-embedding-0.6b-q8_0';
const row = localCatalogModel(REF)!;

describe('the Qwen3-Embedding row', () => {
  it('names one published file, by revision and sha256', () => {
    expect(row.bytes).toBe(639_150_592);
    expect(row.source).toEqual({
      kind: 'hf-file', repo: 'Qwen/Qwen3-Embedding-0.6B-GGUF', file: 'Qwen3-Embedding-0.6B-Q8_0.gguf',
      pin: { revision: '370f27d7550e0def9b39c1f16d3fbaa13aa67728', sha256: '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439' },
    });
  });

  it('regression: is no chat model, in no picker section and not among the hidden rows', () => {
    expect(isLocalChatModel(row)).toBe(false);
    const view = JSON.stringify(localPickerView(LOCAL_MODEL_CATALOG));
    expect(view).toContain('local/bfi/bonsai-4b-q1_0');
    expect(view).not.toContain('qwen3-embedding');
    expect(localCatalogFor('bfi').map((m) => m.ref)).not.toContain(REF);
  });
});

describe('a pinned file in the browser store', () => {
  const WEIGHTS = 'WEIGHTS';
  const SHA = '0b3d9e9a7e2c3f8d'.repeat(4);

  it('regression: is fetched at its revision', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response('x', { status: 404 }));
    await expect(createHfModelStore({ store: createMemoryModelStore(), fetch }).download(REF, () => undefined)).rejects.toThrow();
    if (row.source.kind !== 'hf-file') throw new Error('an hf-file row');
    expect(fetch.mock.calls[0]![0]).toBe(hfResolveUrl(row.source.repo, row.source.file, row.source.pin!.revision));
    expect(fetch.mock.calls[0]![0]).toContain('/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/');
  });

  it('regression: is checked against its pin, not against what the hub says now', async () => {
    const store = createMemoryModelStore();
    const hubDigests = vi.fn(async () => undefined);
    const hubFile = hubFileOf({ kind: 'hf-file', repo: 'r', file: 'm.gguf', pin: { revision: 'b'.repeat(40), sha256: SHA } });
    const fetch = async () => new Response(WEIGHTS, { headers: { 'content-length': String(WEIGHTS.length) } });
    await expect(downloadModel(store, 'm', { url: 'https://huggingface.co/x', bytes: WEIGHTS.length, hubFile }, { fetch, hubDigests })).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
    expect(await store.has('m')).toBe(false);
    expect(hubDigests).not.toHaveBeenCalled();
  });
});
