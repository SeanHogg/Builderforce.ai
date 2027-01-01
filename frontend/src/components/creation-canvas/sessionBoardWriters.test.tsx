import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { resetBrainRunStore, startEngineRun } from '@seanhogg/builderforce-brain-embedded';
import { awaitBoardCreated, createLocalCreationSession, readLocalCreationSession } from '@/lib/pendingWork';
import { canvasRunKey } from './brainTurn/canvasRunKey';
import { drainSessionBoardWrites, resetSessionBoardWriters, useSessionBoardWriter, useSessionEdgesState, useSessionNodesState } from './sessionBoardWriters';

const SESSION = 'local-writers-test';

function useBoardList(persistence: 'local' | 'server' = 'local') {
  const [list, setOnScreen] = useState<string[]>([]);
  const set = useSessionBoardWriter(SESSION, persistence, 'nodes', setOnScreen);
  return { list, set };
}

afterEach(() => {
  resetSessionBoardWriters();
  resetBrainRunStore();
  localStorage.clear();
});

describe('the board\'s objects and connections', () => {
  it('regression: changes made on screen are applied to the list held, through one stable writer', () => {
    const initial = [{ id: 'a', position: { x: 0, y: 0 }, data: {} }, { id: 'b', position: { x: 9, y: 9 }, data: {} }];
    const { result } = renderHook(() => useSessionNodesState(SESSION, 'local', initial));
    const onNodesChange = result.current[2];
    act(() => onNodesChange([{ type: 'position', id: 'a', position: { x: 5, y: 6 } }]));
    act(() => onNodesChange([{ type: 'select', id: 'a', selected: true }]));
    expect(result.current[0]).toEqual([{ ...initial[0], position: { x: 5, y: 6 }, selected: true }, initial[1]]);
    expect(result.current[2]).toBe(onNodesChange);
  });

  it('removes a connection, and routes a late write to the board on screen', () => {
    const initial = [{ id: 'e', source: 'a', target: 'b' }];
    const first = renderHook(() => useSessionEdgesState(SESSION, 'local', initial));
    act(() => first.result.current[2]([{ type: 'remove', id: 'e' }]));
    expect(first.result.current[0]).toEqual([]);
    const staleSet = first.result.current[1];
    first.unmount();
    const second = renderHook(() => useSessionEdgesState(SESSION, 'local', initial));
    act(() => drainSessionBoardWrites(SESSION));
    act(() => staleSet((current) => [...current, { id: 'late', source: 'b', target: 'a' }]));
    expect(second.result.current[0].map(({ id }) => id)).toEqual(['e', 'late']);
  });
});

describe('useSessionBoardWriter', () => {
  it('is the plain setter while its own board is mounted', () => {
    const { result } = renderHook(() => useBoardList());
    act(() => result.current.set((current) => [...current, 'a']));
    expect(result.current.list).toEqual(['a']);
  });

  it('forwards a write from an unmounted board to the loaded board on screen', () => {
    const first = renderHook(() => useBoardList());
    const staleSet = first.result.current.set;
    first.unmount();
    const second = renderHook(() => useBoardList());
    act(() => drainSessionBoardWrites(SESSION));
    act(() => staleSet((current) => [...current, 'late']));
    expect(second.result.current.list).toEqual(['late']);
  });

  it('holds writes while no board is on screen and replays them once the next has loaded', () => {
    const first = renderHook(() => useBoardList());
    const staleSet = first.result.current.set;
    first.unmount();
    act(() => staleSet((current) => [...current, 'held']));
    const second = renderHook(() => useBoardList());
    // The load writes the saved board first; the held write lands on top of it.
    act(() => second.result.current.set(['saved']));
    expect(second.result.current.list).toEqual(['saved']);
    act(() => drainSessionBoardWrites(SESSION));
    expect(second.result.current.list).toEqual(['saved', 'held']);
  });

  it("keeps a board's held writes in the board the device holds when the turn settles off screen", async () => {
    // A board on this device (records in the local-first store, not a localStorage blob).
    const board = createLocalCreationSession('');
    await awaitBoardCreated(board);
    let finish!: () => void;
    const run = startEngineRun(canvasRunKey(board), () => new Promise<void>((resolve) => { finish = resolve; }));
    const first = renderHook(() => {
      const [timeline, setOnScreen] = useState<Array<{ clientMessageId: string; messageRole: 'assistant'; body: string; createdAt: string }>>([]);
      return { timeline, set: useSessionBoardWriter(board, 'local', 'timeline', setOnScreen) };
    });
    const staleSet = first.result.current.set;
    first.unmount();
    staleSet((current) => [...current, { clientMessageId: 'reply', messageRole: 'assistant', body: 'Done.', createdAt: '2026-10-17T00:00:00.000Z' }]);
    expect((await readLocalCreationSession(board))?.timeline).toEqual([]);
    finish();
    await run;
    await waitFor(async () => {
      expect((await readLocalCreationSession(board))?.timeline).toMatchObject([{ clientMessageId: 'reply', role: 'assistant', body: 'Done.' }]);
    });
  });
});
