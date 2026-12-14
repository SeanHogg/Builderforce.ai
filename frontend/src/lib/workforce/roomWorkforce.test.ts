import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  workforces: new Map<string, { projectId: string }>(),
  runs: new Map<string, { projectId: string; session: { agents: boolean } }>(),
}));

vi.mock('./tabWorkforces', () => ({
  workforceFor: (projectId: string) => state.workforces.get(projectId),
  runDeclaresAgents: (session: { agents: boolean } | undefined) => session?.agents === true,
}));
vi.mock('@/lib/runTarget/activeRun', () => ({
  activeRunFor: (projectId: string) => state.runs.get(projectId),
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

  it('keeps a retained board out of another board’s workforce', () => {
    const closeOwner = bindRoomProject('owner-board', '9');
    const closeOther = bindRoomProject('other-board', '4');
    state.workforces.set('9', { projectId: '9' });
    try {
      expect(roomWorkforceFor(roomProjectOf('owner-board'))).toEqual({ projectId: '9' });
      expect(roomWorkforceFor(roomProjectOf('other-board'))).toBeUndefined();
      expect(roomWorkforceFor(null)).toBeUndefined();
    } finally {
      closeOther();
      closeOwner();
    }
  });
});

describe('roomLaunchRun', () => {
  it('uses only the workspace run that declares agents', () => {
    state.runs.set('2', { projectId: '2', session: { agents: true } });
    expect(roomLaunchRun('2')?.projectId).toBe('2');
    expect(roomLaunchRun('1')).toBeUndefined();
    expect(roomLaunchRun(null)).toBeUndefined();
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
