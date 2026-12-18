// @vitest-environment jsdom
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { isProjectPlace, type WorldPlaceFrame } from '../../../src/panels/worldPlaceProtocol';
import { useWorldPlaces } from './useWorldPlaces';

const bridge = vi.hoisted(() => ({ deliver: (_frame: WorldPlaceFrame) => {}, post: vi.fn() }));
vi.mock('../bridge/vscodeBridge', () => ({ post: bridge.post, onIntent: () => () => {} }));
vi.mock('../bridge/bridgeTransport', () => ({
  onHostMessage: (_type: string, receive: typeof bridge.deliver) => { bridge.deliver = receive; return () => {}; },
}));
vi.mock('./ProjectBoardPlace', () => ({ ProjectBoardPlace: () => null }));
vi.mock('../screens/Project360Screen', () => ({ Project360Screen: () => null }));
vi.mock('../screens/ProjectPageScreen', () => ({ ProjectPageScreen: () => null }));

it('regression: a VS Code board landmark opens a closeable object without selecting a drawer tab', () => {
  const focus = vi.fn();
  const init = { labels: { 'world.board': 'Project board' } } as unknown as InitData;
  const ports = { loadObjects: vi.fn() };
  const root = createRoot(document.createElement('div'));
  let current!: ReturnType<typeof useWorldPlaces>;
  function Probe() { current = useWorldPlaces(init, focus, ports); return null; }
  flushSync(() => root.render(<Probe />));
  flushSync(() => current.onPlace('canvas:board'));
  expect(bridge.post).toHaveBeenCalledWith('agentWorld.place', { kind: 'board' });
  flushSync(() => bridge.deliver({ place: { kind: 'board', project: { id: 3, name: 'Shop' } }, labels: {} }));
  expect(current.objectView?.title).toBe('Project board');
  expect(current.objectView?.body).toBeTruthy();
  expect(focus).not.toHaveBeenCalled();
  flushSync(() => current.objectView!.onClose());
  expect(current.objectView).toBeUndefined();
  root.unmount();
});

it('regression: project pages with a localized title have doors in the editor world', async () => {
  const { worldPlaceRows } = await import('./worldPlaceRows');
  const rows = worldPlaceRows({ 'roadmap.title': 'Roadmap' }, []);
  expect(rows).toContainEqual({ id: 'canvas:roadmap', title: 'Roadmap' });
});

it('accepts only the supported project destinations from a webview frame', () => {
  expect(['board', 'health', 'backlog', 'prd', 'roadmap', 'retros', 'poker'].every(isProjectPlace)).toBe(true);
  for (const value of [null, 'constructor', 'site:gate', '']) expect(isProjectPlace(value)).toBe(false);
});
