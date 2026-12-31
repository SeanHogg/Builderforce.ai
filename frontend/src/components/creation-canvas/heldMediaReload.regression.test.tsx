import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { attachBoardMedia } from '@/domains/canvas/infrastructure/localFirst/boardMedia';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { hydrateBoardMedia } from '@/domains/canvas/infrastructure/localFirst/boardMediaUrls';
import { mediaUrl } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { boardOf, openTestBlobs, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import type { CreationNodeData } from './types';

/*
 * A board reopened from this device with no network shows the picture and the Word figure it holds, and the reader an
 * assistant uses gets their bytes. The page's modules are loaded; nothing more can be fetched.
 */

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
const stream = vi.hoisted(() => vi.fn());
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => runtime.current }));
vi.mock('@/lib/apiClient', async (importOriginal) => ({ ...(await importOriginal<object>()), apiRequestStream: stream }));

import { readCanvasMediaBytes } from '@/lib/boardMediaStore';
import { privateUploadUrl } from '@/lib/canvasMediaStore';
import { DocumentBody } from './bodies/DocumentBody';

const UNLOADED = ['@/lib/localFirst/studioRuntime', '@/domains/canvas/infrastructure/localFirst/boardMediaUrls'];
const reportOf = (markdown: string) => ({ kind: 'document', title: 'Report', markdown }) as CreationNodeData;

beforeEach(() => {
  let made = 0;
  // jsdom mints no object URLs.
  Object.assign(URL, { createObjectURL: () => `blob:page/${made += 1}`, revokeObjectURL: () => undefined });
});

afterEach(() => {
  cleanup();
  for (const path of UNLOADED) vi.doUnmock(path);
  stream.mockReset();
});

describe('media held on this device', () => {
  it('regression: a reopened board shows its picture and its Word figure, and their bytes can be read, with no network', async () => {
    const store = openTestStore(indexedDB, 'held-media-reload');
    const blobs = openTestBlobs(indexedDB, 'held-media-reload-blobs');
    const ctx = testContext(store);
    runtime.current = { ctx, blobs };
    const [boardId, pictureId, figureId, imageObject, documentObject] = [uuid(), uuid(), uuid(), uuid(), uuid()];
    await createBoard(ctx, { boardId, destination: UNBOUND_DESTINATION, header: { title: 'Board' }, board: boardOf([
      { ...sticky(imageObject, 0), data: { kind: 'image', title: 'offline-image.png', outputUrl: mediaUrl(pictureId) } },
      { ...sticky(documentObject, 400), data: { kind: 'document', title: 'Report', markdown: `![Offline figure](${mediaUrl(figureId)}?docx-rel=rId1)` } },
    ]) });
    await attachBoardMedia(ctx, blobs, { boardId, mediaId: pictureId, file: new Blob(['picture'], { type: 'image/png' }), name: 'offline-image.png' });
    await attachBoardMedia(ctx, blobs, { boardId, mediaId: figureId, file: new Blob(['figure'], { type: 'image/png' }), name: 'image1.png' });

    // The network is gone: a module the board has not loaded by now cannot be fetched any more.
    for (const path of UNLOADED) vi.doMock(path, () => { throw new Error('ChunkLoadError'); });

    const replica = (await readBoard(store, boardId))!;
    const board = await hydrateBoardMedia(blobs, replica.board, replica.media);
    const dataOf = (id: string) => board.nodes.find((node) => node.id === id)!.data as CreationNodeData;
    expect(dataOf(imageObject).outputUrl).toMatch(/^blob:/);
    render(<DocumentBody id={documentObject} data={dataOf(documentObject)} />);
    expect(screen.getByRole('img', { name: 'Offline figure' }).getAttribute('src')).toMatch(/^blob:/);

    expect((await readCanvasMediaBytes(mediaUrl(figureId)))?.size).toBe('figure'.length);
    expect((await readCanvasMediaBytes(String(dataOf(imageObject).outputUrl)))?.size).toBe('picture'.length);
    store.close();
    blobs.close();
  });

  it('regression: an uploaded figure with no copy on this device is read with the workspace token', async () => {
    const url = `${privateUploadUrl('7/private/media/figure.png')}?docx-rel=rId1`;
    stream.mockResolvedValue({ ok: true, blob: async () => new Blob(['figure'], { type: 'image/png' }) });
    render(<DocumentBody id="document" data={reportOf(`![Offline figure](${url})`)} />);
    await waitFor(() => expect(screen.getByRole('img', { name: 'Offline figure' }).getAttribute('src')).toMatch(/^blob:/));
    expect(stream).toHaveBeenCalledWith('/api/brain/uploads/7/private/media/figure.png');
  });

  it('regression: an uploaded figure that cannot be fetched leaves its description', async () => {
    stream.mockRejectedValue(new TypeError('Failed to fetch'));
    const refused = privateUploadUrl('7/private/media/refused.png');
    const { container } = render(<DocumentBody id="document" data={reportOf(`![Quarterly revenue](${refused})\n\n![](${refused})`)} />);
    const figure = await screen.findByRole('img', { name: 'Quarterly revenue' });
    expect(figure.hasAttribute('src')).toBe(false);
    // One with no description has nothing to show.
    expect(container.querySelectorAll('img')).toHaveLength(1);
  });
});
