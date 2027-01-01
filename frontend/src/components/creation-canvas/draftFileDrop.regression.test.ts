import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importCanvasFile } from '@/domains/canvas/application/ImportCanvasFile';
import { addHostDraft, isUntouchedDraft } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { openTestBlobs, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { zipFiles } from '@/lib/zipFiles';

/* regression: a file dropped on a draft before its first save had no board to be stored with, and its card said it could not be read. */

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => runtime.current }));

import { writeLocalCreationSession } from '@/lib/pendingWork';
import { boardMediaSink } from './canvasFileDrop';

const t = (key: string) => key;
const open: Array<{ close(): void }> = [];

/** This device's storage, which takes its time for every write, and a draft nothing was put on. */
function draft() {
  const db = `draft-file-drop-${uuid()}`;
  const store = openTestStore(indexedDB, db), blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  const transact = store.transact.bind(store);
  vi.spyOn(store, 'transact').mockImplementation(async (work) => {
    await new Promise((done) => setTimeout(done, 20));
    return transact(work);
  });
  runtime.current = { store, ctx: testContext(store), blobs, driver: { trigger: vi.fn() } };
  const boardId = uuid();
  addHostDraft(boardId);
  return { store, blobs, boardId };
}

const picture = () => new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });

beforeEach(() => {
  // jsdom loads no pictures and mints no object URLs.
  vi.stubGlobal('Image', class { onload?: () => void; naturalWidth = 1; naturalHeight = 1; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
  let made = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:page/${made += 1}`, revokeObjectURL: () => undefined }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const handle of open.splice(0)) handle.close();
});

it('regression: a file dropped first on an untouched draft is stored with it, and is something on the draft', async () => {
  const { store, boardId } = draft();
  const { objects } = await importCanvasFile(picture(), t, undefined, { mediaSink: boardMediaSink(boardId) });
  expect(objects[0]).toMatchObject({ kind: 'image', data: { thumbnailUrl: expect.stringMatching(/^blob:/) } });
  const board = (await readBoard(store, boardId))!;
  expect(board.header.payload).toEqual({});
  expect(board.media).toHaveLength(1);
  expect(isUntouchedDraft(boardId)).toBe(false);
});

it('regression: a file that could not be stored leaves no board, no event to send and no bytes, and the next one is stored', async () => {
  const { store, blobs, boardId } = draft();
  const { transact } = store;
  store.transact = ((work: Parameters<typeof transact>[0]) => transact(async (tx) => {
    await work(tx);
    throw new Error('disk_full');
  })) as typeof transact;
  const drop = () => boardMediaSink(boardId)(picture(), 'import');
  await expect(drop()).rejects.toThrow('disk_full');
  expect(await readBoard(store, boardId)).toBeUndefined();
  expect(await store.read((tx) => tx.pending())).toEqual([]);
  expect(await blobs.usage()).toBe(0);
  expect(isUntouchedDraft(boardId)).toBe(true);
  store.transact = transact;
  await drop();
  expect((await readBoard(store, boardId))!.media).toHaveLength(1);
});

it('regression: a file and the first save at the same moment are on one board', async () => {
  const { store, boardId } = draft();
  const note = uuid();
  const [dropped] = await Promise.all([
    importCanvasFile(picture(), t, undefined, { mediaSink: boardMediaSink(boardId) }),
    writeLocalCreationSession(boardId, { nodes: [sticky(note, 0)], edges: [], timeline: [] }),
  ]);
  expect(dropped.objects[0]).toMatchObject({ kind: 'image', data: { thumbnailUrl: expect.stringMatching(/^blob:/) } });
  const board = (await readBoard(store, boardId))!;
  expect(board.board.nodes.map(({ id }) => id)).toEqual([note]);
  expect(board.media).toHaveLength(1);
});

it('regression: a document dropped first on an untouched draft keeps its pictures', async () => {
  const { blobs, boardId } = draft();
  const figure = (n: number) => `<w:p><w:r><w:drawing><wp:docPr id="${n}" name="Figure" descr="Figure ${n}"/><a:blip r:embed="rId${n}"/></w:drawing></w:r></w:p>`;
  const report = zipFiles({
    'word/document.xml': `<w:body><w:p><w:r><w:t>Report</w:t></w:r></w:p>${figure(1)}${figure(2)}</w:body>`,
    'word/_rels/document.xml.rels': '<Relationships><Relationship Id="rId1" Target="media/image1.png"/><Relationship Id="rId2" Target="media/image2.png"/></Relationships>',
    'word/media/image1.png': 'first-bytes',
    'word/media/image2.png': 'second-figure-bytes',
  }, { level: 0 });
  const { objects } = await importCanvasFile(new File([new Uint8Array(report)], 'report.docx'), t, undefined, { mediaSink: boardMediaSink(boardId) });
  const ids = [...String(objects[0]?.data.markdown).matchAll(/media:([0-9a-f-]{36})/g)].map((match) => match[1]!);
  expect(ids).toHaveLength(2);
  const sizes = await Promise.all(ids.map(async (id) => (await blobs.get(id))?.size));
  expect(sizes).toEqual(['first-bytes'.length, 'second-figure-bytes'.length]);
});
