// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { baseDeclarations, mediaDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { changeWorldLayout, openWorldLayout, worldLayoutState } = await import('@/lib/canvas/worldLayoutStore');
const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { WorldObjectBar } = await import('../worldBoard/WorldObjectBar');
const { forgetBuildHistory } = await import('./buildHistory');
const { buildState, leaveBuild, offerMovables, pickPiece, sayInBuild } = await import('./worldBuildStore');

/* regression: the World had no way to move what stands on its ground: Build's button, its row of modes, its menus and its line. */
const setConnecting = vi.fn(), setCanvasGesture = vi.fn(), cancelPlacing = vi.fn();
let shell: HTMLElement, host: HTMLElement;

beforeEach(() => {
  localStorage.clear();
  openWorldLayout('someone:else');
  openWorldLayout(null);
  shell = document.createElement('div');
  shell.dataset.canvasShell = '';
  shell.innerHTML = '<div class="aw-stage"></div><div></div>';
  host = shell.lastElementChild as HTMLElement;
  document.body.append(shell);
});
afterEach(() => { cleanup(); leaveBuild(); forgetBuildHistory(); shell.remove(); vi.clearAllMocks(); });

interface State { canEdit?: boolean; tool?: object; placing?: object | null }
const view = ({ canEdit = true, tool = {}, placing = null }: State) => <CanvasTestValues
  boardState={{ surface: 'room', surfaceOrigin: null, phoneViewport: false, presentMode: false, objectPickerOpen: false, drawing: null, canvasGesture: 'pan', setCanvasGesture, connecting: null, setConnecting, closeMoreMenu: vi.fn(), setTemplateOpen: vi.fn(), toggleMoreMenu: vi.fn(), stopTalktrack: null, talktrackOpen: false, ...tool } as never}
  sessionState={{ dockPanel: null, openCardId: null } as never}
  runtime={{ cardsEditable: canEdit } as never}
  host={{}}
  session={{ canEdit }}
  actions={{ handlers: {}, files: {}, editing: {}, interaction: {}, brain: {}, intake: { placing, cancelPlacing } } as never}
><WorldObjectBar /></CanvasTestValues>;
function open(state: State = {}) {
  const { rerender } = render(view(state), { container: host });
  return (next: State) => rerender(view(next));
}
const button = () => within(screen.getByRole('toolbar', { name: 'Arrange and view the ground' })).getByRole('button', { name: 'Build' });
const build = (state: State = {}) => { const again = open(state); fireEvent.click(button()); return again; };
const modes = () => within(screen.getByRole('toolbar', { name: 'Build: what to move' }));
const line = () => screen.getByTestId('world-build-status');

it('regression: Build opens the row of modes at the head of the stage, in the mockup\'s order, and takes the keyboard there and back', () => {
  build();
  expect(button()).toHaveAttribute('aria-pressed', 'true');
  expect(shell.querySelector('.aw-stage')).toContainElement(screen.getByTestId('world-build-row'));
  expect(modes().getAllByRole('button').map((one) => one.textContent)).toEqual(['Object', 'System', 'Session', 'Landscape', 'Move here…', 'Done']);
  expect(modes().getByRole('button', { name: 'Object' })).toHaveFocus();
  expect(modes().getByRole('button', { name: 'Object' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(line()).getByRole('status')).toHaveTextContent('Drag an object, building, town, kiosk or HQ. Drag empty ground to pan.');
  const done = modes().getByRole('button', { name: 'Done' });
  done.focus();
  fireEvent.click(done);
  expect(screen.queryByTestId('world-build-row')).toBeNull();
  expect(button()).toHaveFocus();
  expect(button()).toHaveAttribute('aria-pressed', 'false');
});

it('regression: one tool is in hand: Build puts the others down, and each of them ends Build', () => {
  const again = build();
  expect(setConnecting).toHaveBeenCalledWith(null);
  expect(setCanvasGesture).toHaveBeenCalledWith('pan');
  expect(cancelPlacing).toHaveBeenCalledTimes(1);
  const others: State[] = [{ tool: { connecting: { from: null } } }, { tool: { canvasGesture: 'select' } }, { placing: { kind: 'note' } }, { tool: { drawing: { tool: 'pen' } } }, { tool: { presentMode: true } }];
  for (const other of others) {
    again({});
    if (!buildState().on) fireEvent.click(button());
    expect(buildState().on).toBe(true);
    again(other);
    expect(buildState().on, JSON.stringify(other)).toBe(false);
    expect(screen.queryByTestId('world-build-row')).toBeNull();
  }
});

it('regression: who may change nothing here sees why Build does nothing', () => {
  openWorldLayout('person:workspace');
  build({ canEdit: false });
  expect(button()).toHaveAttribute('aria-disabled', 'true');
  expect(button()).toHaveAttribute('title', 'You can look around this session, but you cannot change it.');
  expect(buildState().on).toBe(false);
});

it('regression: who may not change the workspace\'s ground moves objects, and is told why the landscape stays', () => {
  openWorldLayout('person:workspace');
  build();
  expect(within(line()).getByRole('status')).toHaveTextContent('Drag an object to move it. Drag empty ground to pan.');
  const landscape = modes().getByRole('button', { name: 'Landscape' });
  expect(landscape).toHaveAttribute('aria-disabled', 'true');
  expect(landscape).toHaveAttribute('title', 'Your role in this workspace cannot change the landscape');
  fireEvent.click(landscape);
  expect(buildState().mode).toBe('object');
  expect(screen.queryByTestId('world-landscape-menu')).toBeNull();
});

it('regression: Landscape opens with what can be put down; a choice stays in hand until it is chosen again', () => {
  build();
  fireEvent.click(modes().getByRole('button', { name: 'Landscape' }));
  const menu = () => within(screen.getByTestId('world-landscape-menu'));
  expect(menu().getAllByRole('button').map((one) => one.textContent)).toEqual(['Pine', 'Path', 'Lamp', 'Plaza', 'Grass', 'Sand', 'Water']);
  fireEvent.click(menu().getByRole('button', { name: 'Path' }));
  expect(buildState()).toMatchObject({ mode: 'landscape', paint: 'path' });
  expect(screen.queryByTestId('world-landscape-menu')).toBeNull();
  // The ground says what it waits for, so the line says nothing beside it.
  expect(within(line()).getByRole('status')).toBeEmptyDOMElement();
  fireEvent.click(modes().getByRole('button', { name: 'Landscape' }));
  expect(menu().getByRole('button', { name: 'Path' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(menu().getByRole('button', { name: 'Path' }));
  expect(buildState()).toMatchObject({ mode: 'landscape', paint: null });
});

it('regression: Move here lists what the World offers under its kinds, and takes what is chosen in hand', () => {
  build();
  act(() => offerMovables([
    { key: 'o', name: 'Brief', group: 'object', carry: { kind: 'row', id: 'object:a' } },
    { key: 's', name: 'Launch', group: 'system', carry: { kind: 'system', ids: ['object:a', 'object:b'] } },
    { key: 'l', name: 'Make Town', group: 'landmark', carry: { kind: 'row', id: 'town:make' } },
  ]));
  fireEvent.click(modes().getByRole('button', { name: 'Move here…' }));
  const menu = screen.getByRole('dialog', { name: 'Move to current view' });
  expect([...menu.querySelectorAll('.bf-iconbar__caption')].map((one) => one.textContent)).toEqual(['Landmarks', 'Systems', 'Objects']);
  // A short list needs no search.
  expect(within(menu).queryByRole('searchbox')).toBeNull();
  fireEvent.click(within(menu).getByRole('button', { name: 'Launch' }));
  expect(buildState().carry).toEqual({ kind: 'system', ids: ['object:a', 'object:b'] });
  expect(screen.queryByTestId('world-move-menu')).toBeNull();
});

it('regression: a long list is found by name, and says when there is nothing', () => {
  build();
  act(() => offerMovables(Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, name: `Note ${i}`, group: 'object' as const, carry: { kind: 'row' as const, id: `object:${i}` } }))));
  fireEvent.click(modes().getByRole('button', { name: 'Move here…' }));
  const menu = within(screen.getByTestId('world-move-menu')), find = menu.getByRole('searchbox', { name: 'Find by name' });
  fireEvent.change(find, { target: { value: 'note 19' } });
  expect(menu.getAllByRole('button').map((one) => one.textContent)).toEqual(['Note 19']);
  fireEvent.change(find, { target: { value: 'nowhere' } });
  expect(menu.getByRole('status')).toHaveTextContent('Nothing found that you can move.');
});

it('regression: a refusal is said in words in place of the hint', () => {
  build();
  act(() => sayInBuild('Water. Choose green ground.'));
  expect(within(line()).getByRole('status')).toHaveTextContent('Water. Choose green ground.');
  expect(line()).toHaveAttribute('data-problem', 'true');
  act(() => sayInBuild(null));
  expect(line()).not.toHaveAttribute('data-problem');
});

it('regression: a piece that was clicked is named: a path can be turned, anything can be removed', async () => {
  await changeWorldLayout({ decor: { 'd-1': { kind: 'path', x: 3, z: 4 } } });
  build();
  act(() => pickPiece({ part: 'decor', id: 'd-1' }));
  expect(line()).toHaveTextContent('Path');
  await act(async () => { fireEvent.click(within(line()).getByRole('button', { name: 'Rotate' })); });
  expect(worldLayoutState().layout.decor['d-1']).toEqual({ kind: 'path', x: 3, z: 4, turned: true });
  act(() => pickPiece({ part: 'decor', id: 'd-1' }));
  await act(async () => { fireEvent.click(within(line()).getByRole('button', { name: 'Remove' })); });
  expect(worldLayoutState().layout.decor).toEqual({});
  act(() => pickPiece({ part: 'scenery', id: 'pine:12' }));
  expect(line()).toHaveTextContent('Pine');
  expect(within(line()).queryByRole('button', { name: 'Rotate' })).toBeNull();
  await act(async () => { fireEvent.click(within(line()).getByRole('button', { name: 'Remove' })); });
  expect(worldLayoutState().layout.scenery).toEqual({ 'pine:12': { off: true } });
  expect(buildState().picked).toBeNull();
});

it('regression: the pier is fixed: it can be removed, and no Move is offered for it', () => {
  build();
  act(() => pickPiece({ part: 'scenery', id: 'pier:0' }));
  expect(within(line()).getAllByRole('button').map((one) => one.textContent)).toEqual(['Remove']);
  act(() => pickPiece({ part: 'scenery', id: 'boat:0' }));
  expect(within(line()).getAllByRole('button').map((one) => one.textContent)).toEqual(['Move', 'Remove']);
});

it('regression: a piece that is on the ground already is chosen by name, then moved, turned or removed, without a pointer', async () => {
  await changeWorldLayout({ decor: { 'd-1': { kind: 'path', x: 3, z: 4 }, 'd-2': { kind: 'path', x: 9, z: 4 } } });
  build();
  const second = { part: 'decor', id: 'd-2' } as const;
  act(() => offerMovables([
    { key: 'p1', name: 'path', group: 'landscape', carry: { kind: 'piece', piece: { part: 'decor', id: 'd-1' } } },
    { key: 'p2', name: 'path', group: 'landscape', carry: { kind: 'piece', piece: second } },
    { key: 'p3', name: 'pine', group: 'landscape', carry: { kind: 'piece', piece: { part: 'scenery', id: 'pine:12' } } },
  ]));
  fireEvent.click(modes().getByRole('button', { name: 'Move here…' }));
  const menu = within(screen.getByTestId('world-move-menu'));
  expect(menu.getByText('Landscape')).toBeInTheDocument();
  expect(menu.getAllByRole('button').map((one) => one.textContent)).toEqual(['Path 1', 'Path 2', 'Pine 1']);
  fireEvent.click(menu.getByRole('button', { name: 'Path 2' }));
  expect(buildState()).toMatchObject({ mode: 'landscape', picked: second, carry: null });
  expect(line()).toHaveTextContent('Path 2');
  expect(within(line()).getAllByRole('button').map((one) => one.textContent)).toEqual(['Move', 'Rotate', 'Remove']);
  const moveIt = within(line()).getByRole('button', { name: 'Move' });
  moveIt.focus();
  fireEvent.click(moveIt);
  expect(buildState().carry).toEqual({ kind: 'piece', piece: second });
  // The button went with the piece that is in hand now; the keyboard stays in the row.
  expect(modes().getByRole('button', { name: 'Landscape' })).toHaveFocus();
});

const KGV ='../../../../../packages/knowledge-graph-view/src/stage/world';
const css = (path: string) => readFileSync(resolve(__dirname, path), 'utf8');

it('regression: what waits for its spot and a session\'s own bar stand under the row, never behind it', () => {
  const own = css('worldBuild.module.css');
  expect(baseDeclarations(own, ':global(.aw-stage):has(.place)')).toBe('--aw-notice-top:64px;');
  expect(mediaDeclarations(own, '@media (max-width:950px)', ':global(.aw-stage):has(.place)')).toBe('--aw-notice-top:113px;');
  expect(baseDeclarations(css(`${KGV}/field/field.css`), '.aw-field-notice')).toContain('top:var(--aw-notice-top,64px)');
  expect(baseDeclarations(css(`${KGV}/sessions/sessionWork.css`), '.aw-session-bar')).toContain('top:var(--aw-notice-top,60px)');
});

it('regression: an agent\'s question at the head of the stage stands under the row and its line, and where it stood without them', () => {
  const ask = baseDeclarations(css('../../../../../packages/knowledge-graph-view/src/viewSpec/agentWorldSurface.css'), '.aw-ask-overlay');
  expect(ask).toContain('top:calc(var(--aw-notice-top,-52px) + 60px)');
});

it('regression: at 360 px the row stays on the screen and scrolls, its buttons a finger high, in the theme\'s colours', () => {
  const own = css('worldBuild.module.css');
  build();
  expect(screen.getByTestId('world-build-row')).toHaveClass('aw-stage-head');
  expect(baseDeclarations(css('../../../../../packages/knowledge-graph-view/src/viewSpec/worldHud.css'), '.aw-stage-head')).toContain('max-width:calc(100% - var(--aw-panel,0px) - 16px)');
  expect(baseDeclarations(own, '.row')).toContain('overflow-x:auto');
  expect(mediaDeclarations(own, '@media (max-width:767px), (pointer:coarse)', '.row')).toContain('--bf-ctl-size:44px');
  expect(own).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
});
