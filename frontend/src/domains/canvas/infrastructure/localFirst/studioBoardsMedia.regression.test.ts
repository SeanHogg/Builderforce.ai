// @vitest-environment node
/** Pictures through the Studio's own verbs: a merge takes them along before it deletes the board they came from. */
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasObject } from '../../domain/canvasObject';
import { BlobQuotaError } from './blobStore';
import { appendTimelineMessage, createBoard, type BoardWriteContext } from './boardCommit';
import { attachBoardMedia } from './boardMedia';
import { adoptedMediaId } from './boardMediaAdopt';
import { mediaUrl } from './boardRecords';
import { readBoard } from './boardReplica';
import { boardOf, openTestBlobs, openTestStore, sticky, testContext, uuid } from './boardTestkit';
import { bindStudioBoardPorts, mergeLocalCreationSessions, writeLocalCreationSession } from './studioBoards';

vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: vi.fn() }));

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const pictured = (url: string): CanvasObject => ({
  id: uuid(), type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'document', title: 'Report', markdown: `![Chart](${url})` },
});

/** Two guest drafts: a source with one pictured document, and a target with a note. */
async function drafts() {
  const db = `merge-media-${uuid()}`;
  const store = openTestStore(indexedDB, db);
  const stored = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, stored);
  const put = vi.fn(stored.put);
  const blobs = { ...stored, put };
  const ctx: BoardWriteContext = { ...testContext(store), blobs };
  const [target, source, pictureId] = [uuid(), uuid(), uuid()];
  await createBoard(ctx, { boardId: target, destination: UNBOUND_DESTINATION, header: { title: 'Target' }, board: boardOf([sticky(uuid(), 0)]) });
  await createBoard(ctx, { boardId: source, destination: UNBOUND_DESTINATION, header: { title: 'Source' } });
  await attachBoardMedia(ctx, blobs, { boardId: source, mediaId: pictureId, file: new Blob(['picture'], { type: 'image/png' }), name: 'figure.png' });
  bindStudioBoardPorts({ runtime: async () => ({ store, ctx, blobs }), destination: () => UNBOUND_DESTINATION });
  await writeLocalCreationSession(source, { nodes: [pictured(mediaUrl(pictureId))], edges: [], timeline: [] });
  const markdownOf = async (boardId: string) => (await readBoard(store, boardId))!.board.nodes.flatMap((node) => node.data.markdown ?? []);
  return { store, blobs, put, target, source, pictureId, markdownOf };
}

describe('merging boards that hold pictures', () => {
  it('regression: the picture is copied before the source is deleted, and survives it', async () => {
    const { store, blobs, target, source, pictureId, markdownOf } = await drafts();
    const merged = await mergeLocalCreationSessions(target, [source]);

    const ownId = adoptedMediaId(target, pictureId);
    expect(await markdownOf(target)).toEqual([`![Chart](${mediaUrl(ownId)})`]);
    expect(merged?.nodes.map((node) => node.data.markdown)).toContain(`![Chart](${mediaUrl(ownId)})`);
    expect(await (await blobs.get(ownId))!.text()).toBe('picture');
    expect(await readBoard(store, source)).toBeUndefined();
    expect(await blobs.get(pictureId)).toBeUndefined();
  });

  it('regression: a copy that fails rejects the merge with both boards as they were, and a retry merges once', async () => {
    const { store, blobs, put, target, source, pictureId, markdownOf } = await drafts();
    put.mockRejectedValueOnce(new BlobQuotaError('partition-full'));
    await expect(mergeLocalCreationSessions(target, [source])).rejects.toBeInstanceOf(BlobQuotaError);

    expect((await readBoard(store, target))!.board.nodes).toHaveLength(1);
    expect(await markdownOf(source)).toEqual([`![Chart](${mediaUrl(pictureId)})`]);
    expect(await (await blobs.get(pictureId))!.text()).toBe('picture');

    await mergeLocalCreationSessions(target, [source]);
    expect(await markdownOf(target)).toHaveLength(1);
  });

  it('regression: a picture only an old message of the target names is copied before its board is deleted', async () => {
    const { store, blobs, target, source, pictureId } = await drafts();
    await writeLocalCreationSession(source, { nodes: [sticky(uuid(), 0)], edges: [], timeline: [] });
    await appendTimelineMessage(testContext(store), target, { clientMessageId: 'old', role: 'user', body: `![Chart](${mediaUrl(pictureId)})`, createdAt: '2026-11-24T12:00:00.000Z' });
    await mergeLocalCreationSessions(target, [source]);

    const ownId = adoptedMediaId(target, pictureId);
    expect((await readBoard(store, target))!.timeline.map(({ body }) => body)).toEqual([`![Chart](${mediaUrl(ownId)})`]);
    expect(await (await blobs.get(ownId))!.text()).toBe('picture');
    expect(await readBoard(store, source)).toBeUndefined();
  });

  it('regression: a source whose picture has no bytes here is kept', async () => {
    const { store, blobs, target, source, pictureId } = await drafts();
    await blobs.delete(pictureId);
    await expect(mergeLocalCreationSessions(target, [source])).rejects.toThrow('media_bytes_missing');
    expect(await readBoard(store, source)).toBeDefined();
  });
});

describe('a board first written with another board\'s picture', () => {
  it('regression: gets its own copy, in its cards and its messages', async () => {
    const { store, pictureId, markdownOf } = await drafts();
    const boardId = uuid();
    const url = mediaUrl(pictureId);
    await writeLocalCreationSession(boardId, {
      title: 'Joined', nodes: [pictured(url)], edges: [],
      timeline: [{ clientMessageId: 'm1', role: 'user', body: `![Chart](${url})`, createdAt: '2026-11-24T12:00:00.000Z' }],
    });
    const own = `![Chart](${mediaUrl(adoptedMediaId(boardId, pictureId))})`;
    expect(await markdownOf(boardId)).toEqual([own]);
    expect((await readBoard(store, boardId))!.timeline.map((message) => message.body)).toEqual([own]);
  });
});
