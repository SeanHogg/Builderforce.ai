// @vitest-environment jsdom
/** Before boards are merged in the workspace, it has every edit this device made of them; and a board that is back gets what it was owed. */
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ pending: new Set<string>(), busy: new Set<string>(), unsaved: new Set<string>(), maySend: true, runtime: true, listeners: new Set<() => void>() }));
const driver = vi.hoisted(() => ({ syncNow: vi.fn(), trigger: vi.fn() }));
const resend = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/localFirst/studioRuntime', () => ({
  getStudioRuntime: async () => (world.runtime ? {
    store: 'store',
    driver: { ...driver, subscribe: (listener: () => void) => { world.listeners.add(listener); return () => { world.listeners.delete(listener); }; } },
  } : undefined),
}));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardReplica', () => ({ hasPendingFor: async (_store: unknown, id: string) => world.pending.has(id) }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardSession', () => ({ activeBoardSession: (id: string) => ({ busy: () => world.busy.has(id) }) }));
vi.mock('@/domains/canvas/infrastructure/localFirst/waitingSaves', () => ({ saveWaiting: async (id: string) => { if (world.unsaved.has(id)) throw new Error('board_not_saved'); } }));
vi.mock('@/domains/canvas/infrastructure/localFirst/deletedBoardResend', () => ({ resendAfterReturn: resend }));
vi.mock('@/lib/localFirst/syncPushRole', () => ({ mayPushBoards: () => world.maySend }));
vi.mock('@/lib/pendingWork', () => ({ reportStudioFailure: report }));

import { boardsAreSent, sendAfterReturn } from './boardsSent';

const round = () => { for (const listener of [...world.listeners]) listener(); };

beforeEach(() => {
  Object.assign(world, { pending: new Set(), busy: new Set(), unsaved: new Set(), maySend: true, runtime: true, listeners: new Set() });
  for (const mock of [driver.syncNow, driver.trigger, resend, report]) mock.mockReset().mockResolvedValue(undefined);
});

it('boards with nothing waiting are not sent again', async () => {
  expect(await boardsAreSent(['a', 'b'])).toBe(true);
  expect(driver.syncNow).not.toHaveBeenCalled();
});

it('regression: an edit that waits is sent first, and both boards are waited for', async () => {
  world.pending = new Set(['a', 'b']);
  driver.syncNow.mockImplementation(async () => { world.pending.delete('a'); });
  const answer = boardsAreSent(['a', 'b'], 5_000);
  await vi.waitFor(() => expect(driver.syncNow).toHaveBeenCalledTimes(1));
  world.pending.delete('b');
  round();
  expect(await answer).toBe(true);
  expect(world.listeners.size).toBe(0);
});

it('regression: a board that is still being written counts as not sent', async () => {
  world.busy.add('b');
  expect(await boardsAreSent(['a', 'b'], 20)).toBe(false);
});

it('regression: an open board that could not save its last edit has not sent it either', async () => {
  world.unsaved.add('b');
  expect(await boardsAreSent(['a', 'b'])).toBe(false);
  expect(driver.syncNow).not.toHaveBeenCalled();
});

it('regression: what cannot be sent in time is told, and nobody listens on', async () => {
  world.pending.add('a');
  expect(await boardsAreSent(['a'], 20)).toBe(false);
  expect(world.listeners.size).toBe(0);
});

it('regression: a role that may not send is answered at once', async () => {
  world.pending.add('a');
  world.maySend = false;
  expect(await boardsAreSent(['a'])).toBe(false);
  expect(driver.syncNow).not.toHaveBeenCalled();
});

it('without a store nothing waits on this device', async () => {
  world.runtime = false;
  expect(await boardsAreSent(['a'])).toBe(true);
});

it('regression: boards that are back are sent what was refused, after the round under way', async () => {
  await sendAfterReturn(['a', 'b']);
  expect(resend.mock.calls).toEqual([['store', 'a'], ['store', 'b']]);
  expect(driver.syncNow.mock.invocationCallOrder[0]).toBeLessThan(resend.mock.invocationCallOrder[0]!);
  expect(driver.trigger).toHaveBeenCalledTimes(1);
});

it('a resend that fails is reported and does not reject', async () => {
  const broken = new Error('store');
  resend.mockRejectedValue(broken);
  await sendAfterReturn(['a']);
  expect(report).toHaveBeenCalledWith('boardsSent.afterReturn', broken);
});
