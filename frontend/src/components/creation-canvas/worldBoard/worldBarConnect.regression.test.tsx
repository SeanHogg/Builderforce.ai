// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { WorldObjectBar } = await import('./WorldObjectBar');
const { default: look } = await import('./worldBarLook.module.css');

/*
 * regression: the bar's Connect went round the board's connection rule. Out of a step that decides it stored an arm with no name, which
 * a run always follows; it was offered while somebody else held the object; and it did not say which of the two it starts from.
 */
const onConnect = vi.fn();
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const node = (id: string, title: string, data: object) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { title, ...data } });
const nodes = [node('s', 'Decide', { kind: 'flowStep', stepKind: 'branch' }), node('a', 'Brief', { kind: 'note' }), node('b', 'Draft', { kind: 'note' })];

const bar = (selected: string[], connectLocked = false, tool: object = {}) => <CanvasTestValues
  board={{ nodes } as never}
  boardState={{ surface: 'room', surfaceOrigin: null, phoneViewport: false, presentMode: false, objectPickerOpen: false, drawing: null, canvasGesture: 'pan', closeMoreMenu: vi.fn(), setTemplateOpen: vi.fn(), toggleMoreMenu: vi.fn(), stopTalktrack: null, talktrackOpen: false, ...tool } as never}
  sessionState={{ dockPanel: null, openCardId: null } as never}
  runtime={{ cardsEditable: !connectLocked, effectiveSelectedIds: selected } as never}
  host={{}}
  actions={{ handlers: {}, files: {}, editing: {}, interaction: { onConnect, connectLocked }, brain: {} } as never}
><WorldObjectBar /></CanvasTestValues>;
const connect = () => screen.getByRole('button', { name: 'Connect' });

it('regression: from a step that decides it asks which way out, and connects by that one', () => {
  render(bar(['s', 'a']));
  fireEvent.click(connect());
  expect(onConnect).not.toHaveBeenCalled();
  const ways = within(screen.getByTestId('world-connect-menu')).getAllByRole('button');
  // The arrow keys only go through them: nothing is connected before one is pressed.
  ways[0]!.focus();
  fireEvent.keyDown(ways[0]!, { key: 'ArrowDown' });
  expect(onConnect).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByTestId('world-connect-menu')).getByRole('button', { name: 'false' }));
  expect(onConnect).toHaveBeenCalledExactlyOnceWith({ source: 's', target: 'a', sourceHandle: 'outlet:false', targetHandle: null });
  expect(screen.queryByTestId('world-connect-menu')).toBeNull();
});

it('regression: with both ends picked by the tool, the question of which way out opens by itself and the tool is put down', () => {
  const setConnecting = vi.fn();
  render(bar(['s', 'a'], false, { connecting: { from: 's', to: 'a' }, setConnecting }));
  expect(within(screen.getByTestId('world-connect-menu')).getByRole('button', { name: 'false' })).toBeInTheDocument();
  expect(setConnecting).toHaveBeenCalledWith(null);
  expect(onConnect).not.toHaveBeenCalled();
});

it('regression: its title says from which object to which', () => {
  const { rerender } = render(bar(['a', 'b']));
  expect(connect()).toHaveAttribute('title', 'Connect Brief to Draft');
  rerender(bar(['b', 'a']));
  expect(connect()).toHaveAttribute('title', 'Connect Draft to Brief');
});

it('regression: while somebody else holds the object it is not offered', () => {
  render(bar(['a', 'b'], true));
  expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
});

it('regression: Tools carries how many are selected, for a phone that hides the words', () => {
  const count = () => screen.getByTestId('world-tools-button').getElementsByClassName(look.count!)[0];
  const { rerender } = render(bar(['s', 'a', 'b']));
  expect(count()).toHaveTextContent(/^3$/);
  rerender(bar(['s']));
  expect(count()).toBeUndefined();
});

it('regression: Tab out of the Tools menu closes it', () => {
  render(bar([]));
  fireEvent.click(screen.getByTestId('world-tools-button'));
  const stops = [...screen.getByTestId('world-tools-menu').querySelectorAll<HTMLElement>('button')].filter((button) => button.tabIndex >= 0);
  stops.at(-1)!.focus();
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(screen.queryByTestId('world-tools-menu')).toBeNull();
});
