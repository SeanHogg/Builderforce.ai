// @vitest-environment jsdom
/** The session's objects as the editor reads them itself: only seen, and only while the session's own board is not up. */
import { afterEach, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { act, cleanup, renderHook } from './reactHarness.test-util';

vi.mock('../bridge/vscodeBridge', () => ({ post: vi.fn(), onIntent: () => () => {} }));
vi.mock('../bridge/bridgeTransport', () => ({ onHostMessage: () => () => {} }));
vi.mock('./ProjectBoardPlace', () => ({ ProjectBoardPlace: () => null }));
vi.mock('../screens/Project360Screen', () => ({ Project360Screen: () => null }));
vi.mock('../screens/ProjectPageScreen', () => ({ ProjectPageScreen: () => null }));

import { useWorldPlaces } from './useWorldPlaces';

const init = { labels: {}, session: { id: 's1' } } as unknown as InitData;
const mail = { id: 'canvas:mail', title: 'Spring mail', kind: 'emailCampaign' };
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const lookAgain = () => act(() => { window.dispatchEvent(new Event('focus')); });
const mount = async () => {
  const loadObjects = vi.fn(async () => ({ objects: [mail] }));
  const ports = { loadObjects, Board: () => null }, focus = vi.fn();
  const view = renderHook(() => useWorldPlaces(init, focus, ports));
  await settle();
  return { loadObjects, ...view };
};

afterEach(cleanup);

it('regression: while the board is up nothing is read beside it; once it goes, what stands is read again', async () => {
  const { loadObjects, result } = await mount();
  act(() => result.current.restPlaces(true));
  lookAgain();
  expect(loadObjects).toHaveBeenCalledTimes(1);
  act(() => result.current.restPlaces(false));
  await settle();
  expect(loadObjects).toHaveBeenCalledTimes(2);
  lookAgain();
  expect(loadObjects).toHaveBeenCalledTimes(3);
  await settle();
});

it('regression: such an object only opens: there is no second way to work on it', async () => {
  const { result } = await mount();
  act(() => result.current.onPlace('canvas:mail'));
  expect(result.current.objectView?.title).toBe('Spring mail');
  expect(result.current).not.toHaveProperty('interior');
});
