import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ModelArtifactView } from '../../client';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { MyModelsList } from './MyModelsList';

/** The export's ONE `own_model.download` span: a destination that fails to open, and a partly dismissed export. */

/** Each file's body: 10 KiB of zeros, and its sha256. */
const LARGE_BYTES = 10 * 1024;
const ZEROS_SHA256 = '84ff92691f909a05b224e1c56abb4864f01b4f8e3c854e4bb4c7baf1d3f6d652';

/** Three files over the injected 512-byte threshold: a picker each (no folder picker on this host). */
const LARGE_FILES = ['a.gguf', 'b.gguf', 'c.gguf'].map((path) => ({ path, sha256: ZEROS_SHA256, bytes: LARGE_BYTES, digestAlg: 'sha256' as const }));

function artifact(): ModelArtifactView {
  return {
    id: 'art-1', format: 'gguf', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: null, adapterOf: null,
    license: 'apache-2.0', sourceJobId: null, sourceDatasetId: null, traceId: null, createdAt: '2026-12-01T10:00:00Z',
    manifest: { id: 'art-1', tenantId: 1, format: 'gguf', architecture: 'qwen2', license: 'apache-2.0', provenance: {}, files: LARGE_FILES } as ModelArtifactView['manifest'],
  };
}

const row = () => document.querySelector('[data-artifact="art-1"]') as HTMLElement;
const clickExport = () => fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));

/** A target that takes the streamed bytes and commits on close. */
const target = () => ({ write: vi.fn(async () => undefined), close: vi.fn(async () => undefined), abort: vi.fn(async () => undefined) });

describe('MyModelsList export span', () => {
  it('regression: a destination that fails to open (not a dismissal) posts a failed own_model.download span', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const artifactFile = vi.fn();
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, openSaveTarget: vi.fn(async () => { throw new Error('disk unavailable'); }) };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    const span = postOwnModelSpan.mock.calls[0]![0];
    expect(span.kind).toBe('own_model.download');
    expect(span.attributes).toMatchObject({ outcome: 'failed', files: 0, bytes: 0 });
    expect(span.error).toContain('disk unavailable');
    expect(artifactFile).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toContain('disk unavailable'));
  });

  it('regression: a destination picker dismissed with an AbortError downloaded nothing and posts no span', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const host = makeTestHost({ client: { listArtifacts, postOwnModelSpan } });
    const dismissed = Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
    host.files = { ...host.files, openSaveTarget: vi.fn(async () => { throw dismissed; }) };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(screen.getByRole('alert')).not.toBeNull());
    expect(postOwnModelSpan).not.toHaveBeenCalled();
  });

  it('regression: with one of three save dialogs dismissed the verified span counts the two files fetched, never the manifest', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const artifactFile = vi.fn(async (_id: string, _path: string) => new Response(new Uint8Array(LARGE_BYTES), { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    const openings = [target(), 'cancelled' as const, target()];
    host.files = { ...host.files, openSaveTarget: vi.fn(async () => openings.shift()!) };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(artifactFile.mock.calls.map((call) => call[1])).toEqual(['a.gguf', 'c.gguf']);
    const { attributes } = postOwnModelSpan.mock.calls[0]![0];
    expect(attributes).toMatchObject({ outcome: 'verified', files: 2, bytes: 2 * LARGE_BYTES });
    expect(attributes.files).not.toBe(LARGE_FILES.length);
  });
});
