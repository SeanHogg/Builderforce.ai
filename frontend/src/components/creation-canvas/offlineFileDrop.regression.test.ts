import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { importCanvasFile } from '@/domains/canvas/application/ImportCanvasFile';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { openTestBlobs, openTestStore, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { zipFiles } from '@/lib/zipFiles';

/*
 * regression: the code that stores a file on this device was fetched when the first file was added. With no network that request
 * failed, so a dropped picture became a card that "could not be read", a Word figure left its document, and the bytes were gone.
 */

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => runtime.current }));

import { boardMediaSink } from './canvasFileDrop';

const MEDIA = '@/domains/canvas/infrastructure/localFirst/boardMedia';
const boardId = uuid();
const store = openTestStore(indexedDB, 'offline-file-drop');
const blobs = openTestBlobs(indexedDB, 'offline-file-drop-blobs');
const t = (key: string) => key;

beforeEach(async () => {
  runtime.current = { ctx: testContext(store), blobs, driver: { trigger: vi.fn() } };
  await createBoard(testContext(store), { boardId, destination: UNBOUND_DESTINATION, header: { title: 'Board' } });
  // jsdom loads no pictures and mints no object URLs.
  vi.stubGlobal('Image', class { onload?: () => void; naturalWidth = 1; naturalHeight = 1; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
  let made = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:page/${made += 1}`, revokeObjectURL: () => undefined }));
  // The network is gone: a module the board has not loaded by now cannot be fetched any more.
  vi.doMock(MEDIA, () => { throw new Error('ChunkLoadError'); });
});

afterEach(() => {
  vi.doUnmock(MEDIA);
  vi.unstubAllGlobals();
  store.close();
  blobs.close();
});

it('regression: a picture and a Word figure dropped with no network are held on this device', async () => {
  const options = { mediaSink: boardMediaSink(boardId) };
  const picture = await importCanvasFile(new File([new Uint8Array([1, 2, 3])], 'offline-image.png', { type: 'image/png' }), t, undefined, options);
  expect(picture.objects[0]).toMatchObject({ kind: 'image', data: { thumbnailUrl: expect.stringMatching(/^blob:/) } });

  const report = zipFiles({
    'word/document.xml': '<w:body><w:p><w:r><w:t>Offline figure report</w:t></w:r></w:p>'
      + '<w:p><w:r><w:drawing><wp:docPr id="1" name="Figure" descr="Offline figure"/><a:blip r:embed="rId1"/></w:drawing></w:r></w:p></w:body>',
    'word/_rels/document.xml.rels': '<Relationships><Relationship Id="rId1" Target="media/image1.png"/></Relationships>',
    'word/media/image1.png': 'figure-bytes',
  }, { level: 0 });
  const word = await importCanvasFile(new File([new Uint8Array(report)], 'offline-figure.docx'), t, undefined, options);
  const figure = /!\[Offline figure\]\(media:([0-9a-f-]{36})/.exec(String(word.objects[0]?.data.markdown));
  expect(figure).not.toBeNull();
  expect((await blobs.get(figure![1]!))?.size).toBe('figure-bytes'.length);
});
