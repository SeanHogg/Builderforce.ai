import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, within } from '@testing-library/react';
import type { ModelArtifactView } from '../../client';
import type { SaveFolder } from '../../host/ModelStudioHost';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { MyModelsList } from './MyModelsList';

/** A folder export is marked finished only after its last file commits; a cancelled export posts no span. */

const BIG = 1024;
const BIG_SHA = createHash('sha256').update(new Uint8Array(BIG)).digest('hex');
const SHARDS = ['model-00001-of-00002.gguf', 'model-00002-of-00002.gguf'];

function sharded(): ModelArtifactView {
  return {
    id: 'art-1', format: 'gguf', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: null, adapterOf: null,
    license: 'apache-2.0', sourceJobId: null, sourceDatasetId: null, traceId: null, createdAt: '2026-12-01T10:00:00Z',
    manifest: {
      id: 'art-1', tenantId: 1, format: 'gguf', architecture: 'qwen2', license: 'apache-2.0', provenance: {},
      files: SHARDS.map((path) => ({ path, sha256: BIG_SHA, bytes: BIG, digestAlg: 'sha256' })),
    } as ModelArtifactView['manifest'],
  };
}

const row = () => document.querySelector('[data-artifact="art-1"]') as HTMLElement;
const clickExport = () => fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** A folder that records the order of commits, discards and finishes. */
function recordingFolder() {
  const order: string[] = [];
  const folder: SaveFolder = {
    openFile: vi.fn(async (path: string) => ({
      write: vi.fn(async () => undefined),
      close: vi.fn(async () => { order.push(`close:${path}`); }),
      abort: vi.fn(async () => undefined),
    })),
    discard: vi.fn(async () => { order.push('discard'); }),
    finish: vi.fn(async () => { order.push('finish'); }),
  };
  return { folder, order };
}

function renderExport(artifactFile: (id: string, path: string) => Promise<Response>, folder: SaveFolder | 'cancelled') {
  const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
  const host = makeTestHost({ client: { listArtifacts: vi.fn().mockResolvedValue([sharded()]), artifactFile: vi.fn(artifactFile), postOwnModelSpan } });
  host.files = { ...host.files, openSaveFolder: vi.fn(async () => folder), openSaveTarget: vi.fn(), saveBlob: vi.fn() };
  renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
  return { postOwnModelSpan };
}

describe('MyModelsList folder export — finish', () => {
  it('regression: a successful folder export calls finish exactly once, after the last file commits', async () => {
    const { folder, order } = recordingFolder();
    renderExport(async () => new Response(new Uint8Array(BIG), { status: 200 }), folder);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(folder.finish).toHaveBeenCalledTimes(1));
    await settle();
    expect(folder.finish).toHaveBeenCalledTimes(1);
    expect(folder.discard).not.toHaveBeenCalled();
    expect(order).toEqual([...SHARDS.map((path) => `close:${path}`), 'finish']);
  });

  it('regression: a folder export that fails is discarded and never finished', async () => {
    const { folder } = recordingFolder();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      let calls = 0;
      renderExport(async () => (++calls === 1 ? new Response(new Uint8Array(BIG), { status: 200 }) : new Response('down', { status: 503 })), folder);
      await vi.waitFor(() => expect(row()).not.toBeNull());

      clickExport();
      await vi.waitFor(() => expect(folder.discard).toHaveBeenCalledTimes(1));
      await settle();
      expect(folder.finish).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('regression: a folder export aborted by a file that does not verify is never finished', async () => {
    const { folder } = recordingFolder();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      renderExport(async () => new Response(new Uint8Array(BIG).fill(1), { status: 200 }), folder);
      await vi.waitFor(() => expect(row()).not.toBeNull());

      clickExport();
      await vi.waitFor(() => expect(folder.discard).toHaveBeenCalledTimes(1));
      await settle();
      expect(folder.finish).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('MyModelsList export — a cancelled export posts no span', () => {
  it('regression: a dismissed folder picker fetches nothing and posts no 0-file span', async () => {
    const artifactFile = vi.fn(async () => new Response(new Uint8Array(BIG)));
    const { postOwnModelSpan } = renderExport(artifactFile, 'cancelled');
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await settle();
    expect(artifactFile).not.toHaveBeenCalled();
    expect(postOwnModelSpan).not.toHaveBeenCalled();
  });

  it('regression: every per-file dialog dismissed posts no span', async () => {
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const artifactFile = vi.fn();
    const openSaveTarget = vi.fn(async () => 'cancelled' as const);
    const host = makeTestHost({ client: { listArtifacts: vi.fn().mockResolvedValue([sharded()]), artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, openSaveTarget, saveBlob: vi.fn() };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(openSaveTarget).toHaveBeenCalledTimes(2));
    await settle();
    expect(artifactFile).not.toHaveBeenCalled();
    expect(postOwnModelSpan).not.toHaveBeenCalled();
  });

  it('regression: a failed export with nothing fetched still posts its failed span', async () => {
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const folder: SaveFolder = {
      openFile: vi.fn(async () => { throw new Error('disk full'); }),
      discard: vi.fn(async () => undefined),
      finish: vi.fn(async () => undefined),
    };
    const host = makeTestHost({ client: { listArtifacts: vi.fn().mockResolvedValue([sharded()]), artifactFile: vi.fn(), postOwnModelSpan } });
    host.files = { ...host.files, openSaveFolder: vi.fn(async () => folder), openSaveTarget: vi.fn(), saveBlob: vi.fn() };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    clickExport();
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(postOwnModelSpan.mock.calls[0]![0].attributes).toMatchObject({ files: 0, outcome: 'failed' });
    expect(folder.finish).not.toHaveBeenCalled();
  });
});
