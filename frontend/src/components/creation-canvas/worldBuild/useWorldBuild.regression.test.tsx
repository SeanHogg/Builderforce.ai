// @vitest-environment jsdom
/** regression: what the World's tool writes once (`BuildLayer.regression.test.tsx`) is one change of the layout and one step of Undo. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { SessionDesk, type WorldSessions } from '@builderforce/knowledge-graph-view';
import { openWorldLayout, worldLayoutState } from '@/lib/canvas/worldLayoutStore';
import { forgetBuildHistory, redoBuild, undoBuild, useBuildHistory } from './buildHistory';
import { useWorldBuild } from './useWorldBuild';
import { leaveBuild, startBuild } from './worldBuildStore';

beforeEach(() => { localStorage.clear(); openWorldLayout('someone:else'); openWorldLayout(null); });
afterEach(() => { leaveBuild(); forgetBuildHistory(); });

it('regression: the sessions\' desk has the decorations to take along, with Build on or off, while this World is on show and the person may move them', async () => {
  const desk = new SessionDesk(), sessions = { list: [], entered: null, taken: [], enter: vi.fn(), setArea: vi.fn(), manage: { desk } } as unknown as WorldSessions;
  const { rerender, unmount } = renderHook(({ tools }) => useWorldBuild(sessions, tools), { initialProps: { tools: false } });
  expect(desk.decorations).toBeNull();
  rerender({ tools: true });
  await act(async () => { desk.decorations!.change({ decor: { 'd-1': { kind: 'lamp', x: 1, z: 2 } } }); });
  expect(desk.decorations!.now().decor).toEqual({ 'd-1': { kind: 'lamp', x: 1, z: 2 } });
  act(() => openWorldLayout('person:workspace'));
  expect(desk.decorations).toBeNull();
  act(() => openWorldLayout(null));
  expect(desk.decorations).not.toBeNull();
  unmount();
  expect(desk.decorations).toBeNull();
});

it('regression: a town that was put down goes back with one Undo, and comes again with one Redo', async () => {
  const { result } = renderHook(() => ({ build: useWorldBuild(null, true), history: useBuildHistory() }));
  expect(result.current.build.tool).toBeNull();
  act(() => startBuild());
  const town = { 'town:make': { x: 90, z: 30, w: 17.2, d: 11.8 } };
  await act(async () => { result.current.build.tool!.change({ things: town }); });
  expect(result.current.build.layout.things).toEqual(town);
  expect(result.current.history).toEqual({ canUndo: true, canRedo: false });

  await act(async () => { expect(await undoBuild()).toBe(true); });
  expect(worldLayoutState().layout.things).toEqual({});
  expect(result.current.history).toEqual({ canUndo: false, canRedo: true });

  await act(async () => { expect(await redoBuild()).toBe(true); });
  expect(worldLayoutState().layout.things).toEqual(town);
  expect(result.current.history).toEqual({ canUndo: true, canRedo: false });
});

it('regression: a World that is not on show gets the ground and no tool', () => {
  const { result } = renderHook(() => useWorldBuild(null, false));
  act(() => startBuild());
  expect(result.current).toMatchObject({ canLayout: true, tool: null });
});
