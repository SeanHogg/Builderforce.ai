// @vitest-environment jsdom
/**
 * Following the replica re-read the whole store after EVERY commit: with the 300 ms autosave, transcript
 * rows and sync rounds, that was a snapshot load per commit for each list on screen.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Runtime = { store: { subscribe: (listener: () => void) => () => void } } | undefined;

const world = vi.hoisted(() => ({
  listeners: new Set<() => void>(),
  boot: vi.fn<() => Promise<unknown>>(),
  started: true,
  report: vi.fn(async () => undefined),
  /** The retries waiting for the origin to answer. */
  waiting: new Set<() => void>(),
}));

vi.mock('./studioBoot', () => ({ whenStudioRuntimeBooted: world.boot, studioBootStarted: () => world.started }));
vi.mock('@/lib/pendingWork', () => ({ reportStudioFailure: world.report }));
vi.mock('@/lib/retryWhenReachable', () => ({ retryWhenReachable: (retry: () => void) => { world.waiting.add(retry); return () => { world.waiting.delete(retry); }; } }));

const runtime: Runtime = { store: { subscribe: (listener) => { world.listeners.add(listener); return () => { world.listeners.delete(listener); }; } } };
const commit = () => { for (const listener of [...world.listeners]) listener(); };
const newPage = async () => { vi.resetModules(); return import('./followDeviceRead'); };

let stops: Array<() => void> = [];

/** A list that has read, follows the store and has caught up; the clock is the test's from here. */
async function followed() {
  const page = await newPage();
  const read = vi.fn(async () => undefined);
  const follow = page.followDeviceRead(read);
  stops.push(follow.stop);
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  read.mockClear();
  vi.useFakeTimers();
  return { ...page, read, follow };
}

beforeEach(() => {
  world.listeners.clear();
  world.waiting.clear();
  world.started = true;
  world.report.mockClear();
  world.boot.mockReset().mockResolvedValue(runtime);
});
afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('regression: a burst of commits is one more read', async () => {
  const { read } = await followed();
  for (let n = 0; n < 50; n += 1) commit();
  expect(read).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(read).toHaveBeenCalledTimes(1);
});

it('regression: commits that never pause are still read within the maximum wait, once', async () => {
  const { read, MAX_WAIT_MS } = await followed();
  for (let waited = 0; waited < MAX_WAIT_MS; waited += 300) {
    commit();
    await vi.advanceTimersByTimeAsync(300);
  }
  expect(read).toHaveBeenCalledTimes(1);
});

it('regression: stopping while a read is waited for reads nothing', async () => {
  const { read, follow } = await followed();
  commit();
  follow.stop();
  expect(world.listeners.size).toBe(0);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(read).not.toHaveBeenCalled();
});

it('regression: a hidden tab does not read, and catches up once on return', async () => {
  const { read } = await followed();
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  commit();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(read).not.toHaveBeenCalled();

  visibility.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(read).toHaveBeenCalledTimes(1);
});

it('regression: a list whose first read came before any runtime follows the one booted later', async () => {
  let boot: (value: Runtime) => void = () => undefined;
  world.boot.mockReturnValue(new Promise((resolve) => { boot = resolve; }));
  const { followDeviceRead } = await newPage();
  const read = vi.fn(async () => undefined);
  const follow = followDeviceRead(read);
  stops.push(follow.stop);
  await follow.first;
  await vi.waitFor(() => expect(world.boot).toHaveBeenCalled());
  expect(world.listeners.size).toBe(0);

  boot(runtime);
  await vi.waitFor(() => expect(world.listeners.size).toBe(1));
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
});

it('regression: a runtime that could not be loaded is reported, and tried again when the network returns', async () => {
  const offline = new Error('chunk');
  world.boot.mockRejectedValueOnce(offline);
  const { followDeviceRead } = await newPage();
  const read = vi.fn(async () => undefined);
  stops.push(followDeviceRead(read).stop);
  await vi.waitFor(() => expect(world.report).toHaveBeenCalledWith('followDeviceRead', offline));

  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(world.listeners.size).toBe(1));
  expect(read.mock.calls.length).toBeGreaterThan(1);
});

it('a list mounted once the runtime is known follows it from before its one read', async () => {
  const { followDeviceRead } = await followed();
  const read = vi.fn(async () => { expect(world.listeners.size).toBe(2); });
  const follow = followDeviceRead(read);
  stops.push(follow.stop);
  await follow.first;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(read).toHaveBeenCalledTimes(1);
});

it('equal rows keep the array they were', async () => {
  const { keepEqual } = await newPage();
  const rows = [{ sessionId: 'a', title: 'A' }];
  expect(keepEqual(rows, [{ sessionId: 'a', title: 'A' }])).toBe(rows);
  const renamed = [{ sessionId: 'a', title: 'B' }];
  expect(keepEqual(rows, renamed)).toBe(renamed);
});

/** The origin answers: each waiting retry runs once. */
const originAnswers = () => { const retries = [...world.waiting]; world.waiting.clear(); for (const retry of retries) retry(); };

it('regression: a runtime that failed to load while the browser stayed online is tried again', async () => {
  world.boot.mockRejectedValueOnce(new Error('chunk'));
  const { followDeviceRead } = await newPage();
  const read = vi.fn(async () => undefined);
  stops.push(followDeviceRead(read).stop);
  await vi.waitFor(() => expect(world.waiting.size).toBe(1));
  originAnswers();
  await vi.waitFor(() => expect(world.listeners.size).toBe(1));
  expect(world.waiting.size).toBe(0);
});

it('regression: a read that booted no runtime is tried again while online, until one boots', async () => {
  let boot: (value: Runtime) => void = () => undefined;
  world.started = false;
  world.boot.mockReturnValue(new Promise((resolve) => { boot = resolve; }));
  const { followDeviceRead } = await newPage();
  const read = vi.fn(async () => undefined);
  stops.push(followDeviceRead(read).stop);
  await vi.waitFor(() => expect(world.waiting.size).toBe(1));
  originAnswers();
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));

  boot(runtime);
  await vi.waitFor(() => expect(world.listeners.size).toBe(1));
  expect(world.waiting.size).toBe(0);
});

it('regression: the retries are bounded, and none outlives the list', async () => {
  world.boot.mockRejectedValue(new Error('chunk'));
  const { followDeviceRead } = await newPage();
  const follow = followDeviceRead(vi.fn(async () => undefined));
  stops.push(follow.stop);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await vi.waitFor(() => expect(world.report).toHaveBeenCalledTimes(attempt));
    expect(world.waiting.size).toBe(1);
    originAnswers();
  }
  await vi.waitFor(() => expect(world.report).toHaveBeenCalledTimes(4));
  expect(world.waiting.size).toBe(0);

  const second = followDeviceRead(vi.fn(async () => undefined));
  await vi.waitFor(() => expect(world.waiting.size).toBe(1));
  second.stop();
  expect(world.waiting.size).toBe(0);
});
