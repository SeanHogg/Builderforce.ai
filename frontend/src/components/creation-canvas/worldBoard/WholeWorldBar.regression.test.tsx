// @vitest-environment jsdom
/** regression: the whole World had no bar, only a Build button in the header. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installPhoneViewport } from '@/test/phoneViewport';
import { baseDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';

const seen = vi.hoisted(() => ({ signedIn: true, newCanvas: vi.fn(), enter: vi.fn() }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ isAuthenticated: seen.signedIn }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: seen.newCanvas }) }));
vi.mock('@/lib/canvas/WorldSessionsContext', () => ({
  sessionsOnGround: () => null,
  useWorldSessions: () => ({
    enter: seen.enter,
    list: [['s1', 'Shop', true], ['s2', 'To read', false]].map(([id, title, canEdit]) => ({ id, title, canEdit, stand: { on: 'sea' } })),
  }),
}));
import { forgetSessionTool, offerWorldSearch, useSessionToolAsked } from '@/lib/canvas/worldAsked';
import { openWorldLayout } from '@/lib/canvas/worldLayoutStore';
import { leaveBuild } from '../worldBuild/worldBuildStore';
import { WholeWorldBar } from './WholeWorldBar';
import { WorldViewsSlotProvider } from './worldViewsSlot';

const openTab = vi.fn();
beforeEach(() => {
  Object.assign(seen, { signedIn: true });
  for (const mock of [seen.newCanvas, seen.enter, openTab]) mock.mockReset();
  seen.newCanvas.mockResolvedValue(true);
  openWorldLayout(null);
});
afterEach(() => { cleanup(); act(() => { leaveBuild(); forgetSessionTool(); }); offerWorldSearch(null); });

const bar = () => render(<div data-canvas-shell=""><div className="aw-stage" /><WorldViewsSlotProvider><WholeWorldBar openTab={openTab} /></WorldViewsSlotProvider></div>);
const inBar = () => within(screen.getByRole('toolbar', { name: 'Arrange and view the ground' }));
const press = (name: string) => fireEvent.click(inBar().getByRole('button', { name }));

it('regression: the whole World has the bar of a session, in the same order', () => {
  bar();
  expect(inBar().getAllByRole('button').map((button) => button.getAttribute('data-iconbar-item')).filter((id) => id !== 'views'))
    .toEqual(['build', 'add', 'systems', 'map', 'connect', 'menu', 'agents', 'undo', 'redo']);
});

it('regression: Systems, Map and Agents open the World\'s own panel', () => {
  bar();
  press('Systems');
  press('Map');
  press('Agents');
  expect(openTab.mock.calls).toEqual([['systems'], ['map'], []]);
});

it('regression: Build is taken in hand on the whole World, and its row stands on the stage', () => {
  const { container } = bar();
  press('Build');
  expect(container.querySelector('.aw-stage')).toContainElement(screen.getByTestId('world-build-row'));
});

it.each([['Add object', 'add'], ['Connect', 'connect']] as const)('regression: %s asks which session, and is in hand in the one that is chosen', (name, tool) => {
  bar();
  press(name);
  const choices = within(screen.getByTestId('world-which-session'));
  // One the person may only read is not offered.
  expect(choices.queryByRole('button', { name: 'To read' })).toBeNull();
  fireEvent.click(choices.getByRole('button', { name: 'Shop' }));
  expect(seen.enter).toHaveBeenCalledWith('s1');
  const take = vi.fn();
  renderHook(() => useSessionToolAsked('s1', take));
  expect(take.mock.calls).toEqual([[tool]]);
});

it('regression: a new session can be made for it, and where none was made nothing is kept for later', async () => {
  bar();
  seen.newCanvas.mockResolvedValue(false);
  press('Add object');
  await act(async () => { fireEvent.click(within(screen.getByTestId('world-which-session')).getByRole('button', { name: 'New session' })); });
  expect(seen.newCanvas).toHaveBeenCalledTimes(1);
  const take = vi.fn();
  renderHook(() => useSessionToolAsked('any', take));
  expect(take).not.toHaveBeenCalled();
});

it('regression: Tools searches the World, and says of a session\'s own tools what they need', () => {
  const search = vi.fn();
  offerWorldSearch(search);
  bar();
  fireEvent.click(screen.getByTestId('world-tools-button'));
  const menu = within(screen.getByTestId('world-tools-menu'));
  const draw = menu.getByRole('button', { name: 'Draw' });
  expect(draw).toHaveAttribute('aria-disabled', 'true');
  expect(draw).toHaveAttribute('title', 'Open a session to use this');
  fireEvent.click(menu.getAllByRole('button')[0]!);
  expect(search).toHaveBeenCalledTimes(1);
});

it('regression: on a phone the bar begins as a session\'s does, and the way to the questions and the timeline is in sight', () => {
  const phone = installPhoneViewport(360);
  try {
    bar();
    expect(inBar().getAllByRole('button').map((button) => button.getAttribute('data-iconbar-item')).slice(0, 5)).toEqual(['add', 'menu', 'undo', 'redo', 'tools']);
  } finally { phone.restore(); }
});

it('regression: the World ends where Brain begins', () => {
  const world = readFileSync(resolve(__dirname, 'wholeWorld.module.css'), 'utf8');
  expect(baseDeclarations(world, '.ground')).toContain('margin-right:var(--brain-dock-right,0px)');
  expect(baseDeclarations(world, '.ground > *')).toContain('--brain-dock-right:0px');
});
