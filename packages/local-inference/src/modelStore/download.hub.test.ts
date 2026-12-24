import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { HF_LINKED_ETAG_HEADER, type OwnModelSpan } from '@builderforce/model-artifact';
import { downloadModel } from './download.js';
import { createHubLfsLookup } from './hubLfsDigests.js';
import { createMemoryModelStore } from './memoryModelStore.js';

/**
 * A Hugging Face (`hf-file`) file through the ONE browser download pipeline: verified against
 * the hub API's LFS sha256 first, else the hub's `X-Linked-Etag`, refused on a mismatch, and
 * checked by size alone (`digestAlg: 'none'`) when neither publishes a sha256 (a small non-LFS file).
 */
const WEIGHTS = 'WEIGHTS';
const SHA = createHash('sha256').update(WEIGHTS).digest('hex');
const OTHER_SHA = 'c'.repeat(64);
const SOURCE = { url: 'https://huggingface.co/r/resolve/main/m.gguf', bytes: WEIGHTS.length, hubFile: { repo: 'r', path: 'm.gguf' } };

const answer = (text: string, headers: Record<string, string> = {}) => async () =>
  new Response(text, { headers: { 'content-length': String(text.length), ...headers } });
const span = (spans: OwnModelSpan[]) => ({ traceId: 'a'.repeat(32), host: 'web', post: (s: OwnModelSpan) => spans.push(s), clock: () => 0 });
const tree = (sha256: string) => vi.fn(async () => Response.json([{ path: 'm.gguf', type: 'file', size: 99, lfs: { oid: sha256, size: WEIGHTS.length } }]));

describe('downloadModel — Hugging Face file digest', () => {
  it('regression: an LFS file whose etag matches is stored, its span verified with sha256', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    await downloadModel(store, 'm', SOURCE, { fetch: answer(WEIGHTS, { [HF_LINKED_ETAG_HEADER]: `W/"${SHA}"` }), span: span(spans) });
    expect(await store.size('m')).toBe(WEIGHTS.length);
    expect(spans[0]).toMatchObject({ kind: 'own_model.download', attributes: { digestAlg: 'sha256', outcome: 'verified' } });
  });

  it('regression: an LFS file whose bytes do not match its etag is refused and never committed', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    await expect(
      downloadModel(store, 'm', SOURCE, { fetch: answer('WEIRDOS', { [HF_LINKED_ETAG_HEADER]: `"${SHA}"` }), span: span(spans) }),
    ).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
    expect(await store.has('m')).toBe(false);
    expect(spans[0]).toMatchObject({ attributes: { digestAlg: 'sha256', outcome: 'failed' } });
  });

  it('regression: a non-LFS file (git-sha1 etag) is stored after a size check, its span digestAlg none', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    await downloadModel(store, 'm', SOURCE, { fetch: answer(WEIGHTS, { [HF_LINKED_ETAG_HEADER]: `"${'b'.repeat(40)}"` }), span: span(spans) });
    expect(await store.size('m')).toBe(WEIGHTS.length);
    expect(spans[0]).toMatchObject({ attributes: { digestAlg: 'none', outcome: 'verified' } });
  });
});

describe('downloadModel — the hub API LFS digest comes first', () => {
  it('regression: the API digest wins over a contradicting header and the file is stored', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    const hubDigests = createHubLfsLookup(tree(SHA), () => {});
    await downloadModel(store, 'm', SOURCE, { fetch: answer(WEIGHTS, { [HF_LINKED_ETAG_HEADER]: `"${OTHER_SHA}"` }), span: span(spans), hubDigests });
    expect(await store.size('m')).toBe(WEIGHTS.length);
    expect(spans[0]).toMatchObject({ attributes: { digestAlg: 'sha256', outcome: 'verified' } });
  });

  it('regression: bytes that do not match the API digest are refused even with no header', async () => {
    const store = createMemoryModelStore();
    const hubDigests = createHubLfsLookup(tree(OTHER_SHA), () => {});
    await expect(downloadModel(store, 'm', SOURCE, { fetch: answer(WEIGHTS), hubDigests })).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
    expect(await store.has('m')).toBe(false);
  });

  it('regression: a failed API call is reported, then the header verifies the file', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    const report = vi.fn();
    const hubDigests = createHubLfsLookup(async () => new Response('down', { status: 503 }), report);
    await downloadModel(store, 'm', SOURCE, { fetch: answer(WEIGHTS, { [HF_LINKED_ETAG_HEADER]: `"${SHA}"` }), span: span(spans), hubDigests });
    expect(report).toHaveBeenCalledTimes(1);
    expect(String(report.mock.calls[0]![0])).toContain('hub_lfs_lookup_failed');
    expect(spans[0]).toMatchObject({ attributes: { digestAlg: 'sha256', outcome: 'verified' } });
  });

  it('regression: a network failure is reported, then with no header the file is size-checked (none)', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    const report = vi.fn();
    const hubDigests = createHubLfsLookup(async () => {
      throw new TypeError('offline');
    }, report);
    await downloadModel(store, 'm', SOURCE, { fetch: answer(WEIGHTS), span: span(spans), hubDigests });
    expect(report).toHaveBeenCalledTimes(1);
    expect(await store.size('m')).toBe(WEIGHTS.length);
    expect(spans[0]).toMatchObject({ attributes: { digestAlg: 'none', outcome: 'verified' } });
  });

  it('regression: the download fetch never carries the API call', async () => {
    const store = createMemoryModelStore();
    const download = vi.fn(answer(WEIGHTS));
    const api = tree(SHA);
    await downloadModel(store, 'm', SOURCE, { fetch: download, hubDigests: createHubLfsLookup(api, () => {}) });
    expect(download).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledTimes(1);
  });
});
