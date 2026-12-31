// @vitest-environment jsdom
/**
 * A board made offline whose write the page did not live to finish: `/create/new` left for the board, a full
 * page load, before a slow store had it. The board opened on screen and was on no list, so the rail had no
 * active entry. Each `import` after `resetModules` below is the next page of the same tab.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  writePrompt: vi.fn<(...args: unknown[]) => Promise<void>>(),
  writeNotes: vi.fn<(...args: unknown[]) => Promise<void>>(),
  writeStarter: vi.fn<(...args: unknown[]) => Promise<void>>(),
  list: vi.fn<() => Promise<unknown[]>>(),
  report: vi.fn(),
  storageFailure: vi.fn(),
  tenant: null as null | { id: string },
}));

vi.mock('@/lib/brain', () => ({ NEW_CHAT_MODE: 'chat' }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { list: vi.fn() } }));
vi.mock('@/lib/auth', () => ({ getStoredTenant: () => world.tenant, getStoredTenantToken: () => (world.tenant ? 'token' : null) }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => undefined }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: world.report }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (error: unknown) => { world.storageFailure(what, error); } }));
vi.mock('@/lib/creationCheckpoints', () => ({ clearLocalCheckpoints: vi.fn() }));
vi.mock('@/domains/canvas/infrastructure/localFirst/studioBoards', () => ({
  bindStudioBoardPorts: vi.fn(),
  writeSessionBoard: world.writePrompt,
  writeNotesBoard: world.writeNotes,
  writeNewStudioBoard: world.writeStarter,
  listLocalCreationSessions: world.list,
  writeLocalCreationSession: async () => undefined,
}));

const nextPage = async () => { vi.resetModules(); return import('@/lib/pendingWork'); };
/** A store that never answers in the life of the page. */
const cutOff = () => new Promise<void>(() => undefined);

beforeEach(() => {
  window.sessionStorage.clear();
  world.writePrompt.mockReset().mockResolvedValue(undefined);
  world.writeNotes.mockReset().mockResolvedValue(undefined);
  world.writeStarter.mockReset().mockResolvedValue(undefined);
  world.list.mockReset().mockResolvedValue([]);
  world.report.mockReset();
  world.storageFailure.mockReset();
  world.tenant = null;
});

it('regression: the next page writes the board, as it was asked for, before it lists the boards', async () => {
  world.writePrompt.mockImplementationOnce(cutOff);
  const boardId = (await nextPage()).createLocalCreationSession('A habit tracker', 'work', { id: 7, name: 'Apollo' });
  await vi.waitFor(() => expect(world.writePrompt).toHaveBeenCalledTimes(1));

  const page = await nextPage();
  const order: string[] = [];
  world.writePrompt.mockImplementationOnce(async () => { order.push('written'); });
  world.list.mockImplementationOnce(async () => { order.push('listed'); return []; });
  await page.listLocalCreationSessions();

  expect(order).toEqual(['written', 'listed']);
  expect(world.writePrompt).toHaveBeenLastCalledWith(boardId, 'A habit tracker', 'work', { kind: 'unbound' }, { id: 7, name: 'Apollo' });
});

it('regression: a notes board and a starter board are kept the same way', async () => {
  world.writeNotes.mockImplementationOnce(cutOff);
  const page = await nextPage();
  const notes = page.createLocalCreationBoard({ title: 'Notes', stickies: ['one'] });
  const snapshot = { version: 1 as const, title: 'Starter', nodes: [], edges: [], updatedAt: '2026-12-30T00:00:00.000Z' };
  const starter = page.createLocalStarterBoard(snapshot);
  await vi.waitFor(() => expect(world.writeNotes).toHaveBeenCalledTimes(1));

  await (await nextPage()).awaitBoardCreated();
  expect(world.writeNotes).toHaveBeenLastCalledWith(notes, { title: 'Notes', stickies: ['one'] }, { kind: 'unbound' });
  expect(world.writeStarter).toHaveBeenLastCalledWith(starter, snapshot, { kind: 'unbound' });
});

it('writes nothing again once the board was written', async () => {
  const page = await nextPage();
  page.createLocalCreationSession('Done');
  await page.awaitBoardCreated();
  await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt).toHaveBeenCalledTimes(1);
});

it('regression: a board written just before the page was left is not a failure, and its note goes', async () => {
  world.writePrompt.mockImplementationOnce(cutOff);
  (await nextPage()).createLocalCreationSession('Written already');
  await vi.waitFor(() => expect(world.writePrompt).toHaveBeenCalledTimes(1));

  world.writePrompt.mockRejectedValueOnce(Object.assign(new Error('Board already exists'), { code: 'board_exists' }));
  await (await nextPage()).awaitBoardCreated();
  expect(world.report).not.toHaveBeenCalled();
  await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt).toHaveBeenCalledTimes(2);
});

it('a write that failed is reported, and tried again by the next page', async () => {
  const failure = new Error('disk full');
  world.writePrompt.mockRejectedValueOnce(failure);
  const page = await nextPage();
  page.createLocalCreationSession('Kept');
  await page.awaitBoardCreated();
  expect(world.report.mock.calls).toEqual([['studioBoards.create', failure]]);
  await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt).toHaveBeenCalledTimes(2);
});

it('regression: a board that cannot be written is given up on after three attempts, and what it was made from is kept', async () => {
  world.writePrompt.mockRejectedValue(new Error('poison'));
  const page = await nextPage();
  const boardId = page.createLocalCreationSession('My prompt');
  await page.awaitBoardCreated();
  for (let visit = 0; visit < 4; visit += 1) await (await nextPage()).awaitBoardCreated();

  expect(world.writePrompt).toHaveBeenCalledTimes(3);
  expect(world.report).toHaveBeenCalledTimes(3);
  expect(world.report.mock.lastCall?.[1]).toMatchObject({ message: expect.stringContaining(`${boardId} given up on`) });
  expect(window.sessionStorage.getItem('builderforce:create:unwritten')).toContain('My prompt');
});

it('regression: a board given up on is tried again once the device could hold another', async () => {
  world.writePrompt.mockRejectedValue(new Error('disk full'));
  const page = await nextPage();
  page.createLocalCreationSession('First');
  await page.awaitBoardCreated();
  for (let visit = 0; visit < 3; visit += 1) await (await nextPage()).awaitBoardCreated();
  world.writePrompt.mockReset().mockResolvedValue(undefined);

  const later = await nextPage();
  later.createLocalCreationSession('Second');
  await later.awaitBoardCreated();
  await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt.mock.calls.map((call) => call[1])).toEqual(['Second', 'First']);
});

it.each([['another workspace', { id: 'B' }], ['a guest', null]])('regression: a board made in workspace A is written to A when %s is current', async (_who, current) => {
  world.tenant = { id: 'A' };
  world.writePrompt.mockImplementationOnce(cutOff);
  const boardId = (await nextPage()).createLocalCreationSession('A\'s board');
  await vi.waitFor(() => expect(world.writePrompt).toHaveBeenCalledTimes(1));

  world.tenant = current;
  await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt).toHaveBeenLastCalledWith(boardId, 'A\'s board', undefined, { kind: 'bound', tenantId: 'A' }, undefined);
});

it('regression: session storage that refuses the note is reported, and the board is written all the same', async () => {
  const quota = new Error('quota');
  const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw quota; });
  try {
    const page = await nextPage();
    const boardId = page.createLocalCreationSession('No room');
    await page.awaitBoardCreated();
    expect(world.writePrompt.mock.calls.map((call) => call[0])).toEqual([boardId]);
    await vi.waitFor(() => expect(world.storageFailure).toHaveBeenCalledWith(expect.stringContaining('builderforce:create:unwritten'), quota));
    expect(world.report).not.toHaveBeenCalled();
  } finally {
    refuse.mockRestore();
  }
});

it('regression: a store another tab holds is not an attempt', async () => {
  world.writePrompt.mockRejectedValue(new Error('local_first_store_busy'));
  const page = await nextPage();
  page.createLocalCreationSession('Patient');
  await page.awaitBoardCreated();
  for (let visit = 0; visit < 5; visit += 1) await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt).toHaveBeenCalledTimes(6);
});

it('regression: what was noted becomes a board of its own when the canvas made one under the refused id', async () => {
  world.writePrompt.mockRejectedValueOnce(new Error('disk full'));
  const page = await nextPage();
  const boardId = page.createLocalCreationSession('My prompt');
  await page.awaitBoardCreated();

  world.writePrompt.mockImplementation(async (id) => {
    if (id === boardId) throw Object.assign(new Error('Board already exists'), { code: 'board_exists' });
  });
  await (await nextPage()).awaitBoardCreated();
  const written = world.writePrompt.mock.lastCall!;
  expect(written[0]).not.toBe(boardId);
  expect(written[1]).toBe('My prompt');
  expect(window.sessionStorage.getItem('builderforce:create:unwritten')).toBeNull();

  world.writePrompt.mockClear();
  await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt).not.toHaveBeenCalled();
});

it('regression: a board given up on is tried again once the canvas could write one', async () => {
  world.writePrompt.mockRejectedValue(new Error('disk full'));
  const page = await nextPage();
  const boardId = page.createLocalCreationSession('My prompt');
  await page.awaitBoardCreated();
  for (let visit = 0; visit < 3; visit += 1) await (await nextPage()).awaitBoardCreated();
  world.writePrompt.mockReset().mockResolvedValue(undefined);

  await (await nextPage()).writeLocalCreationSession(boardId, { nodes: [], edges: [] });
  expect(world.writePrompt).not.toHaveBeenCalled();
  await (await nextPage()).awaitBoardCreated();
  expect(world.writePrompt.mock.calls.map((call) => call[1])).toEqual(['My prompt']);
});
