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

const Board = () => null;

it('regression: a VS Code board landmark opens a closeable object without selecting a drawer tab', () => {
  const focus = vi.fn();
  const init = { labels: { 'world.board': 'Project board' } } as unknown as InitData;
  const ports = { loadObjects: vi.fn(), Board };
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

it('regression: an object opens on its canvas with that object named, so it is selected there', async () => {
  const init = { labels: {}, signedIn: true, session: { id: 's1' } } as unknown as InitData;
  const mail = { id: 'canvas:mail', title: 'Spring mail', kind: 'emailCampaign' };
  const ports = { loadObjects: async () => ({ objects: [mail] }), Board };
  const focus = vi.fn();
  const root = createRoot(document.createElement('div'));
  let current!: ReturnType<typeof useWorldPlaces>;
  function Probe() { current = useWorldPlaces(init, focus, ports); return null; }
  flushSync(() => root.render(<Probe />));
  await vi.waitFor(() => expect(current.places.some(({ id }) => id === mail.id)).toBe(true));
  flushSync(() => current.onPlace(mail.id));
  const page = document.createElement('div');
  const body = createRoot(page);
  flushSync(() => body.render(current.objectView!.body));
  page.querySelector('button')!.click();
  expect(bridge.post).toHaveBeenLastCalledWith('agentWorld.openRecord', { canvasOf: 's1', focusId: 'mail' });
  body.unmount();
  root.unmount();
});

it('regression: signed out, the World is on this device\'s draft, and a session of the workspace opened before does not come back', () => {
  const ports = { loadObjects: async () => ({ objects: [] }), Board };
  const focus = vi.fn();
  const root = createRoot(document.createElement('div'));
  let current!: ReturnType<typeof useWorldPlaces>;
  function Probe({ init }: { init: InitData }) { current = useWorldPlaces(init, focus, ports); return null; }
  const show = (init: object) => flushSync(() => root.render(<Probe init={{ labels: {}, ...init } as unknown as InitData} />));
  const saved = { signedIn: true, session: { id: 's1' } };
  show(saved);
  flushSync(() => bridge.deliver({ place: { kind: 'work', record: { kind: 'session', id: 's2', title: 'Other' } }, labels: {} } as WorldPlaceFrame));
  expect(current.session).toEqual({ id: 's2' });
  show({ signedIn: false, session: { id: 'd1', durable: false } });
  expect(current.session).toEqual({ id: 'd1', durable: false });
  show(saved);
  expect(current.session).toEqual({ id: 's1' });
  root.unmount();
});

it('regression: Insights open as a place when no project is selected', () => {
  const init = { labels: { 'world.health': 'Insights' } } as unknown as InitData;
  const root = createRoot(document.createElement('div'));
  const ports = { loadObjects: vi.fn(), Board };
  const focus = vi.fn();
  let current!: ReturnType<typeof useWorldPlaces>;
  function Probe() { current = useWorldPlaces(init, focus, ports); return null; }
  flushSync(() => root.render(<Probe />));
  flushSync(() => bridge.deliver({ place: { kind: 'health' }, labels: {} }));
  expect(current.objectView).toMatchObject({ title: 'Insights' });
  expect(current.objectView?.body).toBeTruthy();
  root.unmount();
});

it('regression: project pages with a localized title have doors in the editor world', async () => {
  const { worldPlaceRows } = await import('./worldPlaceRows');
  const rows = worldPlaceRows({ 'roadmap.title': 'Roadmap' }, []);
  expect(rows).toContainEqual({ id: 'canvas:roadmap', title: 'Roadmap' });
});

it.each(['sessions', 'agents'] as const)('regression: a tab asked for by name (%s) comes in front, and the place the World shows stays open behind it', (kind) => {
  const init = { labels: {} } as unknown as InitData;
  const root = createRoot(document.createElement('div'));
  const ports = { loadObjects: vi.fn(), Board };
  const focus = vi.fn();
  let current!: ReturnType<typeof useWorldPlaces>;
  function Probe() { current = useWorldPlaces(init, focus, ports); return null; }
  flushSync(() => root.render(<Probe />));
  flushSync(() => bridge.deliver({ place: { kind: 'health' }, labels: {} }));
  const open = current.objectView;
  expect(open?.body).toBeTruthy();
  flushSync(() => bridge.deliver({ place: { kind }, labels: {} } as WorldPlaceFrame));
  expect(focus).toHaveBeenCalledExactlyOnceWith(kind, true);
  expect(current.objectView?.title).toBe(open?.title);
  expect(current.objectView?.body).toBeTruthy();
  root.unmount();
});

it('accepts only the supported project destinations from a webview frame', () => {
  expect(['board', 'health', 'backlog', 'prd', 'roadmap', 'retros', 'poker'].every(isProjectPlace)).toBe(true);
  for (const value of [null, 'constructor', 'site:gate', '']) expect(isProjectPlace(value)).toBe(false);
});
