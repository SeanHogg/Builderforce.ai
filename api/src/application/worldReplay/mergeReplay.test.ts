import { describe, expect, it } from 'vitest';
import { mergeLanes, toEvents } from './mergeReplay';
import { decodeCursor, encodeCursor, instantOf, microsOf, msOf, windowAfter } from './replayKeyset';
import type { LaneRead, ReplayActor, ReplayRecord } from './replayModel';
import { parseReplayRange, REPLAY_MAX_RANGE_MS } from './readWorldReplay';

const second = (n: number, micros = '000000') => `2026-12-30T09:00:${String(n).padStart(2, '0')}.${micros}`;
const agent: ReplayActor = { kind: 'agent', ref: 'agent-7' };
const record = (id: string, at: string, actor = agent): ReplayRecord => ({ at, id, actor, bodies: (agentId) => [{ type: 'agent.tool', agentId, tool: id, phase: 'end' }] });
const lane = (...records: ReplayRecord[]): LaneRead => ({ records });
const END = second(59);

describe('mergeLanes', () => {
  it('orders by instant to the microsecond, then by lane', () => {
    const { records } = mergeLanes([lane(record('b', second(1, '000200'))), lane(record('a', second(1, '000100')), record('c', second(1, '000200')))], 10, END);
    expect(records.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });

  it('a full page ends at its last record; the rest waits for the next', () => {
    const merged = mergeLanes([lane(record('1', second(1)), record('2', second(2))), lane(record('3', second(3)))], 2, END);
    expect(merged).toMatchObject({ next: { at: second(2), lane: 0, id: '2' }, more: true });
    expect(merged.records).toHaveLength(2);
  });

  it('everything read ends at the horizon', () => {
    expect(mergeLanes([lane(record('1', second(1)))], 2, END)).toMatchObject({ next: { at: END, lane: -1, id: '' }, more: false });
  });

  it('a lane complete only to an earlier instant holds the others back to it, and the page goes on from there', () => {
    const merged = mergeLanes([{ records: [record('1', second(1))], completeBefore: second(5) }, lane(record('9', second(9)))], 10, END);
    expect(merged.records.map(({ id }) => id)).toEqual(['1']);
    expect(merged).toMatchObject({ next: { at: second(5), lane: -1 }, more: true });
  });
});

describe('toEvents', () => {
  const names = new Map([['agent-7', 'Bob']]);

  it('numbers every event higher than the last, also within one microsecond', () => {
    const { events, seq } = toEvents('s', [record('1', second(1)), record('2', second(1)), record('3', second(2))], names, 0);
    const own = events.filter((event) => event.stream === 's');
    expect(own.map((event) => event.seq)).toEqual([microsOf(second(1)), microsOf(second(1)) + 1, microsOf(second(2))]);
    expect(seq).toBe(microsOf(second(2)));
    expect(own[0]!.ts).toBe(msOf(second(1)));
  });

  it('a record has the same seq on a page of its own as on a longer one', () => {
    const records = [record('1', second(1)), record('2', second(1)), record('3', second(1))];
    const whole = toEvents('s', records, names, 0).events.filter((event) => event.stream === 's');
    const head = toEvents('s', records.slice(0, 1), names, 0);
    const rest = toEvents('s', records.slice(1), names, head.seq).events.filter((event) => event.stream === 's');
    expect(rest).toEqual(whole.slice(1));
  });

  it('an actor joins once per page, by name, before their first event', () => {
    const { events } = toEvents('s', [record('1', second(1)), record('2', second(2))], names, 0);
    expect(events.map((event) => event.type)).toEqual(['agent.joined', 'agent.tool', 'agent.tool']);
    expect(events[0]).toMatchObject({ agentId: 'agent-7', name: 'Bob' });
  });
});

describe('the cursor', () => {
  const range = { from: msOf(second(0)), to: msOf(END) };
  const cursor = { at: second(3, '000123'), lane: 0, id: '42', seq: 7 };

  it('reads back as it was written', () => {
    expect(decodeCursor(encodeCursor(cursor), ['integer'], range)).toEqual(cursor);
  });

  it.each([
    ['not base64', '%%%'],
    ['not a cursor', encodeCursor({ ...cursor, at: 'yesterday' })],
    ['outside the range', encodeCursor({ ...cursor, at: instantOf(range.to + 1) })],
    ['a lane there is not', encodeCursor({ ...cursor, lane: 1 })],
    ['an id of another type', encodeCursor({ ...cursor, id: '1; DROP TABLE tasks' })],
    ['an id too large to cast', encodeCursor({ ...cursor, id: '9999999999' })],
    ['a day the calendar does not have', encodeCursor({ ...cursor, at: '2026-02-30T09:00:00.000000' })],
  ])('refuses %s', (_why, raw) => {
    // A range of over a year, so that only what each case names is wrong with it.
    expect(() => decodeCursor(raw, ['integer'], { from: range.from - 400 * 86_400_000, to: range.to })).toThrow('Invalid request');
  });

  it('gives each lane its own place to begin', () => {
    expect([0, 1, 2].map((index) => windowAfter({ ...cursor, lane: 1 }, index, END, 5).from)).toEqual(['after', { afterId: '42' }, 'at']);
  });
});

describe('parseReplayRange', () => {
  it('takes two times and bounds the page size', () => {
    expect(parseReplayRange({ from: '1000', to: '2000', limit: '99999' })).toEqual({ from: 1000, to: 2000, limit: 1000, cursor: undefined });
  });

  it.each([
    ['no range', {}],
    ['a word', { from: 'yesterday', to: '2000' }],
    ['an end before the start', { from: '2000', to: '1000' }],
    ['more than 31 days', { from: '0', to: String(REPLAY_MAX_RANGE_MS + 1) }],
  ])('refuses %s', (_why, input) => {
    expect(() => parseReplayRange(input)).toThrow('Invalid request');
  });
});
