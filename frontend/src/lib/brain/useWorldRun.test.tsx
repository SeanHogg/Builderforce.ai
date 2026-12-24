// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { applyRemoteRun, getRunSnapshot, installRunDriver, resolveRunConfirm } from '@seanhogg/builderforce-brain-embedded';
import { useWorldRun } from './useWorldRun';

const key = 7082;
const idle = getRunSnapshot(key);
afterEach(() => { installRunDriver(null); applyRemoteRun(key, idle); });

it('answers the same pending record from World or chat and rejects a stale decision for the next request', async () => {
  const waiting = () => applyRemoteRun(key, { ...idle, running: true, pendingConfirm: { name: 'publish', args: {} } });
  const confirm = vi.fn(() => applyRemoteRun(key, { ...idle, running: true }));
  installRunDriver({ start: vi.fn(), stop: vi.fn(), clearError: vi.fn(), steer: vi.fn(), confirm });
  waiting();
  const { result } = renderHook(() => useWorldRun(key));
  const old = result.current;
  const vote = { askId: old.worldState.asks[0]!.id, approved: true };
  await act(async () => { await old.onAnswer(vote); });
  expect(confirm).toHaveBeenCalledWith(key, true);
  expect(result.current.worldState.asks).toHaveLength(0);
  act(waiting);
  expect(result.current.worldState.asks[0]?.id).not.toBe(vote.askId);
  await act(async () => { await old.onAnswer(vote); });
  expect(confirm).toHaveBeenCalledTimes(1);
  act(() => resolveRunConfirm(key, false));
  expect(result.current.worldState.asks).toHaveLength(0);
  expect(confirm).toHaveBeenLastCalledWith(key, false);
});

it('a running tool shows its live state and completed file path until settlement', () => {
  applyRemoteRun(key, { ...idle, running: true, activity: { phase: 'tool', label: 'read_file', step: 2, startedAt: 100 },
    trace: [{ category: 'tool', label: 'write_file', ts: new Date(99).toISOString(), args: { path: 'src/worker.ts' } }] });
  const { result } = renderHook(() => useWorldRun(key));
  expect(result.current.worldState.agents[0]).toMatchObject({ state: 'executing', tool: 'read_file' });
  // The live call names no path, so it clears the focus (M:1325-1329); the completed file path stays in `files`.
  expect(result.current.worldState.agents[0]?.focus).toBeUndefined();
  expect(result.current.worldState.files.map(file => file.path)).toEqual(['src/worker.ts']);
  act(() => applyRemoteRun(key, idle));
  // The settled run's agent stays in the World, idle (it no longer vanishes at every run's end).
  expect(result.current.worldState.agents).toHaveLength(1);
  expect(result.current.worldState.agents[0]).toMatchObject({ state: 'idle' });
});
