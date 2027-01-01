// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import type { WorldPlaceFrame } from '../../../src/panels/worldPlaceProtocol';
import { KnowledgePlace } from './KnowledgePlace';
import { act, cleanup, fireEvent, render, renderHook, screen } from './reactHarness.test-util';
import { useWorldPlaces, type WorldPlacePorts } from './useWorldPlaces';
import { worldPlaceRows } from './worldPlaceRows';

const bridge = vi.hoisted(() => ({
  deliver: (_frame: WorldPlaceFrame) => {}, tokenChanged: () => {}, token: null as string | null,
  post: vi.fn(), request: vi.fn(async () => ({ canManage: true })),
}));
vi.mock('../bridge/vscodeBridge', () => ({
  post: bridge.post, request: bridge.request, onIntent: () => () => {}, getToken: () => bridge.token,
  onTokenChange: (run: () => void) => { bridge.tokenChanged = run; return () => {}; },
}));
vi.mock('../bridge/bridgeTransport', () => ({
  post: bridge.post, onHostMessage: (_type: string, receive: typeof bridge.deliver) => { bridge.deliver = receive; return () => {}; },
}));
vi.mock('./ProjectBoardPlace', () => ({ ProjectBoardPlace: () => null }));
vi.mock('../screens/Project360Screen', () => ({ Project360Screen: () => null }));
vi.mock('../screens/ProjectPageScreen', () => ({ ProjectPageScreen: () => null }));
vi.mock('../screens/EvermindScreen', () => ({ EvermindScreen: ({ init }: { init: InitData }) => <p data-testid="models">{String(init.canManage)}</p> }));
vi.mock('../skills/SkillsScreen', () => ({ SkillsScreen: () => <p data-testid="procedures" /> }));

const labels = { 'world.knowledge': 'Knowledge', 'world.marketplace': 'Marketplace', 'world.untitledChat': 'Untitled chat' };
const initOf = (signedIn: boolean) => ({ signedIn, labels }) as unknown as InitData;

beforeEach(() => { bridge.post.mockClear(); bridge.token = 'jwt'; });
afterEach(cleanup);

describe('the host\'s own pages', () => {
  const ports = { loadObjects: vi.fn(), Board: () => null, hostPages: { knowledge: ({ place }) => <i data-testid="page">{place.kind}</i> } } satisfies WorldPlacePorts;
  const places = (focus = vi.fn()) => {
    const init = initOf(true);
    return { focus, ...renderHook(() => useWorldPlaces(init, focus, ports)) };
  };

  it('stand on landmarks of their own once the host names them', () => {
    expect(worldPlaceRows(labels, []).filter((row) => /knowledge|marketplace/.test(row.id))).toEqual([
      { id: 'canvas:knowledge', title: 'Knowledge', landmark: 'knowledge' }, { id: 'canvas:marketplace', title: 'Marketplace', landmark: 'workshop' },
    ]);
  });

  it('open from the World, drawn by the page of that place', () => {
    const { result } = places();
    act(() => result.current.onPlace('canvas:knowledge'));
    expect(bridge.post).toHaveBeenCalledWith('agentWorld.place', { kind: 'knowledge' });
    act(() => bridge.deliver({ place: { kind: 'knowledge', section: 'evermind' }, labels: {} }));
    expect(result.current.objectView?.title).toBe('Knowledge');
    render(<>{result.current.objectView?.body}</>);
    expect(screen.getByTestId('page').textContent).toBe('knowledge');
  });

  it('regression: Needs you, Chats and Changes show their tab, and no object panel over it', () => {
    const { result, focus } = places();
    for (const kind of ['needsYou', 'chats', 'changes'] as const) {
      act(() => bridge.deliver({ place: { kind }, labels: {} }));
      expect(focus).toHaveBeenLastCalledWith(kind);
      expect(result.current.objectView).toBeUndefined();
    }
  });

  it('regression: an opened chat shows its name, never its id', () => {
    const { result } = places();
    const open = (title: string) => act(() => bridge.deliver({ place: { kind: 'work', record: { kind: 'chat', id: 4821, chat: { title, projectId: null } } }, labels: {} }));
    open('');
    render(<>{result.current.details}</>);
    expect(document.body.textContent).toContain('Untitled chat');
    expect(document.body.textContent).not.toContain('4821');
  });
});

describe('the Knowledge place', () => {
  const place = (section: 'evermind' | 'skills') => ({ kind: 'knowledge', section }) as const;

  it('shows the models with the caller\'s own rights, and refreshes them', async () => {
    render(<KnowledgePlace init={initOf(true)} place={place('evermind')} />);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(screen.getByTestId('models').textContent).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(bridge.post).toHaveBeenCalledWith('evermind.refresh');
    fireEvent.click(screen.getByRole('button', { name: 'Procedures' }));
    expect(screen.getByTestId('procedures')).toBeTruthy();
  });

  it('opens on the page a command asked for; procedures need no account, the models offer the sign-in', () => {
    render(<KnowledgePlace init={initOf(false)} place={place('skills')} />);
    expect(screen.getByTestId('procedures')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'BuilderForce Models' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(bridge.post).toHaveBeenCalledWith('signin');
  });

  it('regression: its pages are icons, and only the page on show spells its name', () => {
    render(<KnowledgePlace init={initOf(true)} place={place('evermind')} />);
    const shown = () => ['BuilderForce Models', 'Procedures'].map((name) => {
      const button = screen.getByRole('button', { name });
      return [button.getAttribute('aria-pressed'), button.getAttribute('data-shown'), button.getAttribute('title')];
    });
    expect(shown()).toEqual([['true', 'true', 'BuilderForce Models'], ['false', null, 'Procedures']]);
    fireEvent.click(screen.getByRole('button', { name: 'Procedures' }));
    expect(shown()).toEqual([['false', null, 'BuilderForce Models'], ['true', 'true', 'Procedures']]);
  });

  it('regression: waits for the workspace\'s token instead of showing an empty list', async () => {
    bridge.token = null;
    render(<KnowledgePlace init={initOf(true)} place={place('evermind')} />);
    expect(document.querySelector('[data-testid="models"]')).toBeNull();
    bridge.token = 'jwt';
    await act(async () => { bridge.tokenChanged(); await Promise.resolve(); });
    expect(screen.getByTestId('models')).toBeTruthy();
  });
});
