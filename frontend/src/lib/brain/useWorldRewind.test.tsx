// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { foldProtocol, initialWorld, PROTOCOL_VERSION, type ProtocolBody, type ProtocolEvent, type WorldReplayPage } from '@builderforce/agent-world';
import { applyRemoteRun, getRunSnapshot } from '@seanhogg/builderforce-brain-embedded';

const read = vi.hoisted(() => vi.fn());
vi.mock('../worldReplayApi', () => ({ worldReplayApi: { read } }));

import { useWorldRewind, type WorldRewindInput } from './useWorldRewind';
import { useWorldRun } from './useWorldRun';
import { createWorldRunLog } from './worldRunLog';

const key = 7301;
const idle = getRunSnapshot(key);
const DAY = 86_400_000;
const MORNING = Date.UTC(2026, 11, 30);
const event = (seq: number, ts: number, body: ProtocolBody): ProtocolEvent => ({ ...body, v: PROTOCOL_VERSION, seq, ts: MORNING + ts, stream: 'replay:project:1' });
const pageOf = (...events: ProtocolEvent[]): WorldReplayPage => ({ from: MORNING, to: MORNING + DAY, through: MORNING + DAY, more: false, cursor: 'end', events, sources: [{ id: 'tools', open: true, detailFrom: MORNING - 30 * DAY, pathsFrom: null }], days: [] });

/** Bob is in the World now, at work on a file; the recorded day says where they were then. */
const roster = [
  { type: 'agent.joined', agentId: 'agent-7', role: 'Bob', source: 'workforce' } as const,
  { type: 'agent.tool', agentId: 'agent-7', tool: 'write_file', phase: 'end', path: 'now.ts' } as const,
].reduce((state, body, i) => foldProtocol(state, body, { seq: i + 1, ts: 1 }), initialWorld());

const mount = (input: Partial<WorldRewindInput>) => {
  const props: WorldRewindInput = { target: { kind: 'project', projectId: 1 }, log: createWorldRunLog('run:none'), roster, ...input };
  return renderHook(() => useWorldRewind(props));
};

beforeEach(() => { read.mockReset().mockResolvedValue(pageOf()); });
afterEach(() => { applyRemoteRun(key, idle); });

it('D4: an agent is where the records say it was, once they have been read', async () => {
  read.mockResolvedValue(pageOf(
    event(1, 100, { type: 'agent.tool', agentId: 'agent-7', tool: 'write_file', phase: 'end', path: 'then.ts' }),
    event(2, 200, { type: 'agent.tool', agentId: 'agent-7', tool: 'read_file', phase: 'end', path: 'later.ts' }),
  ));
  const { result } = mount({});
  const first = result.current.rewind;
  // Nothing of what Bob does now is shown in the past, read or not.
  expect(first(MORNING + 150).agents[0]).toMatchObject({ id: 'agent-7', state: 'idle' });
  expect(first(MORNING + 150).agents[0]?.focus).toBeUndefined();
  await waitFor(() => expect(result.current.rewind).not.toBe(first));
  await waitFor(() => expect(result.current.rewind(MORNING + 150).agents[0]?.focus).toBe('then.ts'));
  expect(result.current.rewind(MORNING + 250).agents[0]?.focus).toBe('later.ts');
  expect(result.current.rewind(MORNING + 50).agents[0]?.focus).toBeUndefined();
  expect(read).toHaveBeenCalledTimes(1);
});

it('stands people and agents at what is bound to them', async () => {
  read.mockResolvedValue(pageOf(
    event(1, 100, { type: 'agent.joined', agentId: 'person:ann', role: 'person', source: 'workforce' }),
    event(2, 100, { type: 'agent.tool', agentId: 'person:ann', tool: 'meeting', phase: 'start', place: 'meeting:m1' }),
  ));
  const { result } = mount({ bindings: [{ pieceId: 'room-1', kind: 'meeting', refId: 'm1' }, { pieceId: 'desk-2', kind: 'agent', refId: 'agent-7' }] });
  act(() => { result.current.rewind(MORNING + 150); });
  await waitFor(() => expect(result.current.rewind(MORNING + 150).agents.map(({ id, focus }) => [id, focus])).toEqual([['agent-7', 'desk-2'], ['person:ann', 'room-1']]));
});

it('says where the detail of the day looked at begins', async () => {
  const { result } = mount({});
  expect(result.current.coverage(MORNING)).toMatchObject({ sources: [], from: MORNING });
  await waitFor(() => expect(result.current.coverage(MORNING)).toMatchObject({ loading: false, sources: [{ id: 'tools', detailFrom: MORNING - 30 * DAY }] }));
  expect(mount({ target: null }).result.current.coverage(MORNING)).toBeNull();
});

it('tells the timeline what a range holds, as it is read', async () => {
  read.mockResolvedValue(pageOf(event(1, 100, { type: 'agent.tool', agentId: 'agent-7', tool: 'write_file', phase: 'end', path: 'then.ts' })));
  const { result } = mount({});
  const range = { from: MORNING, to: MORNING + DAY };
  expect(result.current.recorded?.read(range)).toMatchObject({ moments: [], loading: true, failed: false });
  await waitFor(() => expect(result.current.recorded?.read(range)).toMatchObject({ moments: [{ agentId: 'agent-7', ts: MORNING + 100 }], loading: false }));
  expect(mount({ target: null }).result.current.recorded).toBeUndefined();
});

it('regression: scrubbing the live run back rebuilds the World as it was, and the live view stays as it is', () => {
  const step = (ms: number, path: string) => ({ category: 'tool' as const, label: 'write_file', ts: new Date(MORNING + ms).toISOString(), args: { path } });
  applyRemoteRun(key, { ...idle, running: true, trace: [step(1000, 'a.ts'), step(2000, 'b.ts')], activity: { phase: 'thinking', step: 3, startedAt: MORNING + 2100 } });
  const { result } = renderHook(() => {
    const run = useWorldRun(key, roster);
    return { run, rewound: useWorldRewind({ target: null, log: run.log, roster }) };
  });
  const shown = result.current.run.worldState;
  const then = result.current.rewound.rewind(MORNING + 1500);
  expect(then.agents.map((agent) => agent.id)).toEqual(['agent-7', `chat:${key}`]);
  expect(then.agents[1]?.focus).toBe('a.ts');
  expect(then.files.map((file) => file.path)).toEqual(['a.ts']);
  expect(result.current.rewound.rewind(MORNING + 3000).files.map((file) => file.path)).toEqual(['a.ts', 'b.ts']);
  expect(result.current.run.worldState).toBe(shown);
  expect(shown.files.map((file) => file.path)).toEqual(['a.ts', 'b.ts']);
  expect(read).not.toHaveBeenCalled();
});
