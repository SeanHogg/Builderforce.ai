// @vitest-environment jsdom
/** All sessions inside a World: what is done there to a session is the World's own question. */
import { renderHook } from '@testing-library/react';
import { useContext, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionDesk, type WorldSessionEntry, type WorldSessions } from '@builderforce/knowledge-graph-view';

const world = vi.hoisted(() => ({ sessions: null as unknown }));
vi.mock('@/lib/canvas/WorldSessionsContext', () => ({ useWorldSessions: () => world.sessions }));

const readShown = vi.hoisted(() => vi.fn());
vi.mock('@/lib/canvas/worldSessionsStore', () => ({ readShownWorld: readShown }));

import { LibraryInWorldContext, useLibraryInWorld, useReloadWithWorld } from '@/components/creation-sessions/libraryInWorld';
import { LibraryInWorldProvider } from './LibraryInWorldProvider';

const entry = (id: string, x: number, patch: Partial<WorldSessionEntry> = {}): WorldSessionEntry => ({
  id, title: id, stand: { on: 'ground', auto: false, area: { x, y: -130, w: 14, h: 10, hue: 1 } }, objectCount: 0, needsYou: 0, running: false, canEdit: true, ...patch,
});
let desk: SessionDesk;
const sessionsOf = (list: WorldSessionEntry[]) => ({ list, entered: null, taken: [], enter: vi.fn(), setArea: vi.fn(), manage: { desk } }) as unknown as WorldSessions;
const wrapper = ({ children }: { children: ReactNode }) => <LibraryInWorldProvider>{children}</LibraryInWorldProvider>;
const library = () => renderHook(() => useContext(LibraryInWorldContext), { wrapper }).result.current;

beforeEach(() => { desk = new SessionDesk(); world.sessions = sessionsOf([entry('a', -10), entry('b', 10), entry('off', 0, { stand: { on: 'off' } })]); });

describe('the list in a World', () => {
  it('regression: starts a session and opens one\'s details on the World\'s desk', () => {
    const { start, details, has } = library()!;
    start();
    expect(desk.state.task).toEqual({ kind: 'name' });
    details('a');
    expect(desk.state.task).toEqual({ kind: 'details', id: 'a', section: 'objects' });
    expect([has('a'), has('archived')]).toEqual([true, false]);
  });

  it('regression: two that stand on its ground are merged there; others are for the list itself to ask about', () => {
    const { mergeTwo } = library()!;
    expect(mergeTwo('a', 'off')).toBe(false);
    expect(mergeTwo('a', 'elsewhere')).toBe(false);
    expect(desk.state).toMatchObject({ task: null, problem: null });
    expect(mergeTwo('b', 'a')).toBe(true);
    expect(desk.state.task).toEqual({ kind: 'merge', ids: ['b', 'a'], keep: 'b' });
  });

  it('regression: one where agents run is refused in the World, with the reason', () => {
    world.sessions = sessionsOf([entry('a', -10), entry('b', 10, { running: true })]);
    expect(library()!.mergeTwo('a', 'b')).toBe(true);
    expect(desk.state).toMatchObject({ task: null, problem: { code: 'session_running' } });
  });

  it('is not there before the sessions are read, nor on a page without a World', () => {
    world.sessions = null;
    expect(library()).toBeNull();
    expect(renderHook(() => useLibraryInWorld(vi.fn())).result.current).toBeNull();
  });
});

it('regression: after something is done in the list the ground is read again with it; without a World only the list is', () => {
  const reload = vi.fn();
  renderHook(() => useReloadWithWorld(reload, useContext(LibraryInWorldContext)), { wrapper }).result.current();
  expect([reload.mock.calls.length, readShown.mock.calls.length]).toEqual([1, 1]);
  renderHook(() => useReloadWithWorld(reload, null)).result.current();
  expect([reload.mock.calls.length, readShown.mock.calls.length]).toEqual([2, 1]);
});

it('regression: the list is read again when the World\'s sessions change, and not for its first answer', () => {
  const reload = vi.fn(), ready = world.sessions;
  world.sessions = null;
  const { rerender } = renderHook(() => useLibraryInWorld(reload), { wrapper });
  world.sessions = ready;
  rerender();
  expect(reload).not.toHaveBeenCalled();
  world.sessions = sessionsOf([entry('a', -10)]);
  rerender();
  expect(reload).toHaveBeenCalledTimes(1);
  // Another place on the ground is nothing the list shows.
  world.sessions = sessionsOf([entry('a', 30)]);
  rerender();
  expect(reload).toHaveBeenCalledTimes(1);
});
