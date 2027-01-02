// @vitest-environment jsdom
/** Which store a rename goes to is decided by what the device holds when it is written, over a real store. */
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBoard, updateBoardHeader } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { seedFromServer } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import type { BoardPayload } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { readBoardHeader } from '@/domains/canvas/infrastructure/localFirst/boardHeader';
import { ApiRequestError } from '@/lib/apiClient';
import { ApiTransportError } from '@/lib/errors/transportFailure';
import { PlanLimitError } from '@/lib/planLimitError';
import { ACCOUNT, openTestStore, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const world = vi.hoisted(() => ({
  runtime: undefined as unknown,
  token: 'token',
  update: vi.fn<(boardId: string, patch: { title?: string }, init?: { signal?: AbortSignal }) => Promise<unknown>>(),
}));

vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => world.runtime }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/auth', () => ({
  getStoredTenant: () => ({ id: 'tenant-1' }),
  getStoredTenantToken: () => world.token,
  AUTH_API_URL: 'https://api.example.com',
}));
// The real module otherwise: the board's modules build their API clients from it as they load.
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), creationSessionsApi: { update: world.update } }));

const { renameBoard } = await import('@/lib/canvas/renameBoard');
const { heldById, newerTitle } = await import('./heldBoardTitles');
const { studioDestination, updateLocalCreationSession } = await import('@/lib/pendingWork');

/** A workspace token whose role sends nothing. */
const VIEWER = `h.${btoa(JSON.stringify({ role: 'viewer' }))}.s`;

let store: ReturnType<typeof openTestStore>;
const hold = async (destination = studioDestination()) => {
  const boardId = uuid();
  await createBoard(testContext(store), { boardId, header: { title: 'Untitled session' }, destination });
  return boardId;
};
const titleOf = async (boardId: string) => (await readBoardHeader(store, boardId))?.payload.title;
/** A board the server had first, read in here: accepted, with nothing owed. */
const seed = async (boardId = uuid(), header: Pick<BoardPayload, 'role'> = {}) => {
  await seedFromServer(store, { id: boardId, title: 'Untitled session', revision: 1, graph: { objects: [], connections: [] }, timeline: [], ...header }, studioDestination());
  return boardId;
};
const journaledTitles = async (boardId: string) => (await store.read((tx) => tx.pending()))
  .filter((event) => event.clientEntityId === boardId)
  .map((event) => (event.payload as { title?: string }).title);

beforeEach(() => {
  store = openTestStore(indexedDB, `rename-${uuid()}`);
  world.runtime = { store, ctx: testContext(store) };
  world.token = 'token';
  world.update.mockReset().mockImplementation(async (_boardId, { title }) => ({ title }));
});
afterEach(() => store.close());

it('regression: a board the store holds is renamed there and journaled, with no request', async () => {
  const boardId = await hold();
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'device' });
  expect(await titleOf(boardId)).toBe('Named');
  expect(await journaledTitles(boardId)).toContain('Named');
  expect(world.update).not.toHaveBeenCalled();
});

it.each(['Untitled session', 'Unbenannte Sitzung'])('regression: renamed to the name of a session nobody named (%s), a board keeps the one it has, and nobody is asked', async (title) => {
  const boardId = await hold();
  await renameBoard(boardId, { title: 'Named' });
  expect(await renameBoard(boardId, { title })).toEqual({ kind: 'kept' });
  expect(await titleOf(boardId)).toBe('Named');
  expect(await renameBoard('elsewhere', { title })).toEqual({ kind: 'kept' });
  expect(world.update).not.toHaveBeenCalled();
});

it('regression: a board nobody named takes the name the server took, and no name given here counts as none', async () => {
  world.token = VIEWER;
  const boardId = uuid();
  await seedFromServer(store, { id: boardId, title: '', revision: 1, graph: { objects: [], connections: [] }, timeline: [] }, studioDestination());
  expect(await titleOf(boardId)).toBeUndefined();
  await updateLocalCreationSession(boardId, { mode: 'work' });
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'server' });
  expect(await titleOf(boardId)).toBe('Named');
});

it('regression: of two copies of a name, one without any never replaces the other', () => {
  const session = { id: 'b1', title: 'Budget', lastActivityAt: '2026-12-30T00:00:00.000Z' };
  const held = (title: string) => heldById([{ sessionId: 'b1', title, updatedAt: '2026-12-31T00:00:00.000Z' }]);
  expect(newerTitle(session, held(''))).toBe('Budget');
  expect(newerTitle(session, held('Plans'))).toBe('Plans');
});

it('a guest\'s board is renamed on the device too', async () => {
  const boardId = await hold(UNBOUND_DESTINATION);
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'device' });
  expect(await titleOf(boardId)).toBe('Named');
});

it('regression: a board the device does not hold is renamed on the server', async () => {
  expect(await renameBoard('elsewhere', { title: 'Named' })).toEqual({ kind: 'server' });
  // With a deadline: a request that hangs must end.
  expect(world.update).toHaveBeenCalledWith('elsewhere', { title: 'Named' }, { signal: expect.any(AbortSignal) });
});

it('regression: with no storage on this device the server is asked, not nobody', async () => {
  world.runtime = undefined;
  expect(await renameBoard('board', { title: 'Named' })).toEqual({ kind: 'server' });
});

it('regression: another workspace\'s copy is not written, since its journal is not sent for this one', async () => {
  const boardId = await hold({ ...ACCOUNT, tenantId: 'tenant-2' });
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'server' });
  expect(await titleOf(boardId)).toBe('Untitled session');
});

it('regression: a name the server does not take is said to be refused, with its reason', async () => {
  const error = new ApiRequestError('Session not found or not editable', 404);
  world.update.mockRejectedValue(error);
  expect(await renameBoard('elsewhere', { title: 'Named' })).toEqual({ kind: 'refused', error });
});

it('a device write that fails rejects, and is not sent round it', async () => {
  const boardId = await hold();
  const failure = new Error('disk full');
  vi.spyOn(store, 'transact').mockRejectedValue(failure);
  await expect(renameBoard(boardId, { title: 'Named' })).rejects.toBe(failure);
  expect(world.update).not.toHaveBeenCalled();
});

it('regression: a request that got no answer rejects, so the name is kept for the next page', async () => {
  const unanswered = new ApiTransportError('unreachable', '/api/creation-sessions/elsewhere', 'PATCH');
  world.update.mockRejectedValue(unanswered);
  await expect(renameBoard('elsewhere', { title: 'Named' })).rejects.toBe(unanswered);
});

it('regression: a copy read in with the old name while the request was out takes the new one, and sends nothing', async () => {
  const boardId = uuid();
  world.update.mockImplementation(async (_boardId, { title }) => { await seed(boardId); return { title }; });
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'server' });
  expect(await titleOf(boardId)).toBe('Named');
  expect(await journaledTitles(boardId)).toEqual([]);
});

it('regression: a newer rename waiting on the device is not replaced by the name the server just took', async () => {
  const boardId = uuid();
  world.update.mockImplementationOnce(async (_boardId, { title }) => {
    await seed(boardId);
    await renameBoard(boardId, { title: 'Newer' });
    return { title };
  });
  await renameBoard(boardId, { title: 'Named' });
  expect(await titleOf(boardId)).toBe('Newer');
  expect(await journaledTitles(boardId)).toEqual(['Newer']);
});

it.each(['viewer', 'commenter'] as const)('regression: a %s\'s rename is asked of the server, which refuses it at once', async (role) => {
  const boardId = await seed(uuid(), { role });
  const error = new ApiRequestError('Session not found or not editable', 404);
  world.update.mockRejectedValue(error);
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'refused', error });
  expect(await titleOf(boardId)).toBe('Untitled session');
  expect(await journaledTitles(boardId)).toEqual([]);
});

it('an editor\'s rename of a board read in from the server stays on the device', async () => {
  const boardId = await seed(uuid(), { role: 'editor' });
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'device' });
  expect(await journaledTitles(boardId)).toEqual(['Named']);
});

it('regression: a workspace role that sends nothing asks the server for its boards, and names its own here', async () => {
  world.token = VIEWER;
  expect(await renameBoard(await seed(), { title: 'Named' })).toEqual({ kind: 'server' });
  expect(await renameBoard(await hold(), { title: 'Named' })).toEqual({ kind: 'device' });
});

it.each([['takes', false], ['refuses', true]])('regression: a second name is sent only once the server %s the first', async (_what, refused) => {
  let settle: () => void = () => undefined;
  world.update.mockImplementationOnce((_boardId, { title }) => new Promise((resolve, reject) => {
    settle = () => (refused ? reject(new ApiRequestError('no', 404)) : resolve({ title }));
  }));
  const first = renameBoard('elsewhere', { title: 'First' });
  const second = renameBoard('elsewhere', { title: 'Second' });
  await vi.waitFor(() => expect(world.update).toHaveBeenCalledTimes(1));
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  expect(world.update).toHaveBeenCalledTimes(1);
  settle();
  expect((await first).kind).toBe(refused ? 'refused' : 'server');
  expect(await second).toEqual({ kind: 'server' });
  expect(world.update.mock.calls.map(([, patch]) => patch.title)).toEqual(['First', 'Second']);
});

it.each([401, 408, 429, 503])('regression: a %i is no answer about the name, so it rejects and the name is kept', async (status) => {
  const error = new ApiRequestError('Not now', status);
  world.update.mockRejectedValue(error);
  await expect(renameBoard('elsewhere', { title: 'Named' })).rejects.toBe(error);
});

it('regression: terms to accept first are no answer about the name, unlike another 428', async () => {
  const gate = new ApiRequestError('Accept the terms', 428, 'TERMS_ACCEPTANCE_REQUIRED');
  world.update.mockRejectedValueOnce(gate);
  await expect(renameBoard('elsewhere', { title: 'Named' })).rejects.toBe(gate);
  const error = new ApiRequestError('Missing key', 428);
  world.update.mockRejectedValueOnce(error);
  expect(await renameBoard('elsewhere', { title: 'Named' })).toEqual({ kind: 'refused', error });
});

it.each([
  ['the deadline', new DOMException('The operation timed out.', 'TimeoutError')],
  ['a dropped connection', new TypeError('network error')],
  ['a half-sent body', new SyntaxError('Unexpected end of JSON input')],
])('regression: an answer cut off by %s is none either', async (_what, cutOff) => {
  world.update.mockRejectedValue(cutOff);
  await expect(renameBoard('elsewhere', { title: 'Named' })).rejects.toBe(cutOff);
});

it('regression: a plan limit is an answer, so the name is not sent again on every page', async () => {
  const error = new PlanLimitError({ error: 'Upgrade required' });
  world.update.mockRejectedValue(error);
  expect(await renameBoard('elsewhere', { title: 'Named' })).toEqual({ kind: 'refused', error });
});

it('regression: a board whose request hangs does not hold up another\'s', async () => {
  let settle: () => void = () => undefined;
  world.update.mockImplementationOnce((_boardId, { title }) => new Promise((resolve) => { settle = () => resolve({ title }); }));
  const hanging = renameBoard('slow', { title: 'First' });
  await vi.waitFor(() => expect(world.update).toHaveBeenCalledTimes(1));
  expect(await renameBoard('elsewhere', { title: 'Named' })).toEqual({ kind: 'server' });
  settle();
  expect(await hanging).toEqual({ kind: 'server' });
});

it('regression: an unsent change of another kind does not keep the old name on the device', async () => {
  world.token = VIEWER;
  const boardId = await seed();
  await updateLocalCreationSession(boardId, { mode: 'work' });
  expect(await journaledTitles(boardId)).toHaveLength(1);
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'server' });
  expect((await readBoardHeader(store, boardId))?.payload).toMatchObject({ title: 'Named', mode: 'work' });
});

it('regression: another name given on the device during the request stays', async () => {
  world.token = VIEWER;
  const boardId = await seed();
  world.update.mockImplementation(async (_boardId, { title }) => {
    await updateBoardHeader(testContext(store), boardId, { title: 'Newer' });
    return { title };
  });
  expect(await renameBoard(boardId, { title: 'Named' })).toEqual({ kind: 'server' });
  expect(await titleOf(boardId)).toBe('Newer');
});

it('regression: the name of a workspace\'s board is taken away by the server, and the device\'s copy has none then', async () => {
  const boardId = await seed();
  await updateBoardHeader(testContext(store), boardId, { title: 'Named' });
  world.update.mockResolvedValueOnce({ title: 'Untitled session' });
  expect(await renameBoard(boardId, { title: null })).toEqual({ kind: 'server' });
  expect(world.update.mock.calls.map(([id, patch]) => [id, patch])).toEqual([[boardId, { title: null }]]);
  expect(await titleOf(boardId)).toBe('Untitled session');
});

it('regression: the name of a draft is taken away on the device', async () => {
  const boardId = await hold(UNBOUND_DESTINATION);
  await updateBoardHeader(testContext(store), boardId, { title: 'Named' });
  expect(await renameBoard(boardId, { title: null })).toEqual({ kind: 'device' });
  expect(await titleOf(boardId)).toBeUndefined();
  expect(world.update).not.toHaveBeenCalled();
});

it('regression: of two names asked for one after another the device ends with the last, with another change between', async () => {
  world.token = VIEWER;
  const boardId = await seed();
  let settle: () => void = () => undefined;
  world.update.mockImplementationOnce((_boardId, { title }) => new Promise((resolve) => { settle = () => resolve({ title }); }));
  const first = renameBoard(boardId, { title: 'First' });
  await vi.waitFor(() => expect(world.update).toHaveBeenCalledTimes(1));
  const second = renameBoard(boardId, { title: 'Second' });
  await updateLocalCreationSession(boardId, { mode: 'work' });
  settle();
  expect([await first, await second]).toEqual([{ kind: 'server' }, { kind: 'server' }]);
  expect(await titleOf(boardId)).toBe('Second');
});
