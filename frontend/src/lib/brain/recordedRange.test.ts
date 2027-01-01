import { expect, it } from 'vitest';
import { PROTOCOL_VERSION, type ProtocolEvent, type WorldReplaySource } from '@builderforce/agent-world';
import { recordedRange } from './recordedRange';
import type { ReplayDayWindow } from './worldReplayStore';

const DAY = 86_400_000;
const idle = (seq: number, ts: number, agentId = 'a'): ProtocolEvent => ({ type: 'agent.status', agentId, state: 'idle', v: PROTOCOL_VERSION, seq, ts, stream: 's' });
const source = (more: Partial<WorldReplaySource> = {}): WorldReplaySource => ({ id: 'tools', open: true, detailFrom: null, pathsFrom: null, ...more });
const dayOf = (from: number, more: Partial<ReplayDayWindow> = {}): ReplayDayWindow => ({ from, events: [], through: from + DAY, sources: [source()], days: [], loading: false, ...more });
const total = (day: string, firstAt: number, lastAt: number) => ({ day, source: 'tools' as const, agentId: 'a', name: 'Ada', tool: 'read_file', calls: 3, firstAt, lastAt });

it('a range is its days in order, each moment once, without what a day opens with or what is outside the range', () => {
  const days = [dayOf(0, { events: [idle(1, 0), idle(2, 10), idle(3, 10), idle(4, 10, 'b'), idle(5, 20)] }), dayOf(DAY, { events: [idle(1, DAY), idle(2, DAY + 5), idle(3, DAY + 50)] })];
  expect(recordedRange(days, { from: 5, to: DAY + 50 })).toEqual({
    moments: [{ agentId: 'a', ts: 10 }, { agentId: 'b', ts: 10 }, { agentId: 'a', ts: 20 }, { agentId: 'a', ts: DAY + 5 }],
    totals: [], partial: false, loading: false, failed: false,
  });
});

it('says where detail begins only when part of the range is before it, and never for a source the viewer may not read', () => {
  const days = [dayOf(0, { sources: [source({ detailFrom: 400 }), source({ id: 'tasks' }), source({ id: 'commits', open: false, detailFrom: 900 })], days: [total('1970-01-01', 100, 300), total('1970-01-01', 20, 40)] })];
  expect(recordedRange(days, { from: 50, to: DAY })).toMatchObject({ detailFrom: 400, totals: [{ name: 'Ada', tool: 'read_file', calls: 3 }] });
  expect(recordedRange(days, { from: 400, to: DAY }).detailFrom).toBeUndefined();
});

it('is loading, failed or partial when one of its days is', () => {
  expect(recordedRange([dayOf(0), dayOf(DAY, { loading: true })], { from: 0, to: 2 * DAY })).toMatchObject({ loading: true, failed: false });
  expect(recordedRange([dayOf(0, { error: new Error('down') }), dayOf(DAY, { sources: [source({ partial: true })] })], { from: 0, to: 2 * DAY })).toMatchObject({ failed: true, partial: true });
});
