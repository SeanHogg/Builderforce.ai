// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia } from '@/test/phoneViewport';
import look from './worldBarLook.module.css';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { openWorldLayout } = await import('@/lib/canvas/worldLayoutStore');
const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { WorldObjectBar } = await import('./WorldObjectBar');
const { WorldViewsSlotProvider, useWorldViewsPlace } = await import('./worldViewsSlot');
const { WORLD_BAR_ACTIONS } = await import('./useWorldBar');

const setObjectPicker = vi.fn();
const onConnect = vi.fn();
const openWorldAgent = vi.fn();
const showApp = vi.fn();
const stopTalktrack = vi.fn();
const closeMoreMenu = vi.fn();
const setTemplateOpen = vi.fn();
const showCity = vi.fn();
const setDrawing = vi.fn();
const setCanvasGesture = vi.fn();
const setConnecting = vi.fn();
const camera = { fit: vi.fn(), fromAbove: vi.fn() };
/** What the session's actions do (`useCanvasHandlers`), and the history's own opener. */
const does = { undo: vi.fn(), redo: vi.fn(), run: vi.fn(), present: vi.fn(), talktrack: vi.fn(), standup: vi.fn() };
const openHistory = vi.fn();
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

/** Stands in for the World: draws its views into the place the bar keeps for them, and can ask for them. */
function World() {
  const views = useWorldViewsPlace();
  return <>{views?.mount && createPortal(<div role="menu"><button type="button" onClick={showCity}>City</button></div>, views.mount)}
    <output data-testid="world-can-open">{String(Boolean(views?.open))}</output>
    <i data-testid="world-asks" onClick={() => views?.open?.()} /></>;
}

interface Bar { /** More session actions on offer, by id. */ offered?: readonly string[]; surface?: string; editable?: boolean; drawing?: object | null; phone?: boolean; openCardId?: string | null; objectPickerOpen?: boolean; canvasGesture?: string; canEdit?: boolean; standup?: object; hosted?: boolean; container?: HTMLElement; selected?: string[]; recording?: boolean; presentMode?: boolean; connecting?: { from: string | null; to?: string } | null; connectHeld?: ReadonlySet<string> }
function view({ offered = [], surface = 'room', editable = true, drawing = null, phone = false, openCardId = null, objectPickerOpen = false, canvasGesture = 'pan', canEdit = true, standup = {}, hosted = false, selected = [], recording = false, presentMode = false, connecting = null, connectHeld }: Bar) {
  const handlers = { ...Object.fromEntries(offered.map((id) => [id, { run: vi.fn() }])), ...Object.fromEntries(Object.entries(does).map(([id, run]) => [id, { run }])), standup: { run: does.standup, ...standup } };
  return <CanvasTestValues
    board={{ worldCameraRef: { current: camera } } as never}
    boardState={{ surface, surfaceOrigin: null, phoneViewport: phone, presentMode, objectPickerOpen, setObjectPicker, setNodePanel: vi.fn(), drawing, setDrawing, canvasGesture, setCanvasGesture, connecting, setConnecting, closeMoreMenu, setTemplateOpen, toggleMoreMenu: vi.fn(), stopTalktrack: recording ? stopTalktrack : null, talktrackOpen: false } as never}
    sessionState={{ dockPanel: null, openCardId } as never}
    runtime={{ cardsEditable: editable, effectiveSelectedIds: selected, showApp } as never}
    host={{}}
    session={{ canEdit }}
    actions={{ handlers, files: { openHistory }, editing: {}, interaction: { onConnect, connectHeld }, brain: { openWorldAgent } } as never}
  ><WorldViewsSlotProvider><World /><WorldObjectBar hosted={hosted} /></WorldViewsSlotProvider></CanvasTestValues>;
}
function bar({ container, ...state }: Bar = {}) {
  const { rerender } = render(view(state), container && { container });
  return (next: Bar) => rerender(view(next));
}
const inBar = () => within(screen.getByRole('toolbar', { name: 'Arrange and view the ground' }));
const barNames = () => inBar().getAllByRole('button').map((button) => button.textContent);
const openTools = () => { fireEvent.click(screen.getByTestId('world-tools-button')); return within(screen.getByTestId('world-tools-menu')); };

describe('the bar over the World\'s ground', () => {
  it('adds, shows the map, and its Tools select several and draw from above', () => {
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Add object' }));
    expect(setObjectPicker).toHaveBeenCalledWith({ anchor: { x: expect.any(Number), y: expect.any(Number) } });
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(openWorldAgent).toHaveBeenLastCalledWith(undefined, { tab: 'map' });
    fireEvent.click(screen.getByRole('button', { name: 'Systems' }));
    expect(openWorldAgent).toHaveBeenLastCalledWith(undefined, { tab: 'systems' });
    fireEvent.click(openTools().getByRole('button', { name: 'Select several' }));
    expect(setCanvasGesture.mock.calls[0]![0]('pan')).toBe('select');
    fireEvent.click(openTools().getByRole('button', { name: 'Draw' }));
    expect(camera.fromAbove).toHaveBeenCalledTimes(1);
    expect(setDrawing).toHaveBeenCalledWith(expect.objectContaining({ tool: expect.any(String) }));
  });

  it('regression: the bar is the mockup\'s, in its order', () => {
    bar();
    expect(barNames()).toEqual(['Build', 'Add object', 'Systems', 'Map', 'Connect', 'Tools', 'Agents', 'Views', 'Undo canvas change', 'Redo canvas change']);
  });

  it('regression: Tools lists the World, the session and the workspace under their names, the app among them', () => {
    bar();
    const menu = openTools();
    expect([...screen.getByTestId('world-tools-menu').querySelectorAll('.bf-iconbar__caption')].map((caption) => caption.textContent)).toEqual(['World', 'Session', 'Workspace']);
    fireEvent.click(menu.getByRole('button', { name: 'App' }));
    expect(showApp).toHaveBeenCalledTimes(1);
  });

  it('regression: Connect joins the two selected objects, and with any other number is taken in hand to pick them, from the one that is selected', () => {
    const again = bar({ selected: ['a', 'b'] });
    fireEvent.click(inBar().getByRole('button', { name: 'Connect' }));
    expect(onConnect).toHaveBeenCalledExactlyOnceWith({ source: 'a', target: 'b', sourceHandle: null, targetHandle: null });
    expect(setConnecting).not.toHaveBeenCalled();
    for (const [selected, from] of [[[], null], [['a'], 'a'], [['a', 'b', 'c'], null]] as const) {
      again({ selected: [...selected] });
      const connect = inBar().getByRole('button', { name: 'Connect' });
      expect(connect).not.toHaveAttribute('aria-disabled', 'true');
      expect(connect).toHaveAttribute('title', 'Choose two objects to connect');
      fireEvent.click(connect);
      expect(setConnecting).toHaveBeenLastCalledWith({ from });
      // The selecting box is put down for it.
      expect(setCanvasGesture).toHaveBeenLastCalledWith('pan');
    }
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('regression: Connect in hand looks pressed, and is put down by pressing it again and with the bar', () => {
    const again = bar({ connecting: { from: null } });
    const connect = inBar().getByRole('button', { name: 'Connect' });
    expect(connect).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(connect);
    expect(setConnecting).toHaveBeenLastCalledWith(null);
    setConnecting.mockClear();
    again({ connecting: { from: null }, presentMode: true });
    expect(setConnecting).toHaveBeenCalledWith(null);
  });

  it('regression: an object another person holds is no end: with two selected Connect says so, and alone it is not started from', () => {
    const connectHeld = new Set(['b']);
    const again = bar({ selected: ['a', 'b'], connectHeld });
    const connect = () => inBar().getByRole('button', { name: 'Connect' });
    expect(connect()).toHaveAttribute('aria-disabled', 'true');
    expect(connect()).toHaveAttribute('title', 'This object is being edited by another collaborator');
    fireEvent.click(connect());
    expect(onConnect).not.toHaveBeenCalled();
    again({ selected: ['b'], connectHeld });
    fireEvent.click(connect());
    expect(setConnecting).toHaveBeenLastCalledWith({ from: null });
  });

  it('regression: a selection of several names Tools and heads it with what can be done to it', () => {
    bar({ selected: ['a', 'b', 'c'] });
    expect(screen.getByTestId('world-tools-button')).toHaveTextContent('3 selected');
    const chosen = within(openTools().getByRole('toolbar', { name: '3 selected' }));
    expect(chosen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Focus', 'Duplicate', 'Align', 'Frame', 'Lock', 'Hide', 'Clear selection']);
  });

  it('regression: Agents opens the session\'s agents', () => {
    bar();
    fireEvent.click(inBar().getByRole('button', { name: 'Agents' }));
    expect(openWorldAgent).toHaveBeenCalledExactlyOnceWith();
  });

  it('regression: the World\'s own views open from the bar, close on a pick, and the World can open them too', () => {
    const again = bar();
    const button = inBar().getByRole('button', { name: 'Views' });
    expect(screen.queryByRole('button', { name: 'City' })).toBeNull();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(within(screen.getByTestId('world-views-menu')).getByRole('button', { name: 'City' }));
    expect(showCity).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('world-views-menu')).toBeNull();
    fireEvent.click(screen.getByTestId('world-asks'));
    expect(screen.getByTestId('world-views-menu')).toBeInTheDocument();
    // Put away, the bar has nothing to open them with, and says so.
    again({ drawing: { tool: 'pen' } });
    expect(screen.getByTestId('world-can-open')).toHaveTextContent('false');
  });

  it('regression: Tab out of the World\'s views closes them', () => {
    bar();
    fireEvent.click(inBar().getByRole('button', { name: 'Views' }));
    const city = screen.getByRole('button', { name: 'City' });
    city.focus();
    fireEvent.keyDown(city, { key: 'Tab' });
    expect(screen.queryByTestId('world-views-menu')).toBeNull();
  });

  it('regression: Tools puts the board\'s own menu away, which hangs on the same button', () => {
    bar();
    openTools();
    expect(closeMoreMenu).toHaveBeenCalledTimes(1);
    expect(setTemplateOpen).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('regression: an open menu goes with the bar, and does not come back with it', () => {
    const again = bar();
    openTools();
    again({ presentMode: true });
    expect(screen.queryByTestId('world-tools-menu')).toBeNull();
    again({});
    expect(screen.getByTestId('world-tools-button')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('world-tools-menu')).toBeNull();
  });

  it('regression: the board\'s own menu is closed with the bar, so it does not open by itself when the bar is back', () => {
    const again = bar();
    expect(closeMoreMenu).not.toHaveBeenCalled();
    again({ drawing: { tool: 'pen' } });
    expect(closeMoreMenu).toHaveBeenCalled();
    expect(setTemplateOpen).toHaveBeenLastCalledWith(false);
  });

  it('regression: on a phone Add, Tools, Undo and Redo come first, so they are in sight at 360 px', () => {
    bar({ phone: true });
    expect(barNames().slice(0, 4)).toEqual(['Add object', 'Tools', 'Undo canvas change', 'Redo canvas change']);
    // 44 px each, beside the bar's own edges (the text is hidden there: `worldBarLook.module.css`).
    expect(4 * 44).toBeLessThan(360 - 16 - 10);
  });

  it('regression: what the phone\'s + sheet leaves out is in the bar or its Tools', () => {
    bar({ phone: true, offered: WORLD_BAR_ACTIONS });
    openTools();
    for (const id of WORLD_BAR_ACTIONS) expect(document.querySelectorAll(`[data-iconbar-item="${id}"]`), id).toHaveLength(1);
  });

  it('regression: it is one row with one Tab stop, and the arrow keys reach every icon, Systems and Map too', () => {
    bar();
    const icons = inBar().getAllByRole('button');
    expect(icons).toHaveLength(10);
    expect(icons.filter((icon) => icon.tabIndex === 0)).toEqual([icons[0]]);
    icons[0]!.focus();
    for (const next of icons.slice(1)) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
      expect(next).toHaveFocus();
      expect(next).toHaveAttribute('tabindex', '0');
    }
    for (const name of ['Systems', 'Map']) expect(icons).toContain(screen.getByRole('button', { name }));
  });

  it.each([['the web on a desktop', {}], ['the web on a phone', { phone: true }], ['a host that draws the World', { hosted: true }]])('regression: undo and redo are in the bar, and play, present, recording, the standup and the history in its Tools (%s)', (_where, state) => {
    bar(state);
    const row = within(screen.getByRole('toolbar', { name: 'Arrange and view the ground' }));
    for (const [name, run] of [['Undo canvas change', does.undo], ['Redo canvas change', does.redo]] as const) {
      fireEvent.click(row.getByRole('button', { name }));
      expect(run, name).toHaveBeenCalledTimes(1);
    }
    const tools = row.getByRole('button', { name: 'Tools' });
    for (const [name, run] of [['Run workflow', does.run], ['Present', does.present], ['Record walkthrough', does.talktrack], ['Start standup', does.standup], ['History', openHistory]] as const) {
      expect(row.queryByRole('button', { name }), name).toBeNull();
      expect(tools).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(tools);
      expect(tools).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(within(screen.getByTestId('world-tools-menu')).getByRole('button', { name }));
      expect(run, name).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('world-tools-menu')).toBeNull();
    }
  });

  it('regression: a viewer has nothing to undo, a standup that cannot start does nothing, and a running one offers to finish', () => {
    bar({ canEdit: false, standup: { disabled: true } });
    for (const name of ['Undo canvas change', 'Redo canvas change']) expect(screen.queryByRole('button', { name })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tools' }));
    const standup = screen.getByRole('button', { name: 'Start standup' });
    expect(standup).toHaveAttribute('aria-disabled', 'true');
    expect(standup).toHaveAttribute('title', 'Start a standup with everyone on this canvas');
    fireEvent.click(standup);
    expect(does.standup).not.toHaveBeenCalled();
    cleanup();
    bar({ standup: { active: true } });
    expect(openTools().getByRole('button', { name: 'Finish standup' })).toBeInTheDocument();
  });

  it('regression: who may only build on the workspace\'s ground can take that back', () => {
    openWorldLayout(null);
    try {
      bar({ canEdit: false });
      for (const name of ['Undo canvas change', 'Redo canvas change']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    } finally { cleanup(); openWorldLayout('someone:else'); }
  });

  it('regression: Add object shows its text', () => {
    bar();
    expect(screen.getByRole('button', { name: 'Add object' })).toHaveAttribute('data-shown', 'true');
  });

  it('regression: in a World its host draws, a narrow bar offers no fold for rows that are not folded there', () => {
    bar({ hosted: true, phone: true });
    expect(screen.queryByRole('button', { name: 'Questions and timeline' })).toBeNull();
    expect(screen.getByTestId('world-object-bar')).not.toHaveAttribute('data-tools');
  });

  it('regression: Select several stays pressed while the picker that Add opened is open too', () => {
    bar({ objectPickerOpen: true, canvasGesture: 'select' });
    expect(screen.getByRole('button', { name: 'Add object' })).toHaveAttribute('aria-pressed', 'true');
    expect(openTools().getByRole('button', { name: 'Select several' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('regression: what acts once is not announced as a switch that is off, and the row\'s name covers arranging and looking', () => {
    bar();
    openTools();
    for (const name of ['Draw', 'Connect', 'App', 'Systems', 'Map']) expect(screen.getByRole('button', { name })).not.toHaveAttribute('aria-pressed');
    expect(screen.getByRole('toolbar', { name: 'Arrange and view the ground' })).toBeInTheDocument();
  });

  it('regression: on a phone one icon brings out the questions and the timeline, and puts them away again', () => {
    bar({ phone: true });
    const row = screen.getByTestId('world-object-bar');
    const tools = screen.getByRole('button', { name: 'Questions and timeline' });
    expect(row).toHaveAttribute('data-tools', 'folded');
    fireEvent.click(tools);
    expect(row).toHaveAttribute('data-tools', 'open');
    expect(tools).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(tools);
    expect(row).toHaveAttribute('data-tools', 'folded');
  });

  it('regression: the bar stands over the timeline\'s real height, also when a recorded time wraps, and over none once it is folded', async () => {
    let height = 64;
    const resized = new Set<ResizeObserverCallback>();
    vi.stubGlobal('ResizeObserver', class { constructor(private cb: ResizeObserverCallback) {} observe() { resized.add(this.cb); } unobserve() {} disconnect() { resized.delete(this.cb); } });
    const shell = document.createElement('div'), timeline = document.createElement('footer');
    shell.dataset.canvasShell = '';
    timeline.className = 'aw-timeline';
    Object.defineProperty(timeline, 'offsetHeight', { get: () => height });
    shell.append(timeline, document.createElement('div'));
    document.body.append(shell);
    const foot = () => shell.style.getPropertyValue('--world-foot');
    try {
      bar({ phone: true, container: shell.lastElementChild as HTMLElement });
      expect(foot()).toBe('');
      const tools = screen.getByRole('button', { name: 'Questions and timeline' });
      fireEvent.click(tools);
      expect(foot()).toBe('64px');
      height = 203;
      for (const cb of resized) cb([], {} as ResizeObserver);
      await waitFor(() => expect(foot()).toBe('203px'));
      fireEvent.click(tools);
      expect(foot()).toBe('');
    } finally {
      cleanup();
      shell.remove();
      vi.unstubAllGlobals();
    }
  });

  it('a desktop, where both are always out, has no such icon and folds nothing', () => {
    bar();
    expect(screen.getByTestId('world-object-bar')).not.toHaveAttribute('data-tools');
    expect(screen.queryByRole('button', { name: 'Questions and timeline' })).toBeNull();
  });

  it('offers a reader who cannot edit only looking and selecting', () => {
    bar({ editable: false });
    expect(screen.queryByRole('button', { name: 'Add object' })).toBeNull();
    const menu = openTools();
    expect(menu.queryByRole('button', { name: 'Draw' })).toBeNull();
    expect(menu.getByRole('button', { name: 'Select several' })).toBeInTheDocument();
  });

  it.each([false, true])('regression: the row inside the styled box is the toolbar, by its translated name (phone: %s)', (phone) => {
    bar({ phone });
    const toolbar = screen.getByRole('toolbar', { name: 'Arrange and view the ground' });
    expect(toolbar.parentElement).toBe(screen.getByTestId('world-object-bar'));
    expect(within(toolbar).getAllByRole('button')).toHaveLength(screen.getAllByRole('button').length);
  });

  it('regression: beside a conversation open in the panel it keeps undo, redo, Tools, Agents and Views, and drops only what acts on the ground', () => {
    bar({ surface: 'chat', selected: ['a', 'b'] });
    expect(barNames()).toEqual(['Tools', 'Agents', 'Views', 'Undo canvas change', 'Redo canvas change']);
    const menu = openTools();
    for (const name of ['Select several', 'Draw', 'Focus']) expect(menu.queryByRole('button', { name }), name).toBeNull();
    expect(menu.getByRole('button', { name: 'Start standup' })).toBeInTheDocument();
  });

  const AWAY: [string, number, Bar][] = [
    ['the conversation is open in the panel of a window under 1150 px', 1149, { surface: 'chat' }],
    ['a card is open in a window under 1150 px', 1149, { openCardId: 'n1' }],
    ['the pen is in hand', 1600, { drawing: { tool: 'pen' } }],
    ['the board is presented', 1600, { presentMode: true }],
    ['a card covers the phone', 360, { phone: true, openCardId: 'n1' }],
  ];
  it.each(AWAY)('steps aside while %s', (_when, width, state) => {
    const window = installMatchMedia(width);
    try {
      bar(state);
      expect(screen.queryByTestId('world-object-bar')).toBeNull();
      expect(screen.queryByTestId('world-stop-bar')).toBeNull();
    } finally { cleanup(); window.restore(); }
  });

  it.each(AWAY)('regression: a running recording and a running standup keep a Stop while %s', (_when, width, state) => {
    const window = installMatchMedia(width);
    try {
      bar({ ...state, recording: true, standup: { active: true } });
      const stop = within(screen.getByTestId('world-stop-bar'));
      expect(screen.getByTestId('world-stop-bar')).not.toHaveClass(look.covered!);
      fireEvent.click(stop.getByRole('button', { name: 'Stop and add to session' }));
      expect(stopTalktrack).toHaveBeenCalledTimes(1);
      fireEvent.click(stop.getByRole('button', { name: 'Finish standup' }));
      expect(does.standup).toHaveBeenCalledTimes(1);
    } finally { cleanup(); window.restore(); }
  });

  it('regression: where only the stylesheet hides the bar, behind a panel of the World\'s own, the Stop is there for it to show', () => {
    bar({ recording: true });
    expect(screen.getByTestId('world-object-bar')).toBeInTheDocument();
    expect(screen.getByTestId('world-stop-bar')).toHaveClass(look.covered!);
  });

  it('with a window of 1150 px the bar stands beside the open panel', () => {
    const window = installMatchMedia(1150);
    try {
      bar({ surface: 'chat' });
      expect(screen.getByTestId('world-object-bar')).toBeInTheDocument();
    } finally { cleanup(); window.restore(); }
  });
});
