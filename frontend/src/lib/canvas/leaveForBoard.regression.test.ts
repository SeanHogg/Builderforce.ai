// @vitest-environment jsdom
/**
 * Offline, a navigation is a full page load: one that began before the new board was written cut the write
 * off, and the person landed on a board that did not exist. Run over the real creation tracker.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ write: vi.fn<(boardId: string) => Promise<void>>(), report: vi.fn() }));

vi.mock('@/lib/brain', () => ({ NEW_CHAT_MODE: 'chat' }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { list: vi.fn() } }));
vi.mock('@/lib/auth', () => ({ getStoredTenant: () => null, getStoredTenantToken: () => null }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => undefined }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: world.report }));
vi.mock('@/lib/creationCheckpoints', () => ({ clearLocalCheckpoints: vi.fn() }));
vi.mock('@/domains/canvas/infrastructure/localFirst/studioBoards', () => ({ bindStudioBoardPorts: vi.fn(), writeSessionBoard: world.write }));

const { createLocalCreationSession } = await import('@/lib/pendingWork');
const { BOARD_WRITE_WAIT_MS, leaveForBoard } = await import('./leaveForBoard');

beforeEach(() => { world.write.mockReset().mockResolvedValue(undefined); world.report.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

it('goes at once when nothing is still being written', () => {
  const go = vi.fn();
  void leaveForBoard('held-already', go);
  expect(go).toHaveBeenCalledWith('held-already');
});

it('regression: goes only once the board is written', async () => {
  let written: () => void = () => undefined;
  world.write.mockReturnValueOnce(new Promise((resolve) => { written = resolve; }));
  const go = vi.fn();
  const boardId = createLocalCreationSession('A habit tracker');
  const left = leaveForBoard(boardId, go);
  await vi.waitFor(() => expect(world.write).toHaveBeenCalled());
  expect(go).not.toHaveBeenCalled();
  written();
  await left;
  expect(go).toHaveBeenCalledWith(boardId);
});

it('goes after a write that failed, which its creator reported', async () => {
  const failure = new Error('disk full');
  world.write.mockRejectedValueOnce(failure);
  const go = vi.fn();
  await leaveForBoard(createLocalCreationSession(''), go);
  expect(go).toHaveBeenCalledTimes(1);
  expect(world.report.mock.calls).toEqual([['studioBoards.create', failure]]);
});

it('regression: a failure that could not be reported either is not lost, and the next board is still written', async () => {
  world.write.mockRejectedValueOnce(new Error('disk full'));
  const unreported = new Error('chunk unreachable');
  world.report.mockImplementationOnce(() => { throw unreported; });
  const go = vi.fn();
  await leaveForBoard(createLocalCreationSession(''), go);
  expect(go).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(world.report).toHaveBeenLastCalledWith('leaveForBoard.wait', unreported));

  const next = createLocalCreationSession('');
  await leaveForBoard(next, go);
  expect(world.write.mock.lastCall?.[0]).toBe(next);
  expect(go).toHaveBeenLastCalledWith(next);
});

it('regression: one board\'s failure does not end the wait for another still being written', async () => {
  // The first fails and cannot be reported either, which is the only way its tracked creation rejects.
  world.write.mockRejectedValueOnce(new Error('disk full'));
  world.report.mockImplementationOnce(() => { throw new Error('chunk unreachable'); });
  let written: () => void = () => undefined;
  world.write.mockReturnValueOnce(new Promise((resolve) => { written = resolve; }));
  const go = vi.fn();
  createLocalCreationSession('first');
  const second = createLocalCreationSession('second');
  const left = leaveForBoard(second, go);
  await vi.waitFor(() => expect(world.write).toHaveBeenCalledTimes(2));
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  expect(go).not.toHaveBeenCalled();
  written();
  await left;
  expect(go).toHaveBeenCalledWith(second);
});

it.each([
  ['/create/new?prompt=x&legacy=1', '/create/new?prompt=x', true],
  ['/create', '/settings', false],
  ['/create/local?board=a', '/create/local?board=b', false],
  ['/dashboard', '/dashboard?tab=workforce', false],
  ['/create/new?compare=1&model=a&model=b', '/create/new?compare=1&model=a&model=b', true],
  ['/create/new?compare=1&model=a&model=b', '/create/new?compare=1&model=a&model=c', false],
  ['/insights?site=1', '/insights?site=1&panel=page%3A%252Fhome&t=4&follow=1', true],
  ['/insights?panel=page%3Aa', '/insights?panel=page%3Ab', true],
])('regression: pressed on %s and now on %s, the board opens: %s', async (from, now, goes) => {
  window.history.replaceState(null, '', from);
  let written: () => void = () => undefined;
  world.write.mockReturnValueOnce(new Promise((resolve) => { written = resolve; }));
  const go = vi.fn();
  const left = leaveForBoard(createLocalCreationSession(''), go);
  await vi.waitFor(() => expect(world.write).toHaveBeenCalled());
  window.history.replaceState(null, '', now);
  written();
  await expect(left).resolves.toBe(goes);
  expect(go).toHaveBeenCalledTimes(goes ? 1 : 0);
});

it('rejects when the creator does, without navigating', async () => {
  const go = vi.fn();
  await expect(leaveForBoard(Promise.reject(new Error('Invalid starter kit.')), go)).rejects.toThrow('Invalid starter kit.');
  expect(go).not.toHaveBeenCalled();
});

// Last: creations run one after another, so nothing is written behind this one.
it('regression: a write that never settles holds the person no longer than the bound, and is reported', async () => {
  vi.useFakeTimers();
  world.write.mockReturnValueOnce(new Promise(() => undefined));
  const go = vi.fn();
  const left = leaveForBoard(createLocalCreationSession(''), go);
  await vi.advanceTimersByTimeAsync(BOARD_WRITE_WAIT_MS - 1);
  expect(go).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await left;
  expect(go).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
  await vi.waitFor(() => expect(world.report).toHaveBeenCalledWith('leaveForBoard.wait', expect.objectContaining({ name: 'TimeoutError' })));
});
