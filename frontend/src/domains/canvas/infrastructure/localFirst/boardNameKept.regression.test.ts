// @vitest-environment jsdom
/* regression: a name given on one device replaced, without a question, the one somebody else had given the session since. */
import { indexedDB } from 'fake-indexeddb';
import { createHttpSyncTransport, createPlatformPolicy, createSyncCoordinator } from '@builderforce/local-first';
import { afterEach, describe, expect, it } from 'vitest';
import { captureBoardConflicts, listBoardConflicts, resolveBoardConflict } from './boardConflicts';
import { readBoardHeader } from './boardHeader';
import { boardRefusal } from './boardSyncOutcome';
import { ACCOUNT, AT, createFakeBoardServer, openTestBlobs, openTestStore, sticky, testContext, uuid, type FakeBoardServer } from './boardTestkit';
import { refusedBoardCreate } from './hostDrafts';
import { bindStudioBoardPorts, updateLocalCreationSession, writeNewStudioBoard } from './studioBoards';

type Device = ReturnType<typeof device>;
type Patch = Parameters<typeof updateLocalCreationSession>[1];

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

let active: Device;
bindStudioBoardPorts({ runtime: async () => active, destination: () => ACCOUNT });

function device(deviceId: string) {
  const db = `name-kept-${uuid()}`;
  const store = openTestStore(indexedDB, db, deviceId), blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  return { deviceId, store, blobs, ctx: testContext(store, deviceId) };
}

let clock = Date.parse(AT);
/** Sends what can go, each round after the last one's waits are over; answers the titles still waiting. */
async function push({ store, deviceId }: Device, server: FakeBoardServer): Promise<unknown[]> {
  const http = createHttpSyncTransport({ fetch: server.fetch, baseUrl: 'https://api.example', headers: { authorization: 'Bearer t' } });
  const coordinator = createSyncCoordinator({
    store, deviceId, policy: createPlatformPolicy({ synchronize: true }), now: () => new Date(clock), refusedCreate: refusedBoardCreate,
    lease: { run: (_owner, work) => work() }, transport: { push: http.push, pull: async () => ({ records: [] }) },
  });
  for (let round = 0; round < 3; round += 1) {
    clock += 3_600_000;
    await coordinator.synchronize(ACCOUNT, { pull: false });
  }
  return (await store.read((tx) => tx.pending())).filter((event) => !event.deadLetter).map((event) => (event.payload as { title?: string }).title);
}

/** The person changes the header on this device, one patch after another. */
async function change(on: Device, id: string, ...patches: Patch[]) {
  active = on;
  for (const patch of patches) await updateLocalCreationSession(id, patch);
}

async function make(on: Device, id: string, notes = 0) {
  active = on;
  await writeNewStudioBoard(id, { version: 1, title: '', nodes: Array.from({ length: notes }, (_, x) => sticky(uuid(), x)), edges: [], updatedAt: AT });
}

/** One unnamed session on two devices; the first names it "Theirs", which the second has not read in (`both`: it knew the session before). */
async function namedElsewhere({ both = true, oldApi = false } = {}) {
  const server = createFakeBoardServer({ oldApi }), id = uuid();
  const [theirs, mine] = [device('device-a'), device('device-b')];
  await make(theirs, id);
  await push(theirs, server);
  if (both) { await make(mine, id); await push(mine, server); }
  const rename = async () => { await change(theirs, id, { title: 'Theirs' }); await push(theirs, server); };
  return { server, id, theirs, mine, rename, name: () => (server.entity('canvas-board', id)!.payload as { title: string }).title };
}

describe('a name given over one this device has not read', () => {
  it.each<[string, Patch[], string[]]>([
    ['behind a mode that changes nothing', [{ mode: 'chat' }, { title: 'Mine' }], ['Mine']],
    ['behind a mode', [{ mode: 'work' }, { title: 'Mine' }], ['Mine']],
    ['behind the same mode twice', [{ mode: 'work' }, { mode: 'work' }, { title: 'Mine' }], ['Mine']],
    ['alone', [{ title: 'Mine' }], ['Mine']],
    ['before another one', [{ title: 'Mine' }, { title: 'Mine2' }], ['Mine', 'Mine2']],
  ])('regression: %s waits for the person, and replaces nothing', async (_case, patches, waiting) => {
    const { server, id, mine, rename, name } = await namedElsewhere();
    await rename();
    await change(mine, id, ...patches);
    expect(await push(mine, server)).toEqual(waiting);
    expect(name()).toBe('Theirs');
    expect((await readBoardHeader(mine.store, id))!.payload.title).toBe(waiting.at(-1));
  });

  it('regression: after a mode of this device was accepted, it still waits', async () => {
    const { server, id, mine, rename, name } = await namedElsewhere();
    await rename();
    await change(mine, id, { mode: 'work' });
    expect(await push(mine, server)).toEqual([]);
    await change(mine, id, { title: 'Mine' });
    expect(await push(mine, server)).toEqual(['Mine']);
    expect(name()).toBe('Theirs');
  });

  it('regression: after this device\'s own unnamed copy with a note was accepted, it still waits', async () => {
    const { server, id, mine, rename, name } = await namedElsewhere({ both: false });
    await rename();
    await make(mine, id, 1);
    expect(await push(mine, server)).toEqual([]);
    await change(mine, id, { title: 'Mine' });
    expect(await push(mine, server)).toEqual(['Mine']);
    expect(name()).toBe('Theirs');
  });

  it('regression: behind a mode whose answer was lost, it waits once', async () => {
    const { server, id, mine, rename, name } = await namedElsewhere();
    await change(mine, id, { mode: 'chat' });
    const answer = server.fetch;
    server.fetch = async (...request) => { await answer(...request); throw new TypeError('Failed to fetch'); };
    await expect(push(mine, server)).rejects.toThrow();
    server.fetch = answer;
    await rename();
    await change(mine, id, { title: 'Mine' });
    expect(await push(mine, server)).toEqual(['Mine']);
    expect(name()).toBe('Theirs');
  });
});

describe('a folder chosen over one this device has not read', () => {
  const folder = (server: FakeBoardServer, id: string) => (server.entity('canvas-board', id)!.payload as { folder?: string }).folder;

  it.each<[string, Patch[], boolean]>([
    ['behind a mode that changes nothing', [{ mode: 'chat' }, { folder: 'Mine' }], false],
    ['behind a mode', [{ mode: 'work' }, { folder: 'Mine' }], false],
    ['after a mode was accepted', [{ mode: 'work' }, { folder: 'Mine' }], true],
    ['alone', [{ folder: 'Mine' }], false],
  ])('regression: %s waits for the person, and "Keep mine" then moves the session', async (_case, patches, between) => {
    const { server, id, mine, theirs } = await namedElsewhere();
    await change(theirs, id, { folder: 'Theirs' });
    await push(theirs, server);
    for (const patch of patches) {
      await change(mine, id, patch);
      if (between) await push(mine, server);
    }
    expect(await push(mine, server)).toHaveLength(1);
    expect(folder(server, id)).toBe('Theirs');

    await captureBoardConflicts(mine.store, server.snapshot(id));
    const [asked] = await listBoardConflicts(mine.store, id);
    await resolveBoardConflict(mine.ctx, asked!.id, 'mine');
    expect(await push(mine, server)).toEqual([]);
    expect(folder(server, id)).toBe('Mine');
  });
});

it('regression: every change says which name and folder it knew, and a creation only where it gives neither', async () => {
  const [on, id, named] = [device('device-a'), uuid(), uuid()];
  await make(on, id);
  await change(on, id, { mode: 'work' }, { title: 'Mine' }, { folder: 'Work' }, { mode: 'chat' });
  await writeNewStudioBoard(named, { version: 1, title: 'Plans', nodes: [], edges: [], updatedAt: AT });
  const sent = (await on.store.read((tx) => tx.pending())).map(({ payload }) => payload as { titleWas?: string | null; folderWas?: string | null });
  expect(sent.map(({ titleWas, folderWas }) => [titleWas, folderWas])).toEqual([[null, null], [null, null], [null, null], ['Mine', null], ['Mine', 'Work'], [undefined, undefined]]);
});

it('five changes of a header nobody else writes all arrive', async () => {
  const { server, id, mine, name } = await namedElsewhere();
  await change(mine, id, { mode: 'chat' }, { mode: 'chat' }, { title: 'P1' }, { mode: 'chat' }, { title: 'P2' });
  expect(await push(mine, server)).toEqual([]);
  expect(name()).toBe('P2');
});

it.each<[string, Patch[]]>([['one name', [{ title: 'Mine' }]], ['two names', [{ title: 'First' }, { title: 'Mine' }]]])(
  'regression: "Keep mine" over %s is sent as taking the place of the other name, and is not asked about again', async (_case, patches) => {
    const { server, id, mine, rename, name } = await namedElsewhere();
    await rename();
    await change(mine, id, ...patches);
    await push(mine, server);
    await captureBoardConflicts(mine.store, server.snapshot(id));
    const [asked] = await listBoardConflicts(mine.store, id);
    await resolveBoardConflict(mine.ctx, asked!.id, 'mine');
    expect(await push(mine, server)).toEqual([]);
    expect(name()).toBe('Mine');
    expect(await listBoardConflicts(mine.store, id)).toEqual([]);
  });

it.each([['', false], [' from before', true]])('regression: a name given to a session deleted in the workspace says it was deleted, on an API%s', async (_which, oldApi) => {
  const { server, id, mine } = await namedElsewhere({ oldApi });
  Object.assign(server.entity('canvas-board', id)!, { deleted: true, version: 2 });
  await change(mine, id, { title: 'Late' });
  await push(mine, server);
  // Asked on every change of the sync status: it never reads the whole store.
  mine.store.export = () => Promise.reject(new Error('whole_store_read'));
  expect(await boardRefusal(mine.store, id, ACCOUNT)).toBe('deleted');
  expect((await readBoardHeader(mine.store, id))!.payload.title).toBe('Late');
});
