// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { applyRemoteRun, getRunSnapshot, type RunChild } from '@seanhogg/builderforce-brain-embedded';
import { useWorldRun } from './useWorldRun';

const key = 7083;
const idle = getRunSnapshot(key);
const owner = `chat:${key}`;
afterEach(() => { applyRemoteRun(key, idle); applyRemoteRun(`${key}:child:1`, idle); });

const child = (n: number, role: string, state: RunChild['state'] = 'running'): RunChild => ({ key: `${key}:child:${n}`, ownerKey: key, role, label: `${role} slice ${n}`, state });
const running = (children: RunChild[]) => applyRemoteRun(key, { ...idle, running: true, children });

describe('the web world shows a run\'s delegated children', () => {
  it('regression: web children join under their owner with their task', () => {
    running([child(1, 'code')]);
    const { result } = renderHook(() => useWorldRun(key));
    expect(result.current.worldState.agents.map((agent) => agent.id)).toEqual([owner, `child:${key}:child:1`]);
    expect(result.current.worldState.agents[1]).toMatchObject({ role: 'child', parentId: owner, name: 'code' });
    expect(result.current.worldState.agents[1]?.task).toBe('code slice 1');
  });

  it('regression: a review child is crew, so its figure spawns at the CityGate; a code child is not', () => {
    running([child(1, 'code'), child(2, 'review'), child(3, 'verify')]);
    const { result } = renderHook(() => useWorldRun(key));
    expect(result.current.worldState.agents.map((agent) => [agent.id, agent.crew === true])).toEqual([
      [owner, false], [`child:${key}:child:1`, false], [`child:${key}:child:2`, true], [`child:${key}:child:3`, true],
    ]);
  });

  it('regression: a finished child leaves the world while the run goes on', () => {
    running([child(1, 'code'), child(2, 'review')]);
    const { result } = renderHook(() => useWorldRun(key));
    expect(result.current.worldState.agents).toHaveLength(3);
    act(() => running([child(1, 'code', 'done'), child(2, 'review', 'failed')]));
    expect(result.current.worldState.agents.map((agent) => agent.id)).toEqual([owner]);
  });

  it('regression: a running child shows its own run\'s state, and follows it live', () => {
    running([child(1, 'code')]);
    const { result } = renderHook(() => useWorldRun(key));
    expect(result.current.worldState.agents[1]?.state).toBe('idle');
    act(() => applyRemoteRun(`${key}:child:1`, { ...idle, running: true, activity: { phase: 'tool', label: 'write_file', step: 1, startedAt: 1 } }));
    expect(result.current.worldState.agents[1]?.state).toBe('executing');
  });

  it('shows no children once the owner run settled', () => {
    running([child(1, 'code')]);
    const { result } = renderHook(() => useWorldRun(key));
    act(() => applyRemoteRun(key, idle));
    // The owner stays, idle, where it last worked; its children have left with the run.
    expect(result.current.worldState.agents.map((agent) => agent.id)).toEqual([owner]);
  });
});
