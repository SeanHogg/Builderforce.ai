/**
 * The panel's "Written by" and run liveness, read off the Agent World. The per-chat semantics `useRunToolCalls` held (and its
 * `regression:` tests) now live in agent-world's reducer; each test moved from there keeps its intent and says so.
 */
import { describe, expect, it } from 'vitest';
import { initialWorld, PROTOCOL_VERSION, reduceWorld, type ProtocolBody, type ProtocolEvent, type WorldState } from '@builderforce/agent-world';

import { buildChangeGraph } from './changeGraph';
import { parseUnifiedDiff } from './diffModel';
import { changeSet } from './diffFixtures.test-util';
import { shouldFocusChanges } from './worldChangeFocus';
import { agentWorldViewReducer, INITIAL_AGENT_WORLD_VIEW, inPanelScope, liveFiles, runningKeys, scopedActivity, writtenCalls, type AgentWorldView } from './useAgentWorld';

let seq = 0;
const ev = (body: ProtocolBody): ProtocolEvent => ({ ...body, v: PROTOCOL_VERSION, seq: ++seq, ts: Date.UTC(2026, 0, 1) + seq, stream: 'host' }) as ProtocolEvent;
const fold = (...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body) => reduceWorld(world, ev(body)), initialWorld());
const join = (chatId: number): ProtocolBody => ({ type: 'agent.joined', agentId: `chat:${chatId}`, role: 'chat', source: 'chat' });
const start = (chatId: number): ProtocolBody => ({ type: 'agent.status', agentId: `chat:${chatId}`, state: 'thinking', newRun: true });
const end = (chatId: number): ProtocolBody => ({ type: 'agent.status', agentId: `chat:${chatId}`, state: 'idle', settled: true });
const wrote = (chatId: number, path: string): ProtocolBody => ({ type: 'file.changed', agentId: `chat:${chatId}`, path, tool: 'write_file', change: 'edit' });
const paths = (world: WorldState, chatId: number | null = null) => writtenCalls(world, chatId).map((call) => call.path);

describe('writtenCalls', () => {
  it('moved from nextRunToolCalls: a written file yields the tool that wrote it and when', () => {
    const calls = writtenCalls(fold(join(1), start(1), wrote(1, 'src/a.ts')), null);
    expect(calls).toEqual([{ tool: 'write_file', path: 'src/a.ts', ts: expect.stringMatching(/^2026-01-01T/) }]);
  });

  it('moved from runToolCallsReducer: with two chats interleaved, one chat settling and the other starting never wipes the other\'s files (regression)', () => {
    const world = fold(join(1), start(1), wrote(1, 'a.ts'), join(2), start(2), wrote(2, 'b.ts'), end(1), wrote(2, 'c.ts'));
    expect(paths(world).sort()).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });

  it('moved from runToolCallsReducer: a file written before any run start is kept, and the later start of that same run clears nothing it should keep (regression)', () => {
    expect(paths(fold(join(1), wrote(1, 'a.ts'), wrote(1, 'b.ts')))).toEqual(['a.ts', 'b.ts']);
  });

  it('moved from runToolCallsReducer: a finished run\'s files stay until that chat\'s next run starts, then start fresh', () => {
    const ended = fold(join(1), start(1), wrote(1, 'a.ts'), end(1));
    expect(paths(ended)).toEqual(['a.ts']);
    expect(paths(reduceWorld(ended, ev({ type: 'agent.status', agentId: 'chat:1', state: 'idle' })))).toEqual(['a.ts']);
    expect(paths(reduceWorld(ended, ev(start(1))))).toEqual([]);
  });

  it('moved from runToolCallsReducer (clear): the panel scoped to one chat never attributes another chat\'s files (regression)', () => {
    const world = fold(join(1), start(1), wrote(1, 'a.ts'), join(2), start(2), wrote(2, 'b.ts'));
    expect(paths(world, 1)).toEqual(['a.ts']);
    expect(paths(world, 2)).toEqual(['b.ts']);
  });

  it('names the tool "tool" when the source gave none', () => {
    const world = fold(join(1), { type: 'file.changed', agentId: 'chat:1', path: 'x.ts' });
    expect(writtenCalls(world, null)[0]!.tool).toBe('tool');
  });

  it('ignores a workforce agent\'s files (not a chat run)', () => {
    const world = fold({ type: 'agent.joined', agentId: 'writer', role: 'writer', source: 'workforce' }, { type: 'file.changed', agentId: 'writer', path: 'w.ts' });
    expect(paths(world)).toEqual([]);
  });
});

describe('regression: Written by is no longer always empty', () => {
  it('a written file for a changed path yields a non-empty tools list on that file\'s node', () => {
    const calls = writtenCalls(fold(join(1), start(1), { type: 'file.changed', agentId: 'chat:1', path: 'src/a.ts', tool: 'edit_file' }), null);
    const graph = buildChangeGraph(changeSet(['src/a.ts', 'modified', false]), parseUnifiedDiff(''), calls);
    expect(graph.nodes[0]!.tools).toEqual(['edit_file']);
    expect(graph.nodes[0]!.firstTouchedAt).toBe(calls[0]!.ts);
  });
});

describe('regression: only LIVE activity auto-swaps the panel', () => {
  const frame = (view: AgentWorldView, body: ProtocolBody, replayed: boolean) => agentWorldViewReducer(view, { event: ev(body), replayed });

  it('mounting with a replayed log that contains a file write does not change the view, and a live write after mount still does', () => {
    let view = INITIAL_AGENT_WORLD_VIEW;
    for (const body of [join(1), start(1), wrote(1, 'old.ts')]) view = frame(view, body, true);
    expect(paths(view.world)).toEqual(['old.ts']);
    expect(shouldFocusChanges(liveFiles(view, 0, null).length, false, false)).toBe(false);

    view = frame(view, wrote(1, 'new.ts'), false);
    expect(liveFiles(view, 0, null)).toHaveLength(1);
    expect(shouldFocusChanges(liveFiles(view, 0, null).length, false, false)).toBe(true);
  });

  it('a file already counted is not counted again', () => {
    const view = frame(frame(INITIAL_AGENT_WORLD_VIEW, join(1), false), wrote(1, 'a.ts'), false);
    expect(liveFiles(view, view.world.files[0]!.seq, null)).toEqual([]);
  });
});

describe('runningKeys / inPanelScope', () => {
  it('lists the chats with a live run (waiting counts), ascending, and drops a settled or failed one', () => {
    const world = fold(join(2), start(2), join(1), start(1), join(3), start(3), end(3), join(4), start(4), { type: 'agent.status', agentId: 'chat:4', state: 'failed', settled: true });
    expect(runningKeys(world, null)).toEqual([1, 2]);
  });

  it('scopes to the named chat, and with none named includes sub-agents', () => {
    const world = fold(join(1), start(1), { type: 'agent.joined', agentId: 'child:-5', role: 'child', source: 'child' }, { type: 'agent.status', agentId: 'child:-5', state: 'thinking' });
    expect(runningKeys(world, 1)).toEqual([1]);
    expect(runningKeys(world, null)).toEqual([-5, 1]);
    expect(inPanelScope('agent:tester', null)).toBe(false);
  });
});

describe('scopedActivity', () => {
  it('regression: a chat-scoped panel keeps its own paused spans for the timeline lane, and only its own (AE-G103)', () => {
    const world = fold(join(1), join(2), start(1), start(2), { type: 'agent.status', agentId: 'chat:1', paused: true }, { type: 'agent.status', agentId: 'chat:2', paused: true });
    expect(scopedActivity(world, 1).pauses?.map(span => span.agentId)).toEqual(['chat:1']);
    expect(scopedActivity(world, null)).toBe(world);
    expect('pauses' in scopedActivity(fold(join(1)), 1)).toBe(false);
  });
});
