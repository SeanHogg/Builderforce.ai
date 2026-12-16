// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { applyRemoteRun, getRunSnapshot, type RunChild } from '@seanhogg/builderforce-brain-embedded';
import { useWorldRun } from './useWorldRun';
import { endedPauses, runKeyOfWorldAgent, runPauseStatuses } from './worldRunPause';

const key = 7093;
const idle = getRunSnapshot(key);
const owner = `chat:${key}`;
const childKey = `${key}:child:1`;
const child: RunChild = { key: childKey, ownerKey: key, role: 'code', label: 'code slice 1', state: 'running' };
afterEach(() => { applyRemoteRun(key, idle); applyRemoteRun(childKey, idle); });

describe('runPauseStatuses', () => {
  it('a held run and each held running child become a paused status, stamped when each was paused', () => {
    applyRemoteRun(childKey, { ...idle, running: true, paused: true, pausedAt: 40 });
    expect(runPauseStatuses(owner, { paused: true, pausedAt: 30 }, [child], 99)).toEqual([
      { agentId: owner, body: { type: 'agent.status', agentId: owner, paused: true }, ts: 30 },
      { agentId: `child:${childKey}`, body: { type: 'agent.status', agentId: `child:${childKey}`, paused: true }, ts: 40 },
    ]);
  });

  it('nothing for a run that is not held, or a child that ended', () => {
    applyRemoteRun(childKey, { ...idle, running: true, paused: true, pausedAt: 40 });
    expect(runPauseStatuses(owner, {}, [{ ...child, state: 'done' }], 99)).toEqual([]);
  });
});

describe('endedPauses', () => {
  const held = (agentId: string, ts: number) => ({ agentId, body: { type: 'agent.status' as const, agentId, paused: true }, ts });

  it('closes the span of each agent no longer held, at now, and never before it began', () => {
    expect(endedPauses([held(owner, 10), held('child:x', 20)], [held('child:x', 20)], 50)).toEqual([{ agentId: owner, from: 10, to: 50 }]);
    expect(endedPauses([held(owner, 100)], [], 50)).toEqual([{ agentId: owner, from: 100, to: 100 }]);
    expect(endedPauses([held(owner, 10)], [held(owner, 10)], 50)).toEqual([]);
  });
});

describe('runKeyOfWorldAgent', () => {
  it('maps the run\'s own agent and its children back to their run keys; any other agent to none', () => {
    expect(runKeyOfWorldAgent(owner, owner, key, [child])).toBe(key);
    expect(runKeyOfWorldAgent(`child:${childKey}`, owner, key, [child])).toBe(childKey);
    expect(runKeyOfWorldAgent('chat:1', owner, key, [child])).toBeNull();
  });
});

describe('the web world shows a paused run (AE-G103)', () => {
  it('regression: a held run stands paused in the world with an open span on its lane', () => {
    applyRemoteRun(key, { ...idle, running: true, paused: true, pausedAt: 1234 });
    const { result } = renderHook(() => useWorldRun(key));
    expect(result.current.worldState.agents.find((agent) => agent.id === owner)).toMatchObject({ paused: true });
    expect(result.current.worldState.pauses).toEqual([{ agentId: owner, from: 1234 }]);
  });

  it('regression: the paused span stays on the lane after Resume, closed', () => {
    applyRemoteRun(key, { ...idle, running: true, paused: true, pausedAt: 1234 });
    const { result } = renderHook(() => useWorldRun(key));
    act(() => applyRemoteRun(key, { ...idle, running: true }));
    expect(result.current.worldState.agents.find((agent) => agent.id === owner)?.paused).not.toBe(true);
    expect(result.current.worldState.pauses).toEqual([{ agentId: owner, from: 1234, to: expect.any(Number) }]);
  });
});
