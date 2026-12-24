import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ModelArtifactView } from '../../client';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { MyModelsList } from './MyModelsList';

/** The export's trace, its refused responses, its cleanup failures and its span counts. */

const GGUF_BYTES_SHA256 = '8cf68e2e6501e736f025f7752b48c55defa945419d2d10a87381e53ecd30f047';
const MANIFEST_TRACE = 'fedcba9876543210fedcba9876543210';

function artifact(over: Partial<ModelArtifactView> = {}): ModelArtifactView {
  return {
    id: 'art-1', format: 'gguf', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: null, adapterOf: null,
    license: 'apache-2.0', sourceJobId: null, sourceDatasetId: null, traceId: null, createdAt: '2026-12-01T10:00:00Z',
    manifest: {
      id: 'art-1', tenantId: 1, format: 'gguf', architecture: 'qwen2', license: 'apache-2.0', provenance: {},
      files: [{ path: 'model/weights.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10, digestAlg: 'sha256' }],
    } as ModelArtifactView['manifest'],
    ...over,
  };
}

const row = () => document.querySelector('[data-artifact="art-1"]') as HTMLElement;
const clickExport = () => fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));

/** A small file that saves, then a large one (over the injected 512-byte threshold). */
const TWO_FILES = [
  { path: 'a.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10, digestAlg: 'sha256' as const },
  { path: 'big.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10 * 1024, digestAlg: 'sha256' as const },
];

describe('MyModelsList export', () => {
  it("regression: a null view trace with a manifest trace records the span on the manifest's trace", async () => {
    const withTrace = artifact({ traceId: null, manifest: { ...artifact().manifest, traceId: MANIFEST_TRACE } });
    const listArtifacts = vi.fn().mockResolvedValue([withTrace]);
    const artifactFile = vi.fn().mockResolvedValue(new Response('gguf-bytes', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, saveBlob: vi.fn() };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(postOwnModelSpan.mock.calls[0]![0].traceId).toBe(MANIFEST_TRACE);
  });

  it('regression: a refused file response has its body cancelled before the export fails', async () => {
    const cancel = vi.fn(async () => undefined);
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const artifactFile = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ cancel }), { status: 503 }));
    const host = makeTestHost({ client: { listArtifacts, artifactFile } });
    host.files = { ...host.files, saveBlob: vi.fn() };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(screen.getByRole('alert')).not.toBeNull());
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('modelStudio.errors.artifactDownloadFailed');
  });

  it('regression: an abort that fails never replaces the real failure — the saved files are still named', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const listArtifacts = vi.fn().mockResolvedValue([artifact({ manifest: { ...artifact().manifest, files: TWO_FILES } })]);
      const artifactFile = vi.fn(async (_id: string, path: string) => (path === 'a.gguf' ? new Response('gguf-bytes', { status: 200 }) : new Response('x', { status: 500 })));
      // The big file's empty file cannot be removed: its abort refuses.
      const abort = vi.fn(async () => { throw new Error('artifactPartialFileRemains (big.gguf)'); });
      const openSaveTarget = vi.fn(async () => ({ write: vi.fn(), close: vi.fn(), abort }));
      const host = makeTestHost({ client: { listArtifacts, artifactFile } });
      host.files = { ...host.files, openSaveTarget, saveBlob: vi.fn() };
      renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
      await vi.waitFor(() => expect(row()).not.toBeNull());

      clickExport();
      await vi.waitFor(() => expect(screen.getByRole('alert')).not.toBeNull());
      expect(abort).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert').textContent).toContain('modelStudio.errors.artifactExportIncomplete');
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('regression: a file whose save dialog was dismissed is not counted in the span', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact({ manifest: { ...artifact().manifest, files: TWO_FILES } })]);
    const artifactFile = vi.fn(async () => new Response('gguf-bytes', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, openSaveTarget: vi.fn(async () => 'cancelled' as const), saveBlob: vi.fn() };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(artifactFile).toHaveBeenCalledTimes(1);
    expect(postOwnModelSpan.mock.calls[0]![0].attributes).toMatchObject({ files: 1, bytes: 10, outcome: 'verified' });
  });
});
