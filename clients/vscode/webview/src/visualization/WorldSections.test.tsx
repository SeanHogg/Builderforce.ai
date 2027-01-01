// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldSectionsFrame } from '../../../src/panels/worldSections/protocol';
import { WorldSections } from './WorldSections';
import { act, cleanup, fireEvent, render, screen } from './reactHarness.test-util';

const bridge = vi.hoisted(() => ({ deliver: (_frame: unknown) => {}, off: vi.fn(), post: vi.fn() }));
vi.mock('../bridge/bridgeTransport', () => ({
  post: bridge.post,
  onHostMessage: (_type: string, receive: typeof bridge.deliver) => { bridge.deliver = receive; return bridge.off; },
}));

const action = (id: string) => ({ id, label: id.toUpperCase() });
const frame: WorldSectionsFrame = { group: 'chats', count: 0, sections: [
  { id: 'chats/sessions', label: 'Sessions', detail: '2 open', open: true, actions: [action('new')], rows: [
    { id: 'chats/sessions/1', label: 'Fix login', detail: 'today', opens: true, mark: { tone: 'waiting', label: 'Waiting on your answer' },
      actions: [action('rename'), action('delete'), action('archive')] },
    { id: 'chats/sessions/g', label: 'Group', open: false, actions: [], rows: [] },
  ] },
  { id: 'chats/note', label: 'Header only', actions: [], rows: [] },
] };
const labels = { 'world.rowActions': 'Actions for {name}' };
const open = () => {
  const view = render(<WorldSections group="chats" labels={labels} empty="No chats" />);
  act(() => bridge.deliver(frame));
  return view;
};

describe('a list the host draws in the World', () => {
  beforeEach(() => { bridge.post.mockClear(); bridge.off.mockClear(); });
  afterEach(cleanup);

  it('asks for its rows while it is on screen, and only then', () => {
    const { unmount } = open();
    expect(bridge.post).toHaveBeenCalledWith('agentWorld.sections.watch', { group: 'chats', on: true });
    unmount();
    expect(bridge.off).toHaveBeenCalledOnce();
    expect(bridge.post).toHaveBeenLastCalledWith('agentWorld.sections.watch', { group: 'chats', on: false });
  });

  it('opens a row, folds a list, and runs a row\'s action, each through the host', () => {
    open();
    const row = document.querySelector<HTMLElement>('[data-row="chats/sessions/1"]')!;
    fireEvent.click(row.querySelector<HTMLElement>('.bf-ws__name')!);
    expect(bridge.post).toHaveBeenLastCalledWith('agentWorld.sections.act', { group: 'chats', row: 'chats/sessions/1', action: 'open' });
    fireEvent.click(screen.getByRole('button', { name: 'RENAME' }));
    expect(bridge.post).toHaveBeenLastCalledWith('agentWorld.sections.act', { group: 'chats', row: 'chats/sessions/1', action: 'rename' });
    fireEvent.click(screen.getByRole('button', { name: 'NEW' }));
    expect(bridge.post).toHaveBeenLastCalledWith('agentWorld.sections.act', { group: 'chats', row: 'chats/sessions', action: 'new' });
    fireEvent.click(document.querySelector<HTMLElement>('[data-row="chats/sessions/g"] button')!);
    expect(bridge.post).toHaveBeenLastCalledWith('agentWorld.sections.expand', { group: 'chats', row: 'chats/sessions/g', open: true });
    fireEvent.click(document.querySelector<HTMLElement>('h3 button')!);
    expect(bridge.post).toHaveBeenLastCalledWith('agentWorld.sections.expand', { group: 'chats', row: 'chats/sessions', open: false });
  });

  it('names a row\'s state and its actions, and folds many actions under one button', () => {
    open();
    expect(document.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Waiting on your answer');
    expect(document.querySelector('summary')?.getAttribute('aria-label')).toBe('Actions for Fix login');
    expect(document.querySelector('[data-section="chats/note"] h3 button')).toBeNull();
  });

  it('regression: a row\'s menu closes on Esc and on a press outside', () => {
    open();
    const menu = document.querySelector('details')!;
    const show = () => act(() => { menu.open = true; menu.dispatchEvent(new Event('toggle')); });
    show();
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); });
    expect(menu.open).toBe(false);
    show();
    act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(menu.open).toBe(false);
  });

  it('regression: says it is loading until the first rows, and for each list still being read', () => {
    render(<WorldSections group="chats" labels={{ ...labels, 'world.loading': 'Wird geladen…' }} />);
    const lines = () => [...document.querySelectorAll('[role="status"]')].map((line) => line.textContent);
    expect(lines()).toEqual(['Wird geladen…']);
    act(() => bridge.deliver({ ...frame, sections: [{ id: 'chats/slow', label: 'Tasks', open: true, actions: [], rows: [], loading: true }, ...frame.sections] }));
    expect(lines()).toEqual(['Wird geladen…']);
    expect(document.querySelector('[data-section="chats/slow"] [role="status"]')).not.toBeNull();
    act(() => bridge.deliver(frame));
    expect(lines()).toEqual([]);
  });

  it('ignores another group\'s rows, and says so when the host has no list', () => {
    const { container } = render(<WorldSections group="changes" labels={labels} empty="Nothing here" />);
    act(() => bridge.deliver(frame));
    expect(container.textContent).toBe('Loading…');
    act(() => bridge.deliver({ group: 'changes', count: 0, sections: [] }));
    expect(container.textContent).toBe('Nothing here');
  });
});
