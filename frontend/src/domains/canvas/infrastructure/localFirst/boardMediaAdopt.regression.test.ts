// @vitest-environment node
/** A board that is given content naming another board's media: it gets its own copy, or the uploaded URL, before the content is written. */
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION, type EntityDestination } from '@builderforce/local-first';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { privateUploadUrl } from '@/lib/canvasMediaStore';
import type { CanvasObject } from '../../domain/canvasObject';
import { BlobQuotaError, type BlobStore } from './blobStore';
import { appendTimelineMessage, createBoard, deleteBoard, type BoardWriteContext } from './boardCommit';
import { listBoardConflicts } from './boardConflicts';
import { writeRecord } from './boardJournal';
import { attachBoardMedia } from './boardMedia';
import { adoptedMediaId, boardMediaAdopter } from './boardMediaAdopt';
import { hydrateBoardMedia, resolveMarkdownMediaUrl } from './boardMediaUrls';
import { CANVAS_OBJECT, CANVAS_TIMELINE, mediaUrl, type ObjectPayload } from './boardRecords';
import { readBoard } from './boardReplica';
import { openBoardSession } from './boardSession';
import { ACCOUNT, boardOf, openTestBlobs, openTestStore, sticky, testContext, uuid } from './boardTestkit';
import { UPLOAD_BACKOFF_BASE_MS, createMediaUploadQueue } from './mediaUploadQueue';

const reported = vi.hoisted(() => vi.fn());
const person = vi.hoisted(() => ({ user: null as { id: string } | null, workspaces: [] as string[] }));
vi.mock('@/lib/auth', async (original) => ({ ...(await original<typeof import('@/lib/auth')>()), getStoredUser: () => person.user }));
vi.mock('@/lib/localFirst/workspaceAccounts', () => ({
  accountHasWorkspaces: (_user: string, ids: string[]) => ids.every((id) => person.workspaces.includes(id)),
}));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: reported }));

const OTHER_WORKSPACE = { ...ACCOUNT, tenantId: 'tenant-2' } as const satisfies EntityDestination;
const STORAGE_KEY = 'tenant-1/private/media/figure.png';

const open: Array<{ close(): void }> = [];
beforeEach(() => { reported.mockClear(); });
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const figure = (url: string, text = ''): string => `![Chart](${url}?docx-rel=rId1)${text}`;
const documentCard = (id: string, markdown: string): CanvasObject => ({
  id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'document', title: 'Report', markdown },
});

/** Board A holds a picture; board B is empty. Both on one device. */
async function twoBoards(options: { a?: EntityDestination; b?: EntityDestination } = {}) {
  const db = `adopt-${uuid()}`;
  const store = openTestStore(indexedDB, db);
  const blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  const ctx: BoardWriteContext = { ...testContext(store), blobs, onMediaCopied: vi.fn() };
  const [boardA, boardB, cardId] = [uuid(), uuid(), uuid()];
  await createBoard(ctx, { boardId: boardA, destination: options.a ?? ACCOUNT, header: { title: 'A' } });
  await createBoard(ctx, { boardId: boardB, destination: options.b ?? ACCOUNT, header: { title: 'B' } });
  const source = await attachBoardMedia(ctx, blobs, { boardId: boardA, file: new Blob(['picture'], { type: 'image/png' }), name: 'figure.png' });
  const ownId = adoptedMediaId(boardB, source.mediaId);
  const read = async (id = boardB) => (await readBoard(store, id))!;
  return {
    db, store, blobs, ctx, boardA, boardB, cardId, source, ownId, read,
    markdown: async (id = cardId) => (await read()).board.nodes.find((node) => node.id === id)?.data.markdown,
    session: async (over: Partial<BoardWriteContext> = {}) => openBoardSession({ ...ctx, ...over }, await read()),
    drain: () => createMediaUploadQueue({
      ctx, blobs, activeTenantId: () => 'tenant-1', report: reported,
      upload: async () => ({ url: privateUploadUrl(STORAGE_KEY), storageKey: STORAGE_KEY }),
    }).drain(),
  };
}

const save = (nodes: CanvasObject[]) => ({ board: boardOf(nodes), timeline: [] });
const saying = (url: string) => ({ clientMessageId: 'm1', role: 'user' as const, body: figure(url), createdAt: '2026-11-24T12:00:00.000Z' });
/** The transcript's events waiting to be sent. */
const messageEvents = async (store: BoardWriteContext['store']) =>
  (await store.read((tx) => tx.pending())).filter((event) => event.entityType === CANVAS_TIMELINE);

describe('content pasted from another board', () => {
  it('regression: gives the board its own manifest and bytes, and a reference to them that keeps docx-rel', async () => {
    const { blobs, ctx, boardB, cardId, source, ownId, read, markdown, session } = await twoBoards();
    await (await session()).commit(save([documentCard(cardId, figure(source.url, ' text'))]));

    expect(await markdown()).toBe(figure(mediaUrl(ownId), ' text'));
    const { media } = await read();
    expect(media).toHaveLength(1);
    expect(media[0]).toMatchObject({ id: ownId, destination: ACCOUNT, payload: { boardId: boardB, name: 'figure.png', mimeType: 'image/png', status: 'local' } });
    expect(await (await blobs.get(ownId))!.text()).toBe('picture');
    expect(ctx.onMediaCopied).toHaveBeenCalledTimes(1);
    expect(reported).not.toHaveBeenCalled();
  });

  it('regression: a save repeated from a screen that still names the old media makes no second copy', async () => {
    const { blobs, cardId, source, ownId, read, markdown, session } = await twoBoards();
    const put = vi.fn(blobs.put);
    const counted: BlobStore = { ...blobs, put };
    const open1 = await session({ blobs: counted });
    await open1.commit(save([documentCard(cardId, figure(source.url))]));
    await open1.commit(save([documentCard(cardId, figure(source.url, ' more'))]));
    const reopened = await session({ blobs: counted });
    await reopened.commit(save([documentCard(cardId, figure(source.url, ' again'))]));

    expect(await markdown()).toBe(figure(mediaUrl(ownId), ' again'));
    expect((await read()).media.map((row) => row.id)).toEqual([ownId]);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('regression: the copy stands when the source board is deleted while the screen still names it', async () => {
    const { ctx, blobs, boardA, cardId, source, ownId, markdown, session } = await twoBoards();
    const opened = await session();
    await opened.commit(save([documentCard(cardId, figure(source.url))]));
    await deleteBoard(ctx, boardA);
    await blobs.delete(source.mediaId);
    await opened.commit(save([documentCard(cardId, figure(source.url, ' more'))]));

    expect(await markdown()).toBe(figure(mediaUrl(ownId), ' more'));
    expect(reported).not.toHaveBeenCalled();
  });

  it('regression: the upload of the copy sends the row it held back', async () => {
    const { store, cardId, source, markdown, session, drain } = await twoBoards();
    await (await session()).commit(save([documentCard(cardId, figure(source.url))]));
    const eventsOfCard = async () => (await store.read((tx) => tx.pending())).filter((event) => event.clientEntityId === cardId);
    expect(await eventsOfCard()).toEqual([]);

    await drain();
    expect(await markdown()).toBe(figure(privateUploadUrl(STORAGE_KEY)));
    expect(await eventsOfCard()).toHaveLength(1);
  });

  it('regression: an uploaded source is named by its URL, with no copy, before and after its board is deleted', async () => {
    const { ctx, boardA, cardId, source, read, markdown, session, drain } = await twoBoards();
    await drain();
    const opened = await session();
    await opened.commit(save([documentCard(cardId, figure(source.url))]));
    expect(await markdown()).toBe(figure(privateUploadUrl(STORAGE_KEY)));

    await deleteBoard(ctx, boardA);
    await opened.commit(save([documentCard(cardId, figure(source.url, ' more'))]));
    expect(await markdown()).toBe(figure(privateUploadUrl(STORAGE_KEY), ' more'));
    expect((await read()).media).toEqual([]);
  });

  it('regression: a message gets the board\'s own media too', async () => {
    const { source, ownId, read, session } = await twoBoards();
    await (await session()).appendMessages([{ clientMessageId: 'm1', role: 'user', body: figure(source.url), createdAt: '2026-11-24T12:00:00.000Z' }]);
    expect((await read()).timeline.map((message) => message.body)).toEqual([figure(mediaUrl(ownId))]);
  });

  it('regression: a message whose picture was uploaded just before it is stored names the upload', async () => {
    const { ctx, boardB, source, read, drain } = await twoBoards();
    const message = saying(source.url);
    const rewrite = (await boardMediaAdopter(ctx, boardB)(message))!;
    await drain();
    await appendTimelineMessage(ctx, boardB, rewrite(message));
    expect((await read()).timeline.map(({ body }) => body)).toEqual([figure(privateUploadUrl(STORAGE_KEY))]);
  });

  it('regression: a message whose copy failed is put right by the next save, and sent once its picture is uploaded', async () => {
    const { store, blobs, source, ownId, read, session, drain } = await twoBoards();
    const put = vi.fn(blobs.put).mockRejectedValueOnce(new BlobQuotaError('partition-full'));
    const opened = await session({ blobs: { ...blobs, put } });
    const state = { board: boardOf([]), timeline: [saying(source.url)] };
    const bodies = async () => (await read()).timeline.map(({ body }) => body);
    await opened.commit(state);
    expect(await bodies()).toEqual([figure(source.url)]);
    await opened.commit(state);
    expect(await bodies()).toEqual([figure(mediaUrl(ownId))]);
    expect(await messageEvents(store)).toEqual([]);

    await drain();
    expect(await bodies()).toEqual([figure(privateUploadUrl(STORAGE_KEY))]);
    expect(await messageEvents(store)).toHaveLength(1);
  });

  it('regression: a message stored before its picture\'s board uploaded it is sent by the first save', async () => {
    const { ctx, store, boardB, source, read, session, drain } = await twoBoards();
    await appendTimelineMessage(ctx, boardB, saying(source.url));
    await drain();
    expect(await messageEvents(store)).toEqual([]);

    const opened = await session();
    await opened.commit(save([]));
    expect((await read()).timeline.map(({ body }) => body)).toEqual([figure(privateUploadUrl(STORAGE_KEY))]);
    expect(await messageEvents(store)).toMatchObject([{ operation: 'create', payload: { body: figure(privateUploadUrl(STORAGE_KEY)) } }]);
    // It is done: nothing looks it up again.
    const reads = vi.spyOn(store, 'read');
    await opened.commit(save([]));
    expect(reads).not.toHaveBeenCalled();
  });

  it('regression: a sent message is never changed, and a merge that would delete its picture writes nothing', async () => {
    const { ctx, blobs, store, boardA, boardB, cardId, source, read, session, drain } = await twoBoards();
    await drain();
    await appendTimelineMessage(ctx, boardB, saying(source.url));
    expect(await messageEvents(store)).toHaveLength(1);
    const put = vi.fn(blobs.put);
    const opened = await session({ blobs: { ...blobs, put } });
    await opened.commit(save([]));
    await expect(opened.commit(save([documentCard(cardId, 'Merged')]), { mustCopyFrom: new Set([boardA]) })).rejects.toThrow('media_in_sent_message');

    const { timeline, board } = await read();
    expect(timeline.map(({ body }) => body)).toEqual([figure(source.url)]);
    expect(board.nodes).toEqual([]);
    expect(put).not.toHaveBeenCalled();
    expect(await messageEvents(store)).toHaveLength(1);
  });

  it('regression: a sent message another tab stored after this board was opened refuses the merge too', async () => {
    const { ctx, boardA, boardB, cardId, source, read, session, drain } = await twoBoards();
    await drain();
    const opened = await session();
    await appendTimelineMessage(ctx, boardB, saying(source.url));
    const merged = { ...save([documentCard(cardId, 'Merged')]), timeline: [saying(source.url)] };
    await expect(opened.commit(merged, { mustCopyFrom: new Set([boardA]) })).rejects.toThrow('media_in_sent_message');
    expect((await read()).board.nodes).toEqual([]);
  });

  it('regression: a board stored with another board\'s media is put right by its first save', async () => {
    const { ctx, store, source } = await twoBoards();
    const [boardId, cardId] = [uuid(), uuid()];
    const board = boardOf([documentCard(cardId, figure(source.url))]);
    await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Stored' }, board });
    const replica = (await readBoard(store, boardId))!;
    await openBoardSession(ctx, replica).commit({ board: replica.board, timeline: [] });
    expect((await readBoard(store, boardId))!.board.nodes[0]!.data.markdown).toBe(figure(mediaUrl(adoptedMediaId(boardId, source.mediaId))));
  });
});

describe('boards of different destinations', () => {
  it('regression: a picture of a board with no account is copied, bytes and all, to a workspace\'s board', async () => {
    const { blobs, cardId, source, ownId, read, markdown, session } = await twoBoards({ a: UNBOUND_DESTINATION });
    await (await session()).commit(save([documentCard(cardId, figure(source.url))]));
    expect(await markdown()).toBe(figure(mediaUrl(ownId)));
    expect((await read()).media[0]!.destination).toEqual(ACCOUNT);
    expect(await (await blobs.get(ownId))!.text()).toBe('picture');
  });

  it.each<{ to: string; b: EntityDestination }>([{ to: 'another workspace', b: ACCOUNT }, { to: 'a board with no account', b: UNBOUND_DESTINATION }])(
    'regression: a workspace\'s picture is not copied to $to, and that is reported',
    async ({ b }) => {
      const { cardId, source, read, markdown, session } = await twoBoards({ a: OTHER_WORKSPACE, b });
      await (await session()).commit(save([documentCard(cardId, figure(source.url))]));
      expect(await markdown()).toBe(figure(source.url));
      expect((await read()).media).toEqual([]);
      expect(reported).toHaveBeenCalledTimes(1);
    },
  );
});

describe('the same person in two workspaces', () => {
  afterEach(() => { person.user = null; person.workspaces = []; });

  it('regression: a picture pasted from their own board in another workspace is copied', async () => {
    person.user = { id: 'ada' };
    person.workspaces = [ACCOUNT.tenantId, OTHER_WORKSPACE.tenantId];
    const { cardId, source, ownId, markdown, session } = await twoBoards({ a: OTHER_WORKSPACE });
    await (await session()).commit(save([documentCard(cardId, figure(source.url))]));
    expect(await markdown()).toBe(figure(mediaUrl(ownId)));
    expect(reported).not.toHaveBeenCalled();
  });
});

describe('a picture that cannot be copied', () => {
  it('regression: missing bytes and an unknown id leave the reference, reported once each and not on every save', async () => {
    const { blobs, cardId, source, markdown, session } = await twoBoards();
    await blobs.delete(source.mediaId);
    const text = `${figure(source.url)} ${figure(mediaUrl(uuid()))}`;
    const opened = await session();
    await opened.commit(save([documentCard(cardId, text)]));
    await opened.commit(save([documentCard(cardId, `${text} more`)]));

    expect(await markdown()).toBe(`${text} more`);
    expect(reported.mock.calls.map(([where]) => where)).toEqual(['boardMediaAdopt', 'boardMediaAdopt']);
  });

  it('regression: a full device keeps the rest of the save, and the next save copies the picture once there is room', async () => {
    const { blobs, cardId, source, ownId, read, markdown, session } = await twoBoards();
    const put = vi.fn(blobs.put).mockRejectedValueOnce(new BlobQuotaError('partition-full'));
    const opened = await session({ blobs: { ...blobs, put } });
    const card = documentCard(cardId, figure(source.url, ' text'));
    const note = uuid();
    await opened.commit(save([card, sticky(note, 200, 'Kept')]));
    expect(await markdown()).toBe(figure(source.url, ' text'));
    expect((await read()).board.nodes.map((node) => node.id)).toContain(note);
    expect(reported).toHaveBeenCalledTimes(1);

    // Only the note changes: the card is put right all the same.
    await opened.commit(save([card, sticky(note, 200, 'Kept again')]));
    expect(await markdown()).toBe(figure(mediaUrl(ownId), ' text'));
  });

  it('regression: a copy that keeps failing is tried again at once, then only after a pause, unless a merge needs it', async () => {
    const { ctx, blobs, boardA, boardB, source } = await twoBoards();
    let clock = 1_000_000;
    const put = vi.fn<BlobStore['put']>().mockRejectedValue(new BlobQuotaError('partition-full'));
    const adopt = boardMediaAdopter({ ...ctx, blobs: { ...blobs, put }, now: () => new Date(clock) }, boardB, reported);
    for (let saves = 0; saves < 4; saves += 1) expect(await adopt(source.url)).toBeUndefined();
    expect(put).toHaveBeenCalledTimes(2);
    await expect(adopt(source.url, { mustCopyFrom: new Set([boardA]) })).rejects.toBeInstanceOf(BlobQuotaError);
    expect(put).toHaveBeenCalledTimes(3);

    // The third failure waits twice as long as the second.
    clock += UPLOAD_BACKOFF_BASE_MS;
    await adopt(source.url);
    expect(put).toHaveBeenCalledTimes(3);
    clock += UPLOAD_BACKOFF_BASE_MS;
    await adopt(source.url);
    expect(put).toHaveBeenCalledTimes(4);
    expect(reported).toHaveBeenCalledTimes(1);
  });
});

describe('ordering and the open page', () => {
  it('regression: a save made while the bytes are being copied is written after the one that copies them', async () => {
    const { blobs, cardId, source, ownId, markdown, session } = await twoBoards();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const get = vi.fn(async (id: string) => { await held; return blobs.get(id); });
    const opened = await session({ blobs: { ...blobs, get } });
    const done: string[] = [];
    const first = opened.commit(save([documentCard(cardId, figure(source.url, ' one'))])).then(() => { done.push('first'); });
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    const second = opened.commit(save([documentCard(cardId, figure(source.url, ' two'))])).then(() => { done.push('second'); });
    expect(opened.busy()).toBe(true);
    expect(await markdown()).toBeUndefined();
    release();
    await Promise.all([first, second]);

    expect(done).toEqual(['first', 'second']);
    expect(await markdown()).toBe(figure(mediaUrl(ownId), ' two'));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('regression: the page is told to follow the store, which shows the copy', async () => {
    const { blobs, cardId, source, ownId, read, session } = await twoBoards();
    const opened = await session();
    await opened.commit(save([documentCard(cardId, figure(source.url))]));
    const replica = await read();
    expect(opened.changedExternally(replica)).toBe(true);

    await hydrateBoardMedia(blobs, replica.board, replica.media);
    expect(resolveMarkdownMediaUrl(mediaUrl(ownId))).toMatch(/^blob:/);
    opened.rebase(replica);
    expect(opened.changedExternally(replica)).toBe(false);
    expect((await opened.commit({ board: replica.board, timeline: [] })).written).toBe(0);
  });

  it('regression: text edited in one tab does not conflict with the copy another tab just made', async () => {
    const { db, ctx, blobs, store, source } = await twoBoards();
    const [boardId, cardId] = [uuid(), uuid()];
    const stored = boardOf([documentCard(cardId, figure(source.url))]);
    await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Two tabs' }, board: stored });
    const otherStore = openTestStore(indexedDB, db);
    open.push(otherStore);
    const here = openBoardSession({ ...ctx, tabId: 'tab-1' }, (await readBoard(store, boardId))!);
    const there = openBoardSession({ ...testContext(otherStore), blobs, tabId: 'tab-2' }, (await readBoard(otherStore, boardId))!);

    await here.commit({ board: stored, timeline: [] });
    const result = await there.commit(save([documentCard(cardId, figure(source.url, ' edited'))]));
    expect(result.conflicts).toEqual([]);
    expect(await listBoardConflicts(store, boardId)).toEqual([]);
    expect((await readBoard(store, boardId))!.board.nodes[0]!.data.markdown).toBe(figure(mediaUrl(adoptedMediaId(boardId, source.mediaId)), ' edited'));
  });

  it('regression: another writer\'s row that still names an uploaded picture by its id is no conflict', async () => {
    const { ctx, blobs, store, boardB, cardId, read, session, drain } = await twoBoards();
    const own = await attachBoardMedia(ctx, blobs, { boardId: boardB, file: new Blob(['own'], { type: 'image/png' }), name: 'own.png' });
    await drain();
    const url = privateUploadUrl(STORAGE_KEY);
    await (await session({ tabId: 'tab-1' })).commit(save([documentCard(cardId, figure(url))]));
    const here = await session({ tabId: 'tab-1' });
    const { board } = await read();
    await store.transact(async (tx) => {
      const row = (await tx.get<ObjectPayload>(CANVAS_OBJECT, cardId))!;
      const payload = JSON.parse(JSON.stringify(row.payload).replaceAll(url, own.url)) as ObjectPayload;
      expect(payload).not.toEqual(row.payload);
      await writeRecord(tx, { ...ctx, tabId: 'tab-2' }, row, { entityType: CANVAS_OBJECT, id: cardId, payload, destination: row.destination, boardId: boardB });
    });

    const edited = board.nodes.map((node) => ({ ...node, data: { ...node.data, markdown: figure(url, ' edited') } }));
    expect((await here.commit(save(edited))).conflicts).toEqual([]);
    expect((await read()).board.nodes[0]!.data.markdown).toBe(figure(url, ' edited'));
  });

  it('regression: media known to be the board\'s own is looked up once', async () => {
    const { ctx, blobs, store, boardB, cardId, session } = await twoBoards();
    const own = await attachBoardMedia(ctx, blobs, { boardId: boardB, file: new Blob(['own'], { type: 'image/png' }), name: 'own.png' });
    const opened = await session();
    const read = vi.spyOn(store, 'read');
    await opened.commit(save([documentCard(cardId, figure(own.url))]));
    await opened.commit(save([documentCard(cardId, figure(own.url, ' more'))]));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('regression: a board that names no media asks the store for none', async () => {
    const { store, cardId, session } = await twoBoards();
    const opened = await session();
    const read = vi.spyOn(store, 'read');
    await opened.commit(save([documentCard(cardId, 'No pictures')]));
    expect(read).not.toHaveBeenCalled();
  });
});
