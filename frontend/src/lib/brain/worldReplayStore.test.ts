import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION, type ProtocolEvent, type WorldReplayPage } from '@builderforce/agent-world';
import type { WorldReplayQuery } from '../worldReplayApi';
import { createWorldReplayStore } from './worldReplayStore';

const DAY = 86_400_000;
const MORNING = 100 * DAY;
const joined = (seq: number): ProtocolEvent => ({ type: 'agent.joined', agentId: `a${seq}`, role: 'x', source: 'workforce', v: PROTOCOL_VERSION, seq, ts: MORNING + seq, stream: 's' });
const page = (through: number, more: boolean, ...events: ProtocolEvent[]): WorldReplayPage => ({ from: MORNING, to: MORNING + DAY, through, more, cursor: `c${through - MORNING}`, events, sources: [], days: [] });
/** Every pending promise step taken. */
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('the recorded days', () => {
  it('asking never answers during the call: the day is read afterwards and told', async () => {
    const read = vi.fn(async () => page(MORNING + DAY, false, joined(1)));
    const store = createWorldReplayStore(read, () => MORNING + 5 * DAY);
    const heard = vi.fn();
    store.subscribe(heard);
    expect(store.day(MORNING + 10)).toMatchObject({ events: [], loading: false });
    expect(read).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
    await settle();
    expect(read).toHaveBeenCalledExactlyOnceWith({ from: MORNING, to: MORNING + DAY });
    expect(store.day(MORNING + 10)).toMatchObject({ loading: false, through: MORNING + DAY });
    expect(store.day(MORNING + 10).events).toHaveLength(1);
    expect(heard).toHaveBeenCalled();
  });

  it('reads only as far into the day as somebody looked, and on from there', async () => {
    const pages: Record<string, WorldReplayPage> = {
      '': page(MORNING + 100, true, joined(1)), c100: page(MORNING + 200, true, joined(150)), c200: page(MORNING + DAY, false, joined(250)),
    };
    const read = vi.fn(async ({ cursor }: WorldReplayQuery) => pages[cursor ?? '']!);
    const store = createWorldReplayStore(read, () => MORNING + 5 * DAY);
    store.day(MORNING + 50);
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    store.day(MORNING + 300);
    await settle();
    expect(read.mock.calls.map(([query]) => query.cursor)).toEqual([undefined, 'c100', 'c200']);
    expect(store.day(MORNING + 300).events.map((event) => event.seq)).toEqual([1, 150, 250]);
    store.day(MORNING + 300);
    await settle();
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('looking many times while it reads asks once', async () => {
    const read = vi.fn(async () => page(MORNING + DAY, false));
    const store = createWorldReplayStore(read, () => MORNING + 5 * DAY);
    for (let i = 0; i < 5; i++) store.day(MORNING + i);
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('a day that reaches the present is read on, but not at every look', async () => {
    let now = MORNING + 1_000;
    const read = vi.fn(async () => page(now, false));
    const store = createWorldReplayStore(read, () => now);
    store.day(now);
    await settle();
    store.day(now);
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    now += 20_000;
    store.day(now);
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('a read that failed is shown, left alone for a while, then tried again', async () => {
    let now = MORNING + 5 * DAY;
    const read = vi.fn<(query: WorldReplayQuery) => Promise<WorldReplayPage>>()
      .mockRejectedValueOnce(new Error('down')).mockResolvedValue(page(MORNING + DAY, false, joined(1)));
    const store = createWorldReplayStore(read, () => now);
    store.day(MORNING);
    await settle();
    expect(store.day(MORNING)).toMatchObject({ loading: false, error: new Error('down') });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    now += 6_000;
    store.day(MORNING);
    await settle();
    expect(store.day(MORNING).error).toBeUndefined();
    expect(store.day(MORNING).events).toHaveLength(1);
  });

  it('reads a range a day at a time, says it is loading until all of it is there, and keeps all of it', async () => {
    const read = vi.fn(async ({ from, to }: WorldReplayQuery) => ({ ...page(to, false), from, to }));
    const store = createWorldReplayStore(read, () => MORNING + 50 * DAY);
    const range = () => store.range(MORNING + DAY / 2, MORNING + 7.5 * DAY);
    expect(range().map(({ from, loading }) => [from, loading])).toEqual(Array.from({ length: 8 }, (_, i) => [MORNING + i * DAY, true]));
    expect(range()).toHaveLength(8);
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 8; i++) { range(); await settle(); }
    expect(range().every(({ loading }) => !loading)).toBe(true);
    expect(read).toHaveBeenCalledTimes(8);
  });

  it('a day of a range that failed does not stop the others, and is read again when asked', async () => {
    const read = vi.fn<(query: WorldReplayQuery) => Promise<WorldReplayPage>>(async ({ to }) => page(to, false)).mockRejectedValueOnce(new Error('down'));
    const store = createWorldReplayStore(read, () => MORNING + 50 * DAY);
    const range = () => store.range(MORNING, MORNING + 2 * DAY);
    for (let i = 0; i < 3; i++) { range(); await settle(); }
    expect(range().map(({ error, loading }) => [!!error, loading])).toEqual([[true, false], [false, false]]);
    store.retry();
    range();
    await settle();
    expect(range().some(({ error }) => error)).toBe(false);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('regression: a day dropped and looked at again during its first read is written by the second read only', async () => {
    const answers: Array<(answer: WorldReplayPage) => void> = [];
    const read = vi.fn(({ from, to }: WorldReplayQuery) => (from === MORNING
      ? new Promise<WorldReplayPage>((resolve) => { answers.push(resolve); })
      : Promise.resolve({ ...page(to, false), from, to })));
    const store = createWorldReplayStore(read, () => MORNING + 50 * DAY);
    for (let i = 0; i < 5; i++) { store.day(MORNING + i * DAY); await settle(); }
    store.day(MORNING);
    await settle();
    expect(answers).toHaveLength(2);
    answers[0]!(page(MORNING + DAY, false, joined(1)));
    await settle();
    expect(store.day(MORNING)).toMatchObject({ events: [], loading: true });
    answers[1]!(page(MORNING + DAY, false, joined(2)));
    await settle();
    expect(store.day(MORNING).events.map((event) => event.seq)).toEqual([2]);
    expect(store.day(MORNING).loading).toBe(false);
  });

  it('keeps the days looked at last', async () => {
    const read = vi.fn(async ({ from, to }: WorldReplayQuery) => ({ ...page(to, false), from, to }));
    const store = createWorldReplayStore(read, () => MORNING + 50 * DAY);
    for (let i = 0; i < 5; i++) { store.day(MORNING + i * DAY); await settle(); }
    store.day(MORNING + 4 * DAY);
    await settle();
    expect(read).toHaveBeenCalledTimes(5);
    store.day(MORNING);
    await settle();
    expect(read).toHaveBeenCalledTimes(6);
  });
});
