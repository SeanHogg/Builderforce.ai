import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Which workforce a room shows and which run it launches in: the project's, else the tab's ONLY one (a tab runs one
 * browser application at a time), never a guess between two.
 */

const state = vi.hoisted(() => ({
  workforces: new Map<string, { projectId: string }>(),
  runs: new Map<string, { projectId: string; session: { agents: boolean } }>(),
}));

vi.mock('./browserWorkforces', () => ({
  workforceFor: (projectId: string) => state.workforces.get(projectId),
  launchedWorkforces: () => [...state.workforces.values()],
  runDeclaresAgents: (session: { agents: boolean } | undefined) => session?.agents === true,
}));
vi.mock('@/lib/runTarget/activeRun', () => ({
  activeRunFor: (projectId: string) => state.runs.get(projectId),
  activeRuns: () => [...state.runs.values()],
}));

import { bindRoomProject, roomLaunchRun, roomProjectOf, roomWorkforceFor } from './roomWorkforce';

afterEach(() => {
  state.workforces.clear();
  state.runs.clear();
});

describe('roomWorkforceFor', () => {
  it('prefers the project\'s workforce', () => {
    state.workforces.set('1', { projectId: '1' });
    state.workforces.set('2', { projectId: '2' });
    expect(roomWorkforceFor('2')).toEqual({ projectId: '2' });
  });

  it('regression: a room whose project names none shows the tab\'s only workforce', () => {
    state.workforces.set('9', { projectId: '9' });
    expect(roomWorkforceFor(null)).toEqual({ projectId: '9' });
    expect(roomWorkforceFor('4')).toEqual({ projectId: '9' });
  });

  it('never guesses between two', () => {
    state.workforces.set('1', { projectId: '1' });
    state.workforces.set('2', { projectId: '2' });
    expect(roomWorkforceFor(null)).toBeUndefined();
  });
});

describe('roomLaunchRun', () => {
  it('uses the project\'s run when it declares agents, else the only run that does', () => {
    state.runs.set('1', { projectId: '1', session: { agents: false } });
    state.runs.set('2', { projectId: '2', session: { agents: true } });
    expect(roomLaunchRun('2')?.projectId).toBe('2');
    expect(roomLaunchRun('1')?.projectId).toBe('2');
    expect(roomLaunchRun(null)?.projectId).toBe('2');
  });

  it('has none when no run declares agents', () => {
    state.runs.set('1', { projectId: '1', session: { agents: false } });
    expect(roomLaunchRun('1')).toBeUndefined();
  });
});

describe('bindRoomProject', () => {
  it('binds a room to its project until the binding is released', () => {
    const release = bindRoomProject('room-1', '5');
    expect(roomProjectOf('room-1')).toBe('5');
    release();
    expect(roomProjectOf('room-1')).toBeNull();
  });
});
