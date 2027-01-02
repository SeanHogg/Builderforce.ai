// @vitest-environment jsdom
/** regression: the whole World had no bar and no prompt, only a Build button in the header. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installPhoneViewport } from '@/test/phoneViewport';
import { baseDeclarations, cssRules, mediaDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';

const seen = vi.hoisted(() => ({ signedIn: true, newCanvas: vi.fn(), enter: vi.fn(), brain: null as Record<string, unknown> | null }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ isAuthenticated: seen.signedIn }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: seen.newCanvas }) }));
vi.mock('@/lib/brain', () => ({ useOptionalBrainContext: () => seen.brain }));
vi.mock('@/lib/canvas/WorldSessionsContext', () => ({
  sessionsOnGround: () => null,
  useWorldSessions: () => ({
    enter: seen.enter,
    list: [['s1', 'Shop', true], ['s2', 'To read', false]].map(([id, title, canEdit]) => ({ id, title, canEdit, stand: { on: 'sea' } })),
  }),
}));
// The composer has its own tests: here it is the box and its Send.
vi.mock('@/components/ChatInput', () => ({
  ChatInput: ({ value, onChange, onSubmit, placeholder }: { value: string; onChange: (text: string) => void; onSubmit: () => void; placeholder: string }) => <>
    <textarea aria-label={placeholder} value={value} onChange={(event) => onChange(event.target.value)} /><button type="button" onClick={onSubmit}>Send</button>
  </>,
}));

import { forgetSessionTool, offerWorldSearch, useSessionToolAsked } from '@/lib/canvas/worldAsked';
import { openWorldLayout } from '@/lib/canvas/worldLayoutStore';
import { leaveBuild } from '../worldBuild/worldBuildStore';
import { WholeWorldBar } from './WholeWorldBar';
import { WholeWorldPrompt } from './WholeWorldPrompt';
import { WorldViewsSlotProvider } from './worldViewsSlot';

const openTab = vi.fn();
beforeEach(() => {
  Object.assign(seen, { signedIn: true, brain: null });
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

const brainOf = () => ({ open: false, setOpen: vi.fn(), setContext: vi.fn(), setActiveChatId: vi.fn() });

it('regression: a line sent from the prompt over the whole World opens Brain with it, once', () => {
  const brain = brainOf();
  seen.brain = brain;
  const { rerender } = render(<WholeWorldPrompt hostRef={vi.fn()} />);
  const box = screen.getByRole('textbox', { name: 'Ask Brain about your world…' });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(brain.setOpen).not.toHaveBeenCalled();
  fireEvent.change(box, { target: { value: ' what runs? ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(brain.setActiveChatId).toHaveBeenCalledWith(null);
  expect(brain.setContext).toHaveBeenLastCalledWith({ initialPrompt: 'what runs?' });
  expect(brain.setOpen).toHaveBeenCalledWith(true);
  // While Brain is open its own composer is there instead.
  seen.brain = { ...brain, open: true };
  rerender(<WholeWorldPrompt hostRef={vi.fn()} />);
  expect(screen.queryByTestId('whole-world-prompt')).toBeNull();
  // Brain sent it, and said so where the line is kept.
  seen.brain = { ...brain, open: false };
  rerender(<WholeWorldPrompt hostRef={vi.fn()} />);
  expect(brain.setContext).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('textbox')).toHaveValue('');
});

/** The prompt beside a Brain that keeps its context, as the page's does. */
function withBrain() {
  let redraw = () => undefined as void;
  const now: Record<string, unknown> = {
    setActiveChatId: vi.fn(), setOpen: (open: boolean) => { now.open = open; redraw(); },
    setContext: (patch: Record<string, unknown>) => { Object.assign(now, patch); redraw(); }, open: false,
  };
  function Page() {
    const [, draw] = useState(0);
    redraw = () => draw((n) => n + 1);
    seen.brain = { ...now };
    return <WholeWorldPrompt hostRef={vi.fn()} />;
  }
  render(<Page />);
  return now as { initialPrompt?: string; initialDraft?: string; setOpen(open: boolean): void; setContext(patch: Record<string, unknown>): void };
}
const type = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });

it('regression: text typed before Brain is opened goes into Brain\'s composer', () => {
  const brain = withBrain();
  type('half a line');
  fireEvent.click(screen.getByRole('button', { name: 'Open Brain' }));
  expect(brain.initialDraft).toBe('half a line');
  expect(brain.initialPrompt).toBeUndefined();
});

it('regression: a line that Brain closes without having sent is in the prompt again, and is Brain\'s no more', () => {
  const brain = withBrain();
  type('what runs?');
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(brain.initialPrompt).toBe('what runs?');
  act(() => brain.setOpen(false));
  expect(screen.getByRole('textbox')).toHaveValue('what runs?');
  expect(brain.initialPrompt).toBeUndefined();
  // What was left in Brain's composer comes back the same way.
  type('');
  act(() => brain.setOpen(true));
  act(() => { brain.setOpen(false); brain.setContext({ initialDraft: 'left there' }); });
  expect(screen.getByRole('textbox')).toHaveValue('left there');
  expect(brain.initialDraft).toBeUndefined();
});

it('regression: a prompt another page asks with while Brain is still closed is left to Brain', () => {
  const brain = withBrain();
  act(() => brain.setContext({ initialPrompt: 'set it up' }));
  expect(brain.initialPrompt).toBe('set it up');
  expect(screen.getByRole('textbox')).toHaveValue('');
});

it('regression: on a phone the bar begins as a session\'s does, and the way to the questions and the timeline is in sight', () => {
  const phone = installPhoneViewport(360);
  try {
    bar();
    expect(inBar().getAllByRole('button').map((button) => button.getAttribute('data-iconbar-item')).slice(0, 5)).toEqual(['add', 'menu', 'undo', 'redo', 'tools']);
  } finally { phone.restore(); }
});

it('regression: where the open panel leaves no room the prompt is put away with its text, and the World ends where Brain begins', () => {
  const css = readFileSync(resolve(__dirname, 'slimPrompt.module.css'), 'utf8');
  const open = ':global([data-canvas-shell]:has(.aw-shell[data-open])) .dock';
  expect(mediaDeclarations(css, '@media (max-width:767px)', open)).toContain('visibility:hidden');
  expect(baseDeclarations(css, ':global([data-canvas-shell][data-panel-fills]) .dock')).toContain('visibility:hidden');
  const world = readFileSync(resolve(__dirname, 'wholeWorld.module.css'), 'utf8');
  expect(baseDeclarations(world, '.ground')).toContain('margin-right:var(--brain-dock-right,0px)');
  expect(baseDeclarations(world, '.ground > *')).toContain('--brain-dock-right:0px');
});

it('regression: Brain in the prompt opens the conversation, where its files and modes are', () => {
  const brain = brainOf();
  seen.brain = brain;
  render(<WholeWorldPrompt hostRef={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open Brain' }));
  expect(brain.setOpen).toHaveBeenCalledWith(true);
  expect(brain.setContext).not.toHaveBeenCalled();
});

it('regression: the prompt is one row over the stage, above the timeline, and the rest of it comes out with its use', () => {
  const css = readFileSync(resolve(__dirname, 'slimPrompt.module.css'), 'utf8'), dock = baseDeclarations(css, '.dock');
  expect(dock).toContain('--slim-extra:none;--slim-direction:row');
  expect(dock).toContain('position:absolute');
  // In the middle of what the docks and the panel leave, and never wider than that.
  expect(dock).toContain('transform:translateX(-50%)');
  expect(dock).toContain('- var(--brain-dock-left,0px) - var(--brain-dock-right,0px) - var(--aw-panel,0px)');
  expect(baseDeclarations(css, '.dock::after')).toContain('height:calc(var(--world-foot,64px) + 12px)');
  const inUse = cssRules(css).find(({ body }) => body.includes('--slim-extra:initial'));
  for (const state of [':focus-within', "[aria-expanded='true']", 'textarea:not(:placeholder-shown)', '[data-running]']) expect(inUse?.selectors[0]).toContain(state);
});
